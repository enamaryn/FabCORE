// MVP-04.3 · assistant Pocket ID contre le vrai serveur et un fournisseur simulé : réglages chiffrés, découverte,
// connexion d'essai sans session, association de l'administrateur, modes de connexion.
import test from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { generateKeyPairSync, sign } from 'node:crypto';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createFabCore } from './server.mjs';

const issuer = 'https://id.example.test';
const origin = 'https://fabcore.test';

function provider() {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const payload = value => Buffer.from(JSON.stringify(value)).toString('base64url');
  const user = { sub: 'pocket-admin', preferred_username: 'valentin', groups: ['ailleurs'] };
  let nonce = '';
  const fetcher = async (target, options) => {
    const url = new URL(target);
    if (url.origin !== issuer) throw new Error('unreachable');
    switch (url.pathname) {
      case '/.well-known/openid-configuration':
        return Response.json({ issuer, authorization_endpoint: issuer + '/authorize', token_endpoint: issuer + '/token', userinfo_endpoint: issuer + '/userinfo', jwks_uri: issuer + '/jwks', id_token_signing_alg_values_supported: ['RS256'] });
      case '/token': {
        assert.equal(new Headers(options.headers).get('authorization'), 'Basic ' + Buffer.from('fabcore:pocket%2Dsecret').toString('base64'), 'secret déchiffré envoyé au fournisseur');
        const now = Math.floor(Date.now() / 1000);
        const jwt = payload({ alg: 'RS256', kid: 'k' }) + '.' + payload({ iss: issuer, aud: 'fabcore', sub: user.sub, nonce, iat: now, exp: now + 60 });
        return Response.json({ access_token: 'access', token_type: 'Bearer', id_token: jwt + '.' + sign('sha256', Buffer.from(jwt), privateKey).toString('base64url') });
      }
      case '/jwks': return Response.json({ keys: [{ ...publicKey.export({ format: 'jwk' }), alg: 'RS256', kid: 'k' }] });
      case '/userinfo': return Response.json({ sub: user.sub, preferred_username: user.preferred_username, groups: user.groups });
      default: throw new Error(url.pathname);
    }
  };
  return { user, fetcher, authorize: location => { const query = new URL(location).searchParams; nonce = query.get('nonce'); return query.get('state'); } };
}

