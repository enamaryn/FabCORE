import test from 'node:test';
import assert from 'node:assert/strict';
import { ApiError, createApi } from '../src/api.ts';

test('React API : droits expirés signalés, aucune répétition automatique des écritures', async () => {
  let calls = 0, revoked = 0;
  const api = createApi(async (url, options) => {
    calls++; assert.equal(url, '/api/login'); assert.equal(options?.redirect, 'error');
    assert.equal(options?.credentials, 'same-origin'); assert.equal(options?.method, 'POST');
    return Response.json({ error: 'credentials' }, { status: 401 });
  }, () => revoked++);
  await assert.rejects(api.login('atelier', 'dummy-password'), error => error instanceof ApiError && error.code === 'credentials');
  assert.equal(calls, 1); assert.equal(revoked, 1);
  const offline = createApi(async () => { calls++; throw new Error('lost'); });
  await assert.rejects(offline.logout(), /lost/); assert.equal(calls, 2);
});
test('React API : réponses malformées refusées et annulation transmise au transport', async () => {
  const controller = new AbortController(); controller.abort();
  const api = createApi((_url, options) => { assert.equal(options?.signal?.aborted, true); return Promise.resolve(Response.json({ machines: [{ id: 'one', name: 'A', kind: 'bambu', status: 'invented' }] })); });
  await assert.rejects(api.fleet(controller.signal), error => error instanceof ApiError && error.code === 'response');
  const session = createApi(async () => Response.json({ installed: true, authenticated: true, username: 'A', role: 'owner' }));
  await assert.rejects(session.session(), error => error instanceof ApiError && error.code === 'response');
  const operator = createApi(async () => Response.json({ installed: true, authenticated: true, username: 'A', role: 'operator' }));
  assert.equal((await operator.session()).role, 'operator'); // MVP-04.1
  const users = createApi(async () => Response.json({ users: [{ username: 'julie', role: 'chef', local: true, machines: [] }] }));
  await assert.rejects(users.users(), error => error instanceof ApiError && error.code === 'response');
});
test('Cockpit API : commandes sans rejeu, résultat inconnu refusé et annulation conservée', async () => {
  let calls = 0;
  const controller = new AbortController(); controller.abort();
  const api = createApi(async (url, options) => {
    calls++; assert.equal(url, '/api/machines/test/controls'); assert.equal(options?.signal?.aborted, true);
    assert.deepEqual(JSON.parse(String(options?.body)), { action: 'heat', id: 'nozzle', value: 100, confirm: true });
    return Response.json({ outcome: 'published' });
  });
  await assert.rejects(api.control('test', { action: 'heat', id: 'nozzle', value: 100, confirm: true }, controller.signal), e => e instanceof ApiError && e.code === 'command-unconfirmed'); assert.equal(calls, 1);
  const failed = createApi(async () => { calls++; throw new Error('lost'); });
  await assert.rejects(failed.command('test', 'stop', true), /lost/); assert.equal(calls, 2);
  const refused = createApi(async () => Response.json({ error: 'command-rejected' }, { status: 502 }));
  await assert.rejects(refused.control('test', { action: 'home', confirm: true }), e => e instanceof ApiError && e.code === 'command-rejected');
});
test('Cockpit API : aperçu JPEG même origine, expiration de session signalée', async () => {
  let revoked = 0;
  const api = createApi(async (url, options) => { assert.equal(url, '/api/machines/test/camera/preview/side'); assert.equal(options?.credentials, 'same-origin'); return new Response('jpeg', { headers: { 'Content-Type': 'image/jpeg' } }); });
  assert.equal((await api.preview('test', 'side')).type, 'image/jpeg');
  const expired = createApi(async () => new Response('', { status: 401 }), () => revoked++);
  await assert.rejects(expired.preview('test', '')); assert.equal(revoked, 1);
});

test('Caméra : configuration confirmée par le serveur, réponse ambiguë refusée sans rejeu', async () => {
  let calls = 0;
  const api = createApi(async (url, options) => { calls++; assert.equal(url, '/api/machines/test/camera-settings'); assert.equal(options?.method, 'POST'); return Response.json({ camera: { mode: 'auto', host: '192.168.1.20' } }); });
  assert.deepEqual(await api.cameraSettings('test', { mode: 'auto', host: '192.168.1.20' }), { camera: { mode: 'auto', host: '192.168.1.20' } }); assert.equal(calls, 1);
  await assert.rejects(createApi(async () => Response.json({})).cameraSettings('test', { mode: 'auto', host: '192.168.1.20' }), error => error instanceof ApiError && error.code === 'camera-unconfirmed');
});
test('2FA API : codes de récupération et compteur transmis, codes malformés ignorés', async () => {
  const replies = [
    { active: true, remaining: 10, recoveryCodes: ['abcd-efgh-jkmn'] },
    { active: true, remaining: 3, recoveryCodes: [42], oidc: true },
  ];
  const api = createApi(async (url, options) => {
    assert.equal(url, '/api/account/totp');
    assert.deepEqual(JSON.parse(String(options?.body)), { action: 'codes', password: 'dummy-password', code: '123456' });
    return Response.json(replies.shift());
  });
  assert.deepEqual(await api.enrollment('codes', { password: 'dummy-password', code: '123456' }), { active: true, remaining: 10, recoveryCodes: ['abcd-efgh-jkmn'], oidc: false });
  assert.deepEqual(await api.enrollment('codes', { password: 'dummy-password', code: '123456' }), { active: true, remaining: 3, recoveryCodes: undefined, oidc: true });
});

test('Assistant Pocket ID (MVP-04.3) : retour d’essai vers Comptes et accès, réponse malformée refusée', async () => {
  const { parseRoute } = await import('../src/route.ts');
  assert.deepEqual(parseRoute('#access-oidc'), { kind: 'access' });
  const view = { source: 'stored', secure: true, redirectUri: 'https://fab.test/api/oidc/callback', issuer: 'https://id.test', clientId: 'fab', secretSet: true,
    adminGroup: 'a', operatorGroup: null, observerGroup: null, active: true, mode: 'hybrid', adminLinked: false, test: null };
  assert.equal((await createApi(async () => Response.json(view)).oidcSettings()).mode, 'hybrid');
  await assert.rejects(createApi(async () => Response.json({ ...view, mode: 'tout' })).oidcSettings(), error => error instanceof ApiError && error.code === 'response');
});

test('Invitation (MVP-04.4) : jeton lu dans le fragment, lien émis vérifié', async () => {
  const { invitationToken } = await import('../src/route.ts');
  const token = 'a'.repeat(32);
  assert.equal(invitationToken('#invite=' + token), token);
  assert.equal(invitationToken('#reset=' + token), token);
  assert.equal(invitationToken('#invite=court'), null);
  const issued = { username: 'julie', expires: 1, link: 'https://fab.test/app#invite=' + token, emailed: false };
  assert.deepEqual(await createApi(async () => Response.json(issued, { status: 201 })).invite({ username: 'julie', email: '', role: 'observer' }), issued);
  await assert.rejects(createApi(async () => Response.json({ ...issued, link: 'javascript:alert(1)' }, { status: 201 })).invite({ username: 'julie', email: '', role: 'observer' }),
    error => error instanceof ApiError && error.code === 'response');
});
