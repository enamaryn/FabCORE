// MVP-08.1 · alertes automatiques contre le vrai serveur : la boucle tourne sans navigateur ouvert, envoie sur
// les canaux configurés et se trace dans les diagnostics sans secret.
import test from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { createFabCore } from './server.mjs';

test('alertes (MVP-08.1) : fin de fabrication envoyée par SMTP sans navigateur ouvert, tracée sans secret', async ctx => {
  const directory = await mkdtemp(join(tmpdir(), 'fabcore-alerts-'));
  ctx.after(() => rm(directory, { recursive: true, force: true }));
  const origin = 'http://fabcore.test';
  const sent = [];
  let status = 'printing';
  const { server, token } = createFabCore({ directory, origin, activationToken: 'alerts-activation-token', alertIntervalMs: 20,
    readPrinter: async () => ({ status, issue: null, nozzle: 210, bed: 60, progress: status === 'done' ? 100 : 40, file: 'cube.gcode' }),
    notify: async (channel, settings, _internal, options) => { sent.push({ channel, to: settings.smtp?.to, ...options }); return true; } });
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
  // La télémétrie Klipper est relue au plus chaque seconde : attendre l'effet plutôt qu'un délai fixe.
  const until = async (check, label) => { for (let i = 0; i < 400 && !(await check()); i++) await delay(10); assert.ok(await check(), label); };
  const traced = async code => JSON.stringify((await call('/api/diagnostics', undefined, admin)).body).includes(code);
  const fleetStatus = async () => (await call('/api/machines', undefined, admin)).body.machines?.[0]?.status ?? (await call('/api/machines', undefined, admin)).body[0]?.status;
  const admin = (await call('/api/setup', { username: 'atelier', password: 'alerts-admin-password', token })).headers['set-cookie'][0].split(';')[0];
  const machine = (await call('/api/machines', { name: 'Voron', origin: 'http://192.168.1.40:7125' }, admin)).body.id;

  // Sans canal : rien n'est envoyé, l'absence de canal est tracée.
  await until(async () => await fleetStatus() === 'printing', 'machine vue en impression');
  await delay(100);
  status = 'done';
  await until(() => traced('alert-unrouted'), 'absence de canal tracée');
  assert.equal(sent.length, 0);

  const smtp = { enabled: true, host: 'mail.example.test', port: 587, tls: 'starttls', from: 'fabcore@example.test', to: 'atelier@example.test', auth: true, username: 'fabcore', secret: 'smtp-secret-value' };
  assert.equal((await call('/api/notifications', { smtp }, admin)).status, 200);
  status = 'printing';
  await until(async () => await fleetStatus() === 'printing', 'nouvelle impression vue');
  await delay(100);
  status = 'done';
  await until(() => sent.length === 1, 'alerte de fin envoyée');
  assert.deepEqual({ ...sent[0] }, { channel: 'smtp', to: 'atelier@example.test', title: 'FabCore - Voron : fabrication terminée', message: `Voron signale la fin de sa fabrication (cube.gcode).\n\nOuvrir dans FabCore :\nhttp://fabcore.test/app#machine/${machine}\n\n—\nFabCore, supervision de l’atelier` });
  await delay(300);
  assert.equal(sent.length, 1, 'une seule alerte par fin');

  // Centre de notifications (MVP-08.2) : historique, non lues, marque « lu » par compte.
  const feed = (await call('/api/alerts', undefined, admin)).body;
  assert.deepEqual(feed.alerts.map(entry => [entry.kind, entry.delivery, entry.channels, entry.read]), [['job-finished', 'sent', ['smtp'], false], ['job-finished', 'unrouted', [], false]]);
  assert.equal(feed.unread, 2);
  assert.equal((await call('/api/alerts')).status, 401);
  assert.equal((await call('/api/alerts/read', { upTo: 'hier' }, admin)).status, 400);
  const read = await call('/api/alerts/read', {}, admin);
  assert.equal(read.status, 200);
  assert.equal(read.body.unread, 0);
  assert.ok(read.body.alerts.every(entry => entry.read));
  assert.doesNotMatch(JSON.stringify(feed), /atelier@example|smtp-secret-value/);

  // Préférences (MVP-08.3) : affichage par compte, machines visibles seulement ; envoi par canal réglé par l'administrateur.
  assert.equal((await call('/api/alerts/preferences', { kinds: ['job-error'], muted: ['00000000-0000-4000-8000-000000000000'] }, admin)).status, 400, 'machine inconnue');
  assert.equal((await call('/api/alerts/preferences', { kinds: ['inconnu'], muted: [] }, admin)).status, 400);
  const mine = await call('/api/alerts/preferences', { kinds: ['job-error'], muted: [] }, admin);
  assert.equal(mine.status, 200);
  assert.deepEqual([mine.body.alerts.length, mine.body.unread, mine.body.preferences], [0, 0, { kinds: ['job-error'], muted: [] }]);
  assert.deepEqual((await call('/api/alerts/routing', undefined, admin)).body.smtp.kinds.length, 4, 'par défaut : tout envoyer');
  const routing = await call('/api/alerts/routing', { ntfy: { kinds: ['job-finished'], muted: [] }, smtp: { kinds: ['job-error'], muted: [machine] } }, admin);
  assert.equal(routing.status, 200);
  status = 'printing';
  await until(async () => await fleetStatus() === 'printing', 'troisième impression vue');
  await delay(100);
  status = 'done';
  await until(() => traced('alert-muted'), 'alerte exclue des envois tracée');
  assert.equal(sent.length, 1, 'rien n’est envoyé : SMTP exclut ce type, ntfy désactivé');
  await call('/api/alerts/preferences', { kinds: ['job-finished', 'job-error', 'machine-offline', 'machine-online'], muted: [] }, admin);
  assert.equal((await call('/api/alerts', undefined, admin)).body.alerts[0].delivery, 'muted');

  const diagnostics = await call('/api/diagnostics', undefined, admin);
  const codes = JSON.stringify(diagnostics.body);
  assert.match(codes, /alert-unrouted/);
  assert.match(codes, /alert-sent/);
  assert.match(codes, new RegExp(machine));
  assert.doesNotMatch(codes, /smtp-secret-value/);
});

