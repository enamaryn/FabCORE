// MVP-13b.3 · slicer local facultatif contre le vrai serveur : absent par défaut, profils lus seulement si le module
// est configuré, droits (observateur en lecture, tranchage réservé aux comptes qui déposent dans la bibliothèque).
import test from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createFabCore } from './server.mjs';

async function profiles(root) {
  const write = async (path, value) => { await mkdir(dirname(join(root, path)), { recursive: true }); await writeFile(join(root, path), JSON.stringify(value)); };
  await write('Acme.json', { name: 'Acme', machine_list: [{ name: 'Acme One 0.4 nozzle', sub_path: 'machine/one.json' }],
    process_list: [{ name: '0.20mm Standard @Acme', sub_path: 'process/std.json' }], filament_list: [{ name: 'Acme PLA', sub_path: 'filament/pla.json' }] });
  await write('Acme/machine/one.json', { type: 'machine', name: 'Acme One 0.4 nozzle', instantiation: 'true', printer_model: 'Acme One', printer_variant: '0.4' });
  await write('Acme/process/std.json', { type: 'process', name: '0.20mm Standard @Acme', instantiation: 'true', layer_height: '0.2', compatible_printers: ['Acme One 0.4 nozzle'] });
  await write('Acme/filament/pla.json', { type: 'filament', name: 'Acme PLA', instantiation: 'true', filament_type: ['PLA'], compatible_printers: ['Acme One 0.4 nozzle'] });
}

async function start(ctx, slicer) {
  const directory = await mkdtemp(join(tmpdir(), 'fabcore-slicer-http-'));
  ctx.after(() => rm(directory, { recursive: true, force: true }));
  const origin = 'http://fabcore.test';
  const { server, token } = createFabCore({ directory, origin, activationToken: 'slicer-activation-token', alertIntervalMs: 3_600_000, slicer: slicer?.(directory) ?? null,
    readPrinter: async () => ({ status: 'ready', issue: null, nozzle: 20, bed: 20, progress: 0, file: '' }) });
  ctx.after(() => new Promise(resolve => server.close(resolve)));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const call = (method, path, { body, cookie } = {}) => new Promise((resolve, reject) => {
    const payload = body === undefined ? undefined : JSON.stringify(body);
    const req = request(base + path, { method, headers: { Host: 'fabcore.test', Origin: origin, ...(cookie ? { Cookie: cookie } : {}), ...(payload === undefined ? {} : { 'Content-Type': 'application/json', 'Content-Length': String(Buffer.byteLength(payload)) }) } }, async res => {
      const chunks = []; for await (const chunk of res) chunks.push(chunk);
      let parsed = null; try { parsed = JSON.parse(Buffer.concat(chunks).toString()); } catch { parsed = null; }
      resolve({ status: res.statusCode, headers: res.headers, body: parsed });
    }); req.on('error', reject); req.end(payload);
  });
  const cookieOf = response => response.headers['set-cookie'][0].split(';')[0];
  const admin = cookieOf(await call('POST', '/api/setup', { body: { username: 'atelier', password: 'slicer-admin-password', token } }));
  await call('POST', '/api/observers', { body: { username: 'lecture', password: 'slicer-observer-password' }, cookie: admin });
  const observer = cookieOf(await call('POST', '/api/login', { body: { username: 'lecture', password: 'slicer-observer-password' } }));
  return { call, admin, observer, directory };
}

test('slicer local : désactivé par défaut, aucun profil lu', async ctx => {
  const { call, admin } = await start(ctx);
  assert.deepEqual((await call('GET', '/api/slicer', { cookie: admin })).body, { installed: false, canSlice: false, printers: [] });
  assert.equal((await call('GET', '/api/slicer/options?printer=Acme%20One%200.4%20nozzle', { cookie: admin })).body.error, 'slicer-unavailable');
  assert.equal((await call('GET', '/api/slicer')).status, 401);
});

test('slicer local configuré sans profils lisibles : non installé', async ctx => {
  const { call, admin } = await start(ctx, directory => ({ command: '/opt/orcaslicer/AppRun', profiles: join(directory, 'absent'), memoryLimitMb: 1024, timeoutMs: 600_000 }));
  assert.deepEqual((await call('GET', '/api/slicer', { cookie: admin })).body, { installed: false, canSlice: false, printers: [] });
});

test('slicer local configuré avec profils : choix proposés et droits', async ctx => {
  const root = await mkdtemp(join(tmpdir(), 'fabcore-slicer-profiles-'));
  ctx.after(() => rm(root, { recursive: true, force: true }));
  await profiles(root);
  const { call, admin, observer } = await start(ctx, () => ({ command: '/opt/orcaslicer/AppRun', profiles: root, memoryLimitMb: 1024, timeoutMs: 600_000 }));
  const status = (await call('GET', '/api/slicer', { cookie: admin })).body;
  assert.deepEqual(status, { installed: true, canSlice: true, printers: [{ name: 'Acme One 0.4 nozzle', vendor: 'Acme', model: 'Acme One', nozzle: '0.4' }] });
  assert.equal((await call('GET', '/api/slicer', { cookie: observer })).body.canSlice, false, 'observateur : consultation seule');
  const options = await call('GET', '/api/slicer/options?printer=' + encodeURIComponent('Acme One 0.4 nozzle'), { cookie: observer });
  assert.deepEqual(options.body, { printer: status.printers[0], processes: [{ name: '0.20mm Standard @Acme', layerHeight: 0.2 }],
    filaments: [{ name: 'Acme PLA', type: 'PLA', vendor: 'Acme', generic: false }] });
  assert.equal((await call('GET', '/api/slicer/options?printer=Inconnue', { cookie: admin })).status, 404);
  assert.equal((await call('GET', '/api/slicer/options', { cookie: admin })).status, 400);
  assert.equal((await call('GET', '/api/slicer/options?printer=x')).status, 401);
});
