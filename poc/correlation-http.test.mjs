// MIG-03.2.2/3 : corrélation des journaux, niveaux, refus réseau et résultat inconnu sans rejeu.
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { setImmediate } from 'node:timers/promises';
import { test } from 'node:test';
import { createFabCore } from './server.mjs';

const origin = 'http://fabcore.test';
async function start(ctx, options = {}, machine = { kind: 'klipper', name: 'Voron', origin: 'http://192.168.1.20:7125', apiKey: 'secret-moonraker-key' }) {
  const directory = await mkdtemp(join(tmpdir(), 'fabcore-correlation-'));
  ctx.after(() => rm(directory, { recursive: true, force: true }));
  const sent = [];
  const { server, token } = createFabCore({ directory, origin, activationToken: 'correlation-activation',
    readPrinter: async () => ({ status: 'printing', issue: null, progress: 40, nozzle: 210, bed: 60, file: 'cube.gcode' }),
    sendCommand: async (machine, action) => { sent.push(action); const failure = new Error('connect ECONNREFUSED'); failure.code = 'ECONNREFUSED'; throw failure; },
    ...options });
  ctx.after(() => new Promise(resolve => server.close(resolve)));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const send = (path, { method = 'GET', body, cookie, headers = {} } = {}) => new Promise((resolve, reject) => {
    const payload = body === undefined ? undefined : JSON.stringify(body);
    const req = request(base + path, { method, headers: { Host: 'fabcore.test', Origin: origin, ...(cookie ? { Cookie: cookie } : {}), ...(payload ? { 'Content-Type': 'application/json' } : {}), ...headers } }, async res => {
      const chunks = []; for await (const chunk of res) chunks.push(chunk);
      const text = Buffer.concat(chunks).toString();
      resolve({ status: res.statusCode, headers: res.headers, json: text ? JSON.parse(text) : null });
    });
    req.on('error', reject); req.end(payload);
  });
  const setup = await send('/api/setup', { method: 'POST', body: { username: 'atelier', password: 'long-enough-password', token } });
  const cookie = setup.headers['set-cookie'][0].split(';')[0];
  const id = (await send('/api/machines', { method: 'POST', body: machine, cookie })).json.id;
  return { send, cookie, id, sent };
}

test('corrélation : identifiant renvoyé, repris dans le journal de la requête, refus réseau inconnu sans rejeu', async ctx => {
  const { send, cookie, id, sent } = await start(ctx);
  const generated = await send('/api/session');
  assert.match(generated.headers['x-request-id'], /^[0-9a-f-]{36}$/);
  assert.match((await send('/api/session', { headers: { 'X-Request-Id': 'bad id' } })).headers['x-request-id'], /^[0-9a-f-]{36}$/, 'valeur invalide remplacée');
  const command = await send(`/api/machines/${id}/command`, { method: 'POST', body: { action: 'pause' }, cookie, headers: { 'X-Request-Id': 'atelier-req-0042' } });
  assert.equal(command.headers['x-request-id'], 'atelier-req-0042');
  assert.deepEqual([command.status, command.json], [504, { error: 'command-unconfirmed' }], 'refus réseau : résultat inconnu, jamais un succès');
  assert.deepEqual(sent, ['pause'], 'aucun rejeu');
  const { lines } = (await send(`/api/machines/${id}/logs`, { cookie })).json;
  const correlated = lines.filter(line => line.requestId === 'atelier-req-0042');
  assert.ok(correlated.length >= 2, 'début et erreur de l’opération rattachés à la requête');
  assert.ok(correlated.every(line => ['debug', 'info', 'warn', 'error'].includes(line.level)));
  assert.ok(correlated.some(line => line.event === 'operation-error' && line.level === 'debug' && line.details.code === 'operation-failed'));
  assert.ok(!JSON.stringify(lines).includes('secret-moonraker-key'), 'clé API jamais journalisée');
  const diagnostics = (await send('/api/diagnostics', { cookie })).json;
  assert.ok(diagnostics.events.every(event => typeof event.level === 'string'));
});

test('niveaux : FABCORE_LOG_LEVEL=info écarte les échanges protocolaires', async ctx => {
  const { send, cookie, id } = await start(ctx, { logLevel: 'info' });
  await send(`/api/machines/${id}/command`, { method: 'POST', body: { action: 'pause' }, cookie });
  const { lines } = (await send(`/api/machines/${id}/logs`, { cookie })).json;
  assert.equal(lines.some(line => line.area === 'protocol' || line.level === 'debug'), false);
});