test('notifications push (MVP-08.4) : appareils par compte, alerte selon les droits, abonnement expiré retiré', async ctx => {
  const { createECDH, randomBytes } = await import('node:crypto');
  const device = endpoint => {
    const ecdh = createECDH('prime256v1'); ecdh.generateKeys();
    return { endpoint, keys: { p256dh: ecdh.getPublicKey().toString('base64url'), auth: randomBytes(16).toString('base64url') } };
  };
  const directory = await mkdtemp(join(tmpdir(), 'fabcore-push-'));
  ctx.after(() => rm(directory, { recursive: true, force: true }));
  const origin = 'http://fabcore.test';
  const pushed = [];
  let status = 'printing', answer = 201;
  const { server, token } = createFabCore({ directory, origin, activationToken: 'push-activation-token', alertIntervalMs: 20,
    readPrinter: async () => ({ status, issue: null, nozzle: 210, bed: 60, progress: 40, file: 'cube.gcode' }),
    pushFetch: async (url, init) => { pushed.push({ url, urgency: init.headers.Urgency, auth: init.headers.Authorization }); return { status: answer }; } });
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
  const admin = (await call('/api/setup', { username: 'atelier', password: 'push-admin-password', token })).headers['set-cookie'][0].split(';')[0];
  const voron = (await call('/api/machines', { name: 'Voron', origin: 'http://192.168.1.40:7125' }, admin)).body.id;
  const prusa = (await call('/api/machines', { name: 'Prusa', origin: 'http://192.168.1.41:7125' }, admin)).body.id;
  assert.equal((await call('/api/observers', { username: 'julie', password: 'push-operator-password', role: 'operator', machines: [prusa] }, admin)).status, 201);
  const julie = (await call('/api/login', { username: 'julie', password: 'push-operator-password' })).headers['set-cookie'][0].split(';')[0];

  // PWA : manifeste, service worker et icônes servis sans session.
  const raw = path => new Promise((resolve, reject) => { request(base + path, { headers: { Host: 'fabcore.test' } }, res => { res.resume(); resolve([res.statusCode, res.headers['content-type']]); }).on('error', reject).end(); });
  assert.deepEqual(await raw('/app/sw.js'), [200, 'text/javascript; charset=utf-8']);
  assert.deepEqual(await raw('/app/manifest.webmanifest'), [200, 'application/manifest+json; charset=utf-8']);
  assert.deepEqual(await raw('/app/icons/pwa-192.png'), [200, 'image/png']);
  assert.equal((await raw('/app/icons/autre.png'))[0], 404);
  const status0 = await call('/api/push', undefined, admin);
  assert.equal(status0.status, 200);
  assert.match(status0.body.publicKey, /^[\w-]{87}$/);
  assert.deepEqual(status0.body.devices, []);
  assert.equal((await call('/api/push')).status, 401);
  assert.equal((await call('/api/push/subscribe', device('https://192.168.1.10/push'), admin)).status, 400, 'adresse locale refusée');
  assert.equal((await call('/api/push/subscribe', { endpoint: 'https://fcm.googleapis.com/fcm/send/x', keys: { p256dh: 'AAAA', auth: 'AAAA' } }, admin)).status, 400);
  const phone = await call('/api/push/subscribe', device('https://fcm.googleapis.com/fcm/send/admin'), admin);
  assert.equal(phone.status, 200);
  assert.deepEqual(phone.body.devices.map(item => item.service), ['fcm.googleapis.com']);
  assert.equal((await call('/api/push/subscribe', device('https://web.push.apple.com/julie'), julie)).body.devices.length, 1);
  assert.equal((await call('/api/push', undefined, julie)).body.devices.length, 1, 'chacun ses appareils');

  assert.deepEqual((await call('/api/push/test', {}, julie)).body, { sent: 1, failed: 0 });
  assert.equal(pushed.at(-1).url, 'https://web.push.apple.com/julie');
  assert.match(pushed.at(-1).auth, /^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=[\w-]+$/);
  pushed.length = 0;

  // Fin sur les deux machines : l'administrateur reçoit les deux, l'opératrice seulement sa machine.
  await until(async () => (({ body }) => (body.machines ?? body).filter(item => item.status === 'printing').length === 2)(await call('/api/machines', undefined, admin)), 'impressions vues');
  await delay(100);
  status = 'done';
  await until(() => pushed.length === 3, 'trois notifications push');
  assert.deepEqual(pushed.map(item => item.url).sort(), ['https://fcm.googleapis.com/fcm/send/admin', 'https://fcm.googleapis.com/fcm/send/admin', 'https://web.push.apple.com/julie']);
  const feed = (await call('/api/alerts', undefined, admin)).body.alerts;
  assert.deepEqual(feed.map(entry => [entry.delivery, entry.channels]), [['sent', ['push']], ['sent', ['push']]]);
  assert.ok(feed.some(entry => entry.machineId === voron));

  // Abonnement expiré chez le service : retiré au premier envoi refusé.
  answer = 410;
  assert.deepEqual((await call('/api/push/test', {}, julie)).body, { sent: 0, failed: 1 });
  assert.deepEqual((await call('/api/push', undefined, julie)).body.devices, []);
  assert.equal((await call('/api/push/unsubscribe', {}, admin)).status, 400);
  assert.deepEqual((await call('/api/push/unsubscribe', { endpoint: 'https://fcm.googleapis.com/fcm/send/admin' }, admin)).body.devices, []);
});
