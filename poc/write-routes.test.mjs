// Parité des écritures comptes/notifications : ordre des refus, codes et en-têtes, contre le vrai serveur.
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { mkdtemp, rm, writeFile, chmod, readFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { loadAccountAuth } from '../src/config/account-auth.ts';
import { TOTP, Secret, URI } from 'otpauth';
import { createFabCore } from './server.mjs';
import { issueSetupToken, setupTokenFile } from '../src/application/setup-token.ts';

const origin = 'http://fabcore.test';
async function start(ctx, options = {}) {
  const directory = await mkdtemp(join(tmpdir(), 'fabcore-writes-'));
  ctx.after(() => rm(directory, { recursive: true, force: true }));
  const { server, token } = createFabCore({ directory, origin, activationToken: 'write-routes-activation', notify: async () => false, ...options });
  ctx.after(() => new Promise(resolve => server.close(resolve)));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const send = (path, { raw, body, cookie, requestOrigin = origin, type = 'application/json', method = 'POST' } = {}) => new Promise((resolve, reject) => {
    const payload = raw ?? (body === undefined ? undefined : JSON.stringify(body));
    const req = request(base + path, { method, headers: { Host: 'fabcore.test', ...(requestOrigin ? { Origin: requestOrigin } : {}), ...(cookie ? { Cookie: cookie } : {}), ...(type ? { 'Content-Type': type } : {}) } }, async res => {
      const chunks = []; for await (const chunk of res) chunks.push(chunk);
      const text = Buffer.concat(chunks).toString();
      resolve({ status: res.statusCode, headers: res.headers, body: text ? JSON.parse(text) : null });
    });
    req.on('error', reject); req.end(payload);
  });
  return { send, token, directory };
}
const cookieOf = response => response.headers['set-cookie'][0].split(';')[0];

test('écritures : origine, type de contenu et corps JSON refusés comme avant', async ctx => {
  const { send } = await start(ctx);
  assert.deepEqual(await send('/api/login', { body: {}, requestOrigin: 'http://evil.test' }).then(r => [r.status, r.body]), [403, { error: 'origin' }]);
  assert.deepEqual(await send('/api/login', { body: {}, requestOrigin: null }).then(r => [r.status, r.body]), [403, { error: 'origin' }]);
  assert.deepEqual(await send('/api/login', { raw: '{}', type: 'text/plain' }).then(r => [r.status, r.body]), [415, { error: 'invalid' }]);
  assert.deepEqual(await send('/api/login', { raw: '{}', type: null }).then(r => [r.status, r.body]), [415, { error: 'invalid' }]);
  assert.equal((await send('/api/login', { raw: '{}', type: 'application/json; charset=utf-8' })).status, 401, 'paramètre charset accepté');
  for (const raw of ['{', '[]', 'null', '"texte"', '', JSON.stringify({ username: 'x'.repeat(5000) })]) {
    assert.deepEqual(await send('/api/setup', { raw }).then(r => [r.status, r.body]), [400, { error: 'invalid' }], `corps refusé : ${raw.slice(0, 12)}`);
  }
  assert.deepEqual(await send('/api/login', { method: 'GET', type: null }).then(r => [r.status, r.body]), [404, { error: 'missing' }], 'GET reste refusé par le POC');
});

test('installation : jeton, identifiants, puis 409 avant lecture du corps une fois installé', async ctx => {
  const { send, token } = await start(ctx);
  assert.deepEqual((await send('/api/setup', { body: { username: 'atelier', password: 'long-enough-password', token: 'faux' } })).body, { error: 'token' });
  assert.deepEqual((await send('/api/setup', { body: { username: 'at', password: 'court', token } })).body, { error: 'credentials' });
  const created = await send('/api/setup', { body: { username: 'atelier', password: 'long-enough-password', token } });
  assert.equal(created.status, 200);
  assert.deepEqual(created.body, { authenticated: true, username: 'atelier', role: 'admin' });
  assert.match(created.headers['set-cookie'][0], /^fabcore_session=[\w-]{43}; HttpOnly; SameSite=Strict; Path=\/; Max-Age=\d+$/);
  assert.deepEqual(await send('/api/setup', { raw: '{' }).then(r => [r.status, r.body]), [409, { error: 'installed' }], 'installé : 409 avant le corps invalide');
});

test('jeton expiré : 410', async ctx => {
  const { send, token } = await start(ctx);
  const realNow = Date.now;
  ctx.after(() => { Date.now = realNow; });
  Date.now = () => realNow() + 16 * 60_000;
  assert.deepEqual(await send('/api/setup', { body: { username: 'atelier', password: 'long-enough-password', token } }).then(r => [r.status, r.body]), [410, { error: 'expired' }]);
});

test('fabcore setup-token rotate : le jeton renouvelé remplace celui du démarrage, fichier effacé après installation', async ctx => {
  const { send, token, directory } = await start(ctx);
  const body = value => ({ body: { username: 'atelier', password: 'long-enough-password', token: value } });
  const rotated = issueSetupToken(directory);
  assert.equal((await stat(join(directory, setupTokenFile))).mode & 0o777, 0o600);
  assert.ok(!(await readFile(join(directory, setupTokenFile), 'utf8')).includes(rotated.token), 'empreinte seule sur disque');
  assert.deepEqual((await send('/api/setup/check', body(token))).body, { error: 'token' }, 'jeton du démarrage révoqué');
  const second = issueSetupToken(directory);
  assert.deepEqual((await send('/api/setup', body(rotated.token))).body, { error: 'token' }, 'seul le dernier jeton émis vaut');
  await writeFile(join(directory, setupTokenFile), '{"hash":"altéré"}');
  assert.deepEqual(await send('/api/setup', body(second.token)).then(r => [r.status, r.body]), [410, { error: 'expired' }], 'fichier altéré : aucun retour au jeton du démarrage');
  const third = issueSetupToken(directory);
  assert.equal((await send('/api/setup', body(third.token))).status, 200);
  await assert.rejects(stat(join(directory, setupTokenFile)), { code: 'ENOENT' });
  issueSetupToken(directory);
  assert.deepEqual(await send('/api/setup/check', body('x')).then(r => [r.status, r.body]), [409, { error: 'installed' }]);
});

test('connexion : identifiants, rotation de session, déconnexion et limite partagée de tentatives', async ctx => {
  const { send, token } = await start(ctx);
  const admin = cookieOf(await send('/api/setup', { body: { username: 'atelier', password: 'long-enough-password', token } }));
  assert.deepEqual((await send('/api/login', { body: { username: 'atelier', password: 'mauvais-mot-de-passe' } })).body, { error: 'credentials' });
  const login = await send('/api/login', { body: { username: 'atelier', password: 'long-enough-password' }, cookie: admin });
  assert.deepEqual(login.body, { authenticated: true, username: 'atelier', role: 'admin' });
  assert.notEqual(cookieOf(login), admin);
  assert.equal((await send('/api/observers', { body: {}, cookie: admin })).status, 401, 'ancienne session révoquée à la connexion');
  const logout = await send('/api/logout', { body: {}, cookie: cookieOf(login) });
  assert.deepEqual(logout.body, { authenticated: false });
  assert.match(logout.headers['set-cookie'][0], /^fabcore_session=; .*Max-Age=0$/);
  assert.deepEqual((await send('/api/logout', { raw: '' })).body, { authenticated: false }, 'déconnexion sans corps ni session');
  // MVP-12.1 : 8 essais par minute et par identifiant ; les essais sur un autre compte ne bloquent pas l'administrateur.
  let status = 0;
  for (let attempt = 0; attempt < 9 && status !== 429; attempt++) status = (await send('/api/login', { body: { username: 'x', password: 'y' } })).status;
  assert.equal(status, 429, 'identifiant visé : 429 après 8 essais');
  assert.equal((await send('/api/login', { body: { username: ' x ', password: 'y' } })).status, 429, 'même identifiant après suppression des espaces');
  assert.equal((await send('/api/login', { body: { username: 'atelier', password: 'long-enough-password' } })).status, 200, 'autre compte : connexion permise');
  // Plafond commun de 30 essais par minute, vérifié avant la lecture du corps.
  status = 0;
  for (let attempt = 0; attempt < 30 && status !== 429; attempt++) status = (await send('/api/login', { body: { username: 'autre-' + attempt, password: 'y' } })).status;
  assert.deepEqual(await send('/api/login', { raw: '{' }).then(r => [r.status, r.body]), [429, { error: 'rate' }], 'plafond atteint : 429 avant le corps');
});

test('sessions pleines : un compte remplace ses propres sessions, pas celle de l’administrateur (MVP-12.1)', async ctx => {
  const { send, token } = await start(ctx);
  const admin = cookieOf(await send('/api/setup', { body: { username: 'atelier', password: 'long-enough-password', token } }));
  assert.equal((await send('/api/observers', { body: { username: 'lecture', password: 'long-enough-password' }, cookie: admin })).status, 201);
  const realNow = Date.now;
  ctx.after(() => { Date.now = realNow; });
  let offset = 0;
  Date.now = () => realNow() + offset;
  // 40 connexions de l'observateur, par lots de 8 par minute (limite par identifiant) : plus que les 32 sessions gardées.
  for (let attempt = 0; attempt < 40; attempt++) {
    if (attempt && attempt % 8 === 0) offset += 61_000;
    assert.equal((await send('/api/login', { body: { username: 'lecture', password: 'long-enough-password' } })).status, 200);
  }
  assert.equal((await send('/api/users', { method: 'GET', type: null, cookie: admin })).status, 200, 'session administrateur conservée');
});

test('observateurs : droits avant corps, doublon, création 201', async ctx => {
  const { send, token } = await start(ctx);
  const admin = cookieOf(await send('/api/setup', { body: { username: 'atelier', password: 'long-enough-password', token } }));
  assert.deepEqual(await send('/api/observers', { raw: '{' }).then(r => [r.status, r.body]), [401, { error: 'sign-in' }]);
  assert.deepEqual(await send('/api/observers', { body: { username: 'atelier', password: 'long-enough-password' }, cookie: admin }).then(r => [r.status, r.body]), [409, { error: 'observer-duplicate' }]);
  const created = await send('/api/observers', { body: { username: 'lecture', password: 'observer-password' }, cookie: admin });
  assert.deepEqual([created.status, created.body], [201, { username: 'lecture' }]);
  const observer = cookieOf(await send('/api/login', { body: { username: 'lecture', password: 'observer-password' } }));
  assert.deepEqual(await send('/api/observers', { raw: '{', cookie: observer }).then(r => [r.status, r.body]), [403, { error: 'forbidden' }], 'observateur : 403 avant le corps invalide');
});

test('notifications : droits avant origine, test de canal et échec fournisseur sans détail', async ctx => {
  const { send, token } = await start(ctx);
  const admin = cookieOf(await send('/api/setup', { body: { username: 'atelier', password: 'long-enough-password', token } }));
  assert.deepEqual(await send('/api/notifications', { body: {}, requestOrigin: 'http://evil.test' }).then(r => [r.status, r.body]), [401, { error: 'sign-in' }], 'sans session : 401 avant l’origine');
  assert.deepEqual(await send('/api/notifications', { body: {}, cookie: admin, requestOrigin: 'http://evil.test' }).then(r => [r.status, r.body]), [403, { error: 'origin' }]);
  assert.deepEqual(await send('/api/notifications', { body: { ntfy: { mode: 'external', url: 'pas-une-url' } }, cookie: admin }).then(r => [r.status, r.body]), [400, { error: 'notifications-invalid' }]);
  assert.deepEqual(await send('/api/notifications/test', { body: { channel: 'sms' }, cookie: admin }).then(r => [r.status, r.body]), [400, { error: 'invalid' }]);
  assert.deepEqual(await send('/api/notifications/test', { body: { channel: 'ntfy' }, cookie: admin }).then(r => [r.status, r.body]), [502, { error: 'notifications-failed' }]);
  assert.deepEqual(await send('/api/notifications', { method: 'PUT', body: {}, cookie: admin }).then(r => [r.status, r.body]), [405, { error: 'missing' }], 'autres méthodes : 405 comme avant');
});

const httpsOrigin = 'https://fabcore.test';
const activationData = { username: 'admin', password: 'long-enough-password' };
const post = (send, path, body) => send('/api/' + path, { requestOrigin: httpsOrigin, body });

test('installation : validation préalable sans écriture, refus sans jeton et reprise après indisponibilité OIDC', async ctx => {
  let calls = 0;
  const oidc = { adminConfigured: false, async check() { if (++calls === 1) throw new Error('confidential'); } };
  const { send, token } = await start(ctx, { origin: httpsOrigin, oidc });
  assert.equal((await post(send, 'setup/check', { token: 'invalid' })).status, 403);
  assert.equal(calls, 0);
  assert.deepEqual((await post(send, 'setup/check', { token })).body, { oidc: 'unavailable' });
  assert.deepEqual((await post(send, 'setup/check', { token })).body, { oidc: 'observer' });
  const body = { token, ...activationData };
  assert.equal((await post(send, 'setup', { ...body, authMode: 'bad' })).status, 400);
  assert.equal((await post(send, 'setup', { ...body, authMode: 'oidc' })).status, 503);
  assert.equal((await post(send, 'setup', { ...body, authMode: 'hybrid' })).body.authenticated, true);
  assert.equal((await post(send, 'setup/check', { token })).status, 409);
  assert.equal((await send('/api/session', { method: 'GET' })).body.oidcEnabled, true);
  assert.equal((await post(send, 'login', activationData)).status, 200);
});

test('installation : choix local conservé même avec un fournisseur configuré', async ctx => {
  const { send, token } = await start(ctx, { origin: httpsOrigin, oidc: { check: () => assert.fail() } });
  assert.equal((await post(send, 'setup', { token, ...activationData, authMode: 'local' })).status, 200);
  assert.equal((await send('/api/oidc/start', { method: 'GET' })).status, 404);
  assert.equal((await post(send, 'login', activationData)).status, 200);
});

test('installation : OIDC seul, reprise après redémarrage, secours local temporaire sans rouvrir le bootstrap', async ctx => {
  const directory = await mkdtemp(join(tmpdir(), 'fabcore-recovery-'));
  ctx.after(() => rm(directory, { recursive: true, force: true }));
  const options = { directory, origin: httpsOrigin, oidc: { adminConfigured: true, async check() {} } };
  const { send, token } = await start(ctx, options);
  const body = { token, ...activationData, authMode: 'oidc' };
  const created = await post(send, 'setup', body);
  assert.deepEqual(created.body, { authenticated: false });
  assert.match(created.headers['set-cookie'][0], /Max-Age=0/);
  assert.equal((await post(send, 'login', activationData)).status, 403);
  assert.throws(() => createFabCore({ directory, origin: httpsOrigin }), /FABCORE_RECOVERY/);
  const code = 'x'.repeat(40);
  const recovery = await start(ctx, { directory, origin: httpsOrigin, accountAuth: loadAccountAuth(undefined, code) });
  assert.equal((await post(recovery.send, 'setup', body)).status, 409);
  assert.equal((await post(recovery.send, 'login', activationData)).status, 401);
  const login = await post(recovery.send, 'login', { ...activationData, code });
  assert.equal((await post(recovery.send, 'login', { ...activationData, code })).status, 401);
  assert.equal(login.status, 200);
  const observer = { ...activationData, username: 'reader' };
  assert.equal((await recovery.send('/api/observers', { requestOrigin: httpsOrigin, body: observer, cookie: cookieOf(login) })).status, 201);
  assert.equal((await post(recovery.send, 'login', observer)).status, 401);
  const restored = await start(ctx, options);
  assert.equal((await restored.send('/api/session', { method: 'GET' })).body.oidcOnly, true);
  assert.equal((await post(restored.send, 'login', activationData)).status, 403);
});

test('hybride : les identifiants seuls ne contournent ni TOTP ni OIDC, même par POST direct', async ctx => {
  const directory = await mkdtemp(join(tmpdir(), 'fabcore-policy-'));
  ctx.after(() => rm(directory, { recursive: true, force: true }));
  const file = join(directory, 'accounts.json');
  const secret = new Secret({ size: 20 });
  await writeFile(file, JSON.stringify({ admin: { totp: secret.base32 }, federated: 'oidc' }), { mode: 0o600 });
  const accountAuth = loadAccountAuth(file);
  const oidc = { adminConfigured: true, async check() {} };
  const { send, token } = await start(ctx, { origin: httpsOrigin, oidc, accountAuth });
  assert.deepEqual((await post(send, 'setup/check', { token })).body, { oidc: 'ready', totp: true, requiresOidc: true });
  for (const authMode of ['local', 'oidc']) {
    assert.ok((await post(send, 'setup', { ...activationData, token, authMode })).status >= 400);
  }
  const created = await post(send, 'setup', { ...activationData, token, authMode: 'hybrid' });
  assert.equal(created.body.authenticated, false);
  assert.equal((await send('/api/session', { method: 'GET' })).body.secondFactor, 'totp');
  const denied = async body => {
    const response = await post(send, 'login', body);
    assert.deepEqual(response.body, { error: 'credentials' });
    assert.equal(response.status, 401);
    assert.equal(response.headers['set-cookie'], undefined);
  };
  await denied(activationData);
  await denied({ ...activationData, code: 'invalid' });
  const code = new TOTP({ secret }).generate();
  const valid = { ...activationData, code };
  const login = await post(send, 'login', valid);
  assert.equal(login.status, 200);
  await denied(valid);
  for (const username of ['federated', 'local']) {
    const body = { ...activationData, username };
    assert.equal((await send('/api/observers', { requestOrigin: httpsOrigin, body, cookie: cookieOf(login) })).status, 201);
    if (username === 'federated') {
      await denied(body);
      await denied({ ...body, code });
    } else assert.equal((await post(send, 'login', body)).status, 200);
  }
  await chmod(file, 0o644);
  assert.throws(() => loadAccountAuth(file), /FABCORE_ACCOUNT_AUTH_FILE/);
  await chmod(file, 0o600);
  await writeFile(file, '{"admin":{"totp":"invalid"}}');
  assert.throws(() => loadAccountAuth(file), /FABCORE_ACCOUNT_AUTH_FILE/);
});

test('2FA personnel : session, confirmation, révocation, chiffrement et reconnexion après redémarrage', async ctx => {
  const directory = await mkdtemp(join(tmpdir(), 'fabcore-qr-'));
  ctx.after(() => rm(directory, { recursive: true, force: true }));
  const { send, token } = await start(ctx, { directory });
  const path = '/api/account/totp';
  const first = cookieOf(await send('/api/setup', { body: { token, ...activationData } }));
  const second = cookieOf(await send('/api/login', { body: activationData }));
  const action = (data, cookie = first) => send(path, { cookie, body: data });
  const begin = { action: 'begin', password: activationData.password };
  assert.equal((await send(path, { body: begin })).status, 401);
  assert.equal((await send(path, { cookie: first, body: begin, requestOrigin: 'https://other.test' })).status, 403);
  assert.equal((await action({ ...begin, password: 'bad' })).status, 403);
  assert.equal((await action({ action: 'status' })).body.active, false);
  const qr = await action({ ...begin, username: 'other' });
  assert.equal(qr.headers['cache-control'], 'no-store');
  const otp = URI.parse(qr.body.uri);
  assert.equal(otp.issuer, 'FabCore');
  assert.equal(otp.label, activationData.username);
  const confirm = { action: 'confirm', code: otp.generate({ timestamp: Date.now() - 30000 }) };
  assert.equal((await action(confirm, second)).status, 410);
  assert.equal((await action({ ...confirm, code: 'bad' })).status, 400);
  assert.equal((await action({ action: 'status' })).body.active, false);
  const confirmed = (await action(confirm)).body;
  assert.equal(confirmed.active, true);
  assert.equal(confirmed.remaining, 10);
  assert.equal(confirmed.recoveryCodes.length, 10);
  assert.deepEqual((await action({ action: 'status' })).body, { active: true, remaining: 10 });
  assert.equal((await action({ action: 'status' }, second)).status, 401);
  assert.equal((await action(begin)).status, 409);
  const saved = await readFile(join(directory, 'state.json'), 'utf8');
  assert.ok(!saved.includes(otp.secret.base32));
  for (const code of confirmed.recoveryCodes) assert.ok(!saved.includes(code));
  assert.equal((await stat(join(directory, 'totp.key'))).mode & 0o777, 0o600);
  const restarted = await start(ctx, { directory });
  const login = code => restarted.send('/api/login', { body: { ...activationData, code } });
  assert.equal((await login()).status, 401);
  assert.equal((await login(confirm.code)).status, 401);
  const fresh = otp.generate();
  assert.equal((await login(fresh)).status, 200);
  assert.equal((await login(fresh)).status, 401);
  await rm(join(directory, 'totp.key'));
  assert.equal((await login(otp.generate({ timestamp: Date.now() + 30000 }))).status, 401);
});

test('2FA : un observateur peut préparer puis annuler son propre QR sans modifier son accès', async ctx => {
  const { send, token } = await start(ctx);
  const admin = cookieOf(await send('/api/setup', { body: { token, ...activationData } }));
  const observer = { ...activationData, username: 'reader' };
  await send('/api/observers', { cookie: admin, body: observer });
  const cookie = cookieOf(await send('/api/login', { body: observer }));
  const run = action => send('/api/account/totp', { cookie, body: { action, ...activationData } });
  assert.equal(URI.parse((await run('begin')).body.uri).label, 'reader');
  assert.deepEqual((await run('cancel')).body, { active: false });
  assert.equal((await run('confirm')).status, 410);
  assert.equal((await send('/api/login', { body: observer })).status, 200);
});

test('2FA personnel : changement et désactivation exigent le mot de passe et le facteur actuel', async ctx => {
  const { send, token } = await start(ctx);
  const cookie = cookieOf(await send('/api/setup', { body: { token, ...activationData } }));
  const call = (action, code, password = activationData.password) =>
    send('/api/account/totp', { cookie, body: { action, password, code } });
  const old = URI.parse((await call('begin')).body.uri);
  const previous = factor => factor.generate({ timestamp: Date.now() - 30000 });
  assert.equal((await call('confirm', previous(old))).status, 200);
  assert.equal((await call('disable', old.generate(), 'wrong')).status, 403);
  assert.equal((await call('replace')).status, 400);
  const next = URI.parse((await call('replace', old.generate())).body.uri);
  assert.equal((await send('/api/login', { body: activationData })).status, 401);
  assert.equal((await call('confirm', previous(next))).body.active, true);
  assert.equal((await call('disable', 'bad')).status, 400);
  assert.deepEqual((await call('disable', next.generate())).body, { active: false });
  assert.equal((await send('/api/login', { body: activationData })).status, 200);
});

test('2FA personnel : codes de récupération pour la connexion, le remplacement et la régénération', async ctx => {
  const { send, token } = await start(ctx);
  const cookie = cookieOf(await send('/api/setup', { body: { token, ...activationData } }));
  const call = (action, code, password = activationData.password, session = cookie) =>
    send('/api/account/totp', { cookie: session, body: { action, password, code } });
  const login = code => send('/api/login', { body: { ...activationData, code } });
  const otp = URI.parse((await call('begin')).body.uri);
  const { recoveryCodes: codes } = (await call('confirm', otp.generate({ timestamp: Date.now() - 30000 }))).body;
  assert.equal(codes.length, 10);
  // Téléphone perdu : connexion avec un code, refusé au second usage.
  const recovered = await login(codes[0]);
  assert.equal(recovered.status, 200);
  assert.equal((await login(codes[0])).status, 401);
  const session = cookieOf(recovered);
  assert.deepEqual((await call('status', undefined, undefined, session)).body, { active: true, remaining: 9 });
  // Régénération : mot de passe et facteur exigés, réponse non mise en cache, anciens codes invalidés.
  assert.equal((await call('codes', codes[1], 'wrong', session)).status, 403);
  assert.equal((await call('codes', 'bad', undefined, session)).status, 400);
  const regenerated = await call('codes', codes[1], undefined, session);
  assert.equal(regenerated.status, 200);
  assert.equal(regenerated.headers['cache-control'], 'no-store');
  assert.equal(regenerated.body.remaining, 10);
  const fresh = regenerated.body.recoveryCodes;
  assert.equal((await login(codes[2])).status, 401);
  // Remplacement du téléphone avec un code de récupération.
  const next = URI.parse((await call('replace', fresh[0], undefined, session)).body.uri);
  assert.equal((await call('status', undefined, undefined, session)).body.remaining, 9);
  const replaced = (await call('confirm', next.generate({ timestamp: Date.now() - 30000 }), undefined, session)).body;
  assert.equal(replaced.recoveryCodes.length, 10);
  assert.equal((await login(fresh[1])).status, 401);
  assert.equal((await call('disable', replaced.recoveryCodes[0], undefined, session)).body.active, false);
  assert.equal((await login()).status, 200);
});

test('OIDC et 2FA : Pocket ID, ou mot de passe + 2FA ; mot de passe seul refusé une fois le compte lié', async ctx => {
  const oidc = { adminConfigured: true, clearCookie: '__Host-fabcore_oidc=; Max-Age=0', async check() {},
    async begin() { return { url: 'https://id.test/authorize', cookie: '__Host-fabcore_oidc=x' }; },
    async complete() { return { username: activationData.username, role: 'admin' }; } };
  const { send, token } = await start(ctx, { origin: httpsOrigin, oidc });
  assert.equal((await post(send, 'setup', { ...activationData, token, authMode: 'hybrid' })).status, 200);
  const sessionOf = response => [].concat(response.headers['set-cookie'] ?? []).find(value => value.startsWith('fabcore_session='))?.split(';')[0];
  const viaOidc = async () => {
    const response = await send('/api/oidc/callback?code=c&state=s', { method: 'GET', type: null, requestOrigin: null });
    assert.equal(response.status, 303);
    return { location: response.headers.location, cookie: sessionOf(response) };
  };
  const totp = (body, cookie) => send('/api/account/totp', { requestOrigin: httpsOrigin, cookie, body });
  // Avant toute connexion OIDC, le mot de passe seul reste accepté.
  assert.equal((await post(send, 'login', activationData)).status, 200);
  // Première connexion Pocket ID : le compte est lié, le mot de passe seul est refusé.
  const first = await viaOidc();
  assert.equal(first.location, '/');
  assert.deepEqual((await totp({ action: 'status' }, first.cookie)).body, { active: false, oidc: true });
  assert.deepEqual(await post(send, 'login', activationData).then(r => [r.status, r.body]), [403, { error: 'oidc-required' }]);
  assert.deepEqual(await post(send, 'login', { ...activationData, password: 'mauvais-mot-de-passe' }).then(r => [r.status, r.body]), [401, { error: 'credentials' }]);
  // Le 2FA s'active depuis la session Pocket ID (mot de passe exigé).
  assert.equal((await totp({ action: 'begin', password: 'mauvais' }, first.cookie)).status, 403);
  const otp = URI.parse((await totp({ action: 'begin', password: activationData.password }, first.cookie)).body.uri);
  assert.equal((await totp({ action: 'confirm', code: otp.generate({ timestamp: Date.now() - 30000 }) }, first.cookie)).body.active, true);
  // 2FA actif : Pocket ID reste accepté, le mot de passe exige le code.
  const second = await viaOidc();
  assert.equal(second.location, '/');
  assert.ok(second.cookie);
  assert.deepEqual((await totp({ action: 'status' }, second.cookie)).body, { active: true, remaining: 10, oidc: true });
  assert.equal((await post(send, 'login', activationData)).status, 401);
  assert.equal((await post(send, 'login', { ...activationData, code: otp.generate() })).status, 200);
});

test('thème par compte (MVP-01.7) : enregistré côté serveur, propre à chaque compte, refusé sans session', async ctx => {
  const { send, token } = await start(ctx);
  const admin = cookieOf(await send('/api/setup', { body: { username: 'atelier', password: 'long-enough-password', token } }));
  assert.equal((await send('/api/observers', { cookie: admin, body: { username: 'lecture', password: 'observer-password-long' } })).status, 201);
  const observer = cookieOf(await send('/api/login', { body: { username: 'lecture', password: 'observer-password-long' } }));
  assert.equal((await send('/api/account/preferences', { body: { theme: 'light' } })).status, 401, 'sans session');
  assert.deepEqual(await send('/api/account/preferences', { cookie: observer, body: { theme: 'bleu' } }).then(r => [r.status, r.body]), [400, { error: 'invalid' }]);
  assert.equal((await send('/api/account/preferences', { cookie: observer, body: { theme: 'light' }, requestOrigin: 'http://evil.test' })).status, 403, 'origine contrôlée');
  assert.deepEqual(await send('/api/account/preferences', { cookie: observer, body: { theme: 'light' } }).then(r => [r.status, r.body]), [200, { theme: 'light' }], 'observateur : préférence personnelle permise');
  const session = cookie => send('/api/session', { cookie, method: 'GET', type: null }).then(r => r.body);
  assert.equal((await session(observer)).theme, 'light');
  assert.equal((await session(admin)).theme, undefined, 'autre compte inchangé');
  assert.equal((await session(undefined)).theme, undefined, 'rien avant connexion');
  // Autre appareil : nouvelle session du même compte.
  const other = cookieOf(await send('/api/login', { body: { username: 'lecture', password: 'observer-password-long' } }));
  assert.equal((await session(other)).theme, 'light');
});