test('CC2 : erreurs caméra et téléchargement corrélées depuis les routes HTTP', async ctx => {
  const accessCode = 'fake/CC2+token=demo';
  const encoded = encodeURIComponent(accessCode);
  const secretUrl = 'http://192.168.1.60/download?X-Token=' + encoded;
  const cause = code => Object.assign(new Error(accessCode + ' ' + secretUrl), { code });
  let cameraOpening = true;
  let cameraStatus = 200;
  let cameraType = 'multipart/x-mixed-replace; boundary=frame';
  let downloadStatus;
  const { send, cookie, id } = await start(ctx, {
    readCC2: async () => ({ status: 'ready', serial: 'CC2TEST01' }),
    identifyCC2: async machine => ({ serial: machine.serial }),
    async openCamera() {
      await setImmediate();
      if (cameraOpening) throw cause('ECONNREFUSED');
      const upstream = Readable.from((async function* () {
        await setImmediate();
        throw cause('ECONNRESET');
      })());
      upstream.statusCode = cameraStatus;
      upstream.headers = { 'content-type': cameraType };
      return upstream;
    },
    async fetchFiles(url) {
      await setImmediate();
      if (!downloadStatus) throw new TypeError(String(url), { cause: cause('UND_ERR_SOCKET') });
      return new Response(secretUrl, { status: downloadStatus, headers: { 'X-Token': accessCode } });
    },
  }, { kind: 'elegoo', name: 'CC2', host: '192.168.1.60', accessCode });
  assert.match(id, /^[0-9a-f-]{36}$/);

  const call = (path, requestId) => send(`/api/machines/${id}/${path}`, { cookie, headers: { 'X-Request-Id': requestId } });
  const opening = await call('camera', 'cc2-http-opening');
  assert.deepEqual([opening.status, opening.json], [502, { error: 'camera-unavailable' }]);
  cameraOpening = false;
  const reading = await call('camera/preview', 'cc2-http-reading');
  assert.deepEqual([reading.status, reading.json], [502, { error: 'camera-unavailable' }]);
  cameraStatus = 503;
  const httpFailure = await call('camera', 'cc2-camera-http-status');
  assert.deepEqual([httpFailure.status, httpFailure.json], [502, { error: 'camera-unavailable' }]);
  cameraStatus = 200;
  cameraType = 'text/html; token=' + accessCode;
  const contentFailure = await call('camera', 'cc2-camera-content-type');
  assert.deepEqual([contentFailure.status, contentFailure.json], [502, { error: 'camera-unavailable' }]);
  const rejected = await call('file?path=demo.gcode&download=1', 'cc2-http-fetch');
  assert.deepEqual([rejected.status, rejected.json], [502, { error: 'files-unavailable' }]);
  downloadStatus = 404;
  const missing = await call('file?path=demo.gcode&download=1', 'cc2-http-status');
  assert.deepEqual([missing.status, missing.json], [404, { error: 'missing' }]);

  const { lines } = (await call('logs', 'cc2-http-logs')).json;
  for (const [requestId, event, details] of [
    ['cc2-http-opening', 'interrupted', { phase: 'opening', causeCode: 'ECONNREFUSED', beforeFirstFrame: true }],
    ['cc2-http-reading', 'interrupted', { phase: 'reading', causeCode: 'ECONNRESET', beforeFirstFrame: true }],
    ['cc2-camera-http-status', 'interrupted', { phase: 'http-response', status: 503, outcome: 'camera-http-status', beforeFirstFrame: true }],
    ['cc2-camera-content-type', 'interrupted', { phase: 'http-response', status: 200, outcome: 'camera-content-type', beforeFirstFrame: true }],
    ['cc2-http-fetch', 'operation-error', { phase: 'fetch', causeCode: 'UND_ERR_SOCKET' }],
    ['cc2-http-status', 'operation-error', { phase: 'http-response', status: 404 }],
  ]) {
    const line = lines.find(entry => entry.requestId === requestId && entry.event === event);
    assert.ok(line, requestId);
    for (const [key, value] of Object.entries(details)) assert.equal(line.details[key], value);
  }
  for (const secret of [accessCode, encoded, 'X-Token']) assert.equal(JSON.stringify(lines).includes(secret), false);
});