test('assistant Pocket ID (MVP-04.3) : réglages chiffrés, essai, association de l’administrateur et modes', async ctx => {
  const directory = await mkdtemp(join(tmpdir(), 'fabcore-oidc-assistant-'));
  ctx.after(() => rm(directory, { recursive: true, force: true }));
  const pocket = provider();
  const { server, token } = createFabCore({ directory, origin, activationToken: 'oidc-assistant-activation', notify: async () => false, oidcFetch: pocket.fetcher });
  ctx.after(() => new Promise(resolve => server.close(resolve)));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const call = (path, body, cookie) => new Promise((resolve, reject) => {
    const req = request(base + path, { method: body === undefined ? 'GET' : 'POST', headers: { Host: 'fabcore.test', ...(body === undefined ? {} : { Origin: origin, 'Content-Type': 'application/json' }), ...(cookie ? { Cookie: cookie } : {}) } }, async res => {
      const chunks = []; for await (const chunk of res) chunks.push(chunk);
      const text = Buffer.concat(chunks).toString();
      let parsed = null; try { parsed = JSON.parse(text); } catch { parsed = text; }
      resolve({ status: res.statusCode, headers: res.headers, body: parsed });
    }); req.on('error', reject); req.end(body === undefined ? undefined : JSON.stringify(body));
  });
  const cookieOf = response => response.headers['set-cookie'].find(item => item.startsWith('fabcore_session') || item.startsWith('__Host-fabcore_session'))?.split(';')[0];
  /** Parcours complet chez le fournisseur simulé : départ, autorisation, retour. */
  async function signIn(path, cookie) {
    const start = await call(path, undefined, cookie);
    assert.equal(start.status, 303, path);
    const state = pocket.authorize(start.headers.location);
    const flow = start.headers['set-cookie'][0].split(';')[0];
    return call(`/api/oidc/callback?code=code&state=${state}`, undefined, [cookie, flow].filter(Boolean).join('; '));
  }

  const setup = await call('/api/setup', { username: 'atelier', password: 'assistant-admin-password', token, authMode: 'local' });
  const admin = cookieOf(setup);
  assert.ok(admin, 'administrateur connecté');
  const initial = (await call('/api/oidc/settings', undefined, admin)).body;
  assert.deepEqual([initial.source, initial.mode, initial.active, initial.redirectUri], ['none', 'local', false, 'https://fabcore.test/api/oidc/callback']);

  const settings = { issuer, clientId: 'fabcore', clientSecret: 'pocket-secret', adminGroup: 'fab-admins', operatorGroup: 'fab-operators', observerGroup: '' };
  assert.deepEqual((await call('/api/oidc/settings/check', { ...settings, issuer: 'http://id.example.test' }, admin)).body, { error: 'invalid' });
  assert.deepEqual((await call('/api/oidc/settings/check', { ...settings, operatorGroup: 'fab-admins' }, admin)).body, { error: 'invalid' }, 'groupes distincts');
  assert.deepEqual((await call('/api/oidc/settings/check', settings, admin)).body, { status: 'ready' });
  assert.deepEqual((await call('/api/oidc/settings/check', { ...settings, issuer: 'https://ailleurs.example.test' }, admin)).body, { status: 'unavailable' });
  assert.deepEqual((await call('/api/oidc/settings', { ...settings, clientSecret: '' }, admin)).body, { error: 'oidc-secret' });
  const saved = (await call('/api/oidc/settings', settings, admin)).body;
  assert.deepEqual([saved.source, saved.secretSet, saved.active, saved.mode, saved.adminGroup, saved.observerGroup], ['stored', true, true, 'local', 'fab-admins', null]);
  assert.equal((await call('/api/oidc/settings', { ...settings, clientSecret: '' }, admin)).status, 200, 'secret vide : celui enregistré est conservé');
  assert.doesNotMatch(await readFile(join(directory, 'state.json'), 'utf8'), /pocket-secret/, 'secret jamais en clair dans l’état');
  assert.equal((await stat(join(directory, 'oidc.key'))).mode & 0o777, 0o600);

  assert.equal((await call('/api/oidc/start')).status, 404, 'mode local : pas de connexion Pocket ID');
  assert.deepEqual((await call('/api/oidc/mode', { mode: 'oidc' }, admin)).body, { error: 'oidc-admin-untested' });
  assert.equal((await call('/api/oidc/test')).status, 403, 'essai réservé à l’administrateur');

  const trial = await signIn('/api/oidc/test', admin);
  assert.equal(trial.headers.location, '/app#access-oidc');
  assert.equal(trial.headers['set-cookie'].some(item => item.includes('fabcore_session=') && !item.includes('Max-Age=0')), false, 'aucune session ouverte par l’essai');
  assert.deepEqual((await call('/api/session', undefined, admin)).body.username, 'atelier', 'session administrateur conservée');
  const tried = (await call('/api/oidc/settings', undefined, admin)).body.test;
  assert.deepEqual({ ...tried, at: 0 }, { username: 'valentin', role: null, groups: ['ailleurs'], at: 0, linkedAdmin: false });

  const linked = (await call('/api/oidc/admin-link', { link: true }, admin)).body;
  assert.deepEqual([linked.adminLinked, linked.test.linkedAdmin], [true, true]);
  assert.equal((await call('/api/oidc/mode', { mode: 'hybrid' }, admin)).body.mode, 'hybrid');
  assert.equal((await call('/api/oidc/mode', { mode: 'oidc' }, admin)).body.mode, 'oidc', 'administrateur associé : Pocket ID seul permis');

  const asAdmin = await signIn('/api/oidc/start');
  assert.equal(asAdmin.headers.location, '/');
  assert.deepEqual((await call('/api/session', undefined, cookieOf(asAdmin))).body.role, 'admin', 'compte associé : administrateur sans groupe');
  assert.equal((await call('/api/session', undefined, cookieOf(asAdmin))).body.username, 'atelier');

  Object.assign(pocket.user, { sub: 'pocket-julie', preferred_username: 'julie', groups: ['fab-operators'] });
  const operator = cookieOf(await signIn('/api/oidc/start'));
  assert.deepEqual([(await call('/api/session', undefined, operator)).body.username, (await call('/api/session', undefined, operator)).body.role], ['julie', 'operator'], 'groupe opérateur');
  assert.equal((await call('/api/oidc/settings', undefined, operator)).status, 403);

  Object.assign(pocket.user, { sub: 'pocket-paul', preferred_username: 'paul', groups: ['ailleurs'] });
  assert.equal((await signIn('/api/oidc/start')).headers.location, '/app#oidc-failed', 'sans groupe FabCore ni association : refusé');
  assert.equal((await call('/api/login', { username: 'atelier', password: 'assistant-admin-password' })).status, 403, 'Pocket ID seul : mot de passe refusé');

  assert.equal((await call('/api/oidc/mode', { mode: 'local' }, admin)).body.mode, 'local');
  assert.equal((await call('/api/oidc/start')).status, 404);
});
