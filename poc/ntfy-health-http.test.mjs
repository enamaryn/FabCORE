// MVP-08.5 · surveillance de ntfy contre le vrai serveur : état visible dans Notifications, panne signalée aux
// administrateurs (e-mail), retour tracé, désactivation et reconfiguration depuis l'interface.
import test from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { createFabCore } from './server.mjs';
import { checkNtfy } from './notifications.mjs';

test('vérification ntfy : /v1/health sans identifiants, issue injoignable ou anormale', async () => {
  const config = { ntfy: { mode: 'external', url: 'https://ntfy.example.test', topic: 'fabcore', auth: 'bearer', secret: 'jeton-secret' } };
  const seen = [];
  const fetcher = (answer) => async (url, init) => { seen.push([url, init.headers]); if (answer instanceof Error) throw answer; return Response.json(...answer); };
  assert.equal(await checkNtfy({ ntfy: { mode: 'off' } }, null, { fetcher: fetcher([{}]) }), null);
  assert.deepEqual(await checkNtfy(config, null, { fetcher: fetcher([{ healthy: true }]) }), { ok: true, issue: null });
  assert.deepEqual(seen[0], ['https://ntfy.example.test/v1/health', undefined], 'aucun identifiant envoyé');
  assert.deepEqual(await checkNtfy(config, null, { fetcher: fetcher([{ healthy: false }]) }), { ok: false, issue: 'unhealthy' });
  assert.deepEqual(await checkNtfy(config, null, { fetcher: fetcher([{}, { status: 502 }]) }), { ok: false, issue: 'unhealthy' });
  assert.deepEqual(await checkNtfy(config, null, { fetcher: fetcher(new Error('ECONNREFUSED')) }), { ok: false, issue: 'unreachable' });
});

test('surveillance ntfy (MVP-08.5) : état, panne signalée par e-mail, retour, désactivation', async ctx => {
  const directory = await mkdtemp(join(tmpdir(), 'fabcore-ntfy-health-'));
  ctx.after(() => rm(directory, { recursive: true, force: true }));
  const origin = 'http://fabcore.test';
  const sent = [];
  let healthy = true, ntfyAccepts = true;
  const { server, token } = createFabCore({ directory, origin, activationToken: 'ntfy-health-activation', ntfyCheckMs: 25,
    ntfyProbe: async config => config.ntfy?.mode === 'off' || !config.ntfy ? null : { ok: healthy, issue: healthy ? null : 'unreachable' },
    notify: async (channel, _settings, _internal, options = {}) => { sent.push({ channel, title: options.title }); return channel === 'ntfy' ? ntfyAccepts : true; } });
  ctx.after(() => new Promise(resolve => server.close(resolve)));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const call = (path, body, cookie) => new Promise((resolve, reject) => {
    const req = request(base + path, { method: body === undefined ? 'GET' : 'POST', headers: { Host: 'fabcore.test', Origin: origin, ...(cookie ? { Cookie: cookie } : {}), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) } }, async res => {
      const chunks = []; for await (const chunk of res) chunks.push(chunk);
      let parsed = null; try { parsed = JSON.parse(Buffer.concat(chunks).toString()); } catch { parsed = null; }
      resolve({ status: res.statusCode, headers: res.headers, body: parsed });
    }); req.on('error', reject); req.end(body === undefined ? undefined : JSON.stringify(body));
  });
  const until = async (check, label) => { for (let i = 0; i < 400 && !(await check()); i++) await delay(10); assert.ok(await check(), label); };
  const admin = (await call('/api/setup', { username: 'atelier', password: 'ntfy-health-password', token })).headers['set-cookie'][0].split(';')[0];
  const state = async () => (await call('/api/notifications', undefined, admin)).body.status.ntfy;

  assert.equal((await state()).state, 'off');
  const ntfy = { mode: 'external', url: 'https://ntfy.example.test', topic: 'fabcore', auth: 'bearer', secret: 'jeton-ntfy-secret' };
  const smtp = { enabled: true, host: 'mail.example.test', port: 587, tls: 'starttls', from: 'fabcore@example.test', to: 'atelier@example.test', auth: false };
  const saved = await call('/api/notifications', { ntfy, smtp }, admin);
  assert.equal(saved.status, 200);
  assert.equal(saved.body.status.ntfy.state, 'unknown');
  const checked = await call('/api/notifications/check', {}, admin);
  assert.equal(checked.status, 200);
  assert.equal(checked.body.status.ntfy.state, 'ok');
  assert.doesNotMatch(JSON.stringify(checked.body), /jeton-ntfy-secret/);

  // Serveur ntfy en panne : deux vérifications ratées → « en panne », administrateurs prévenus une fois par e-mail.
  healthy = false;
  await until(async () => (await state()).state === 'failing', 'panne détectée par la vérification périodique');
  await until(() => sent.some(item => item.channel === 'smtp' && item.title === 'FabCore - ntfy ne répond plus'), 'administrateurs prévenus');
  await delay(120);
  assert.equal(sent.filter(item => item.title === 'FabCore - ntfy ne répond plus').length, 1, 'une seule alerte par épisode');
  const failing = await state();
  assert.equal(failing.issue, 'unreachable');
  assert.ok(failing.lastFailure > failing.lastSuccess);
  healthy = true;
  await until(async () => (await state()).state === 'ok', 'retour détecté');
  const codes = JSON.stringify((await call('/api/diagnostics', undefined, admin)).body);
  assert.match(codes, /ntfy-failing/);
  assert.match(codes, /ntfy-recovered/);

  // Un envoi refusé (sujet, identifiants) compte aussi, même serveur joignable.
  ntfyAccepts = false;
  assert.equal((await call('/api/notifications/test', { channel: 'ntfy' }, admin)).status, 502);
  assert.equal((await state()).issue, 'rejected');

  // Désactivation depuis l'interface : plus aucune vérification, état « désactivé ».
  const off = await call('/api/notifications', { ntfy: { mode: 'off' } }, admin);
  assert.equal(off.body.status.ntfy.state, 'off');
  assert.equal((await call('/api/notifications/check', {})).status, 401);
});
