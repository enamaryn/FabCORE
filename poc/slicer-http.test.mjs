// MVP-13b.3 · slicer local facultatif contre le vrai serveur : absent par défaut, profils lus seulement si le module
// est configuré, droits (observateur en lecture, tranchage réservé aux comptes qui déposent dans la bibliothèque).
import test from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createFabCore } from './server.mjs';
import { ServiceError } from '../src/application/errors.ts';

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
  const call = (method, path, { body, cookie, type = 'application/json' } = {}) => new Promise((resolve, reject) => {
    const payload = body === undefined ? undefined : Buffer.isBuffer(body) ? body : JSON.stringify(body);
    const req = request(base + path, { method, headers: { Host: 'fabcore.test', Origin: origin, ...(cookie ? { Cookie: cookie } : {}), ...(payload === undefined ? {} : { 'Content-Type': type, 'Content-Length': String(Buffer.byteLength(payload)) }) } }, async res => {
      const chunks = []; for await (const chunk of res) chunks.push(chunk);
      let parsed = null; try { parsed = JSON.parse(Buffer.concat(chunks).toString()); } catch { parsed = null; }
      resolve({ status: res.statusCode, headers: res.headers, body: parsed });
    }); req.on('error', reject); req.end(payload);
  });
  const cookieOf = response => response.headers['set-cookie'][0].split(';')[0];
  const admin = cookieOf(await call('POST', '/api/setup', { body: { username: 'atelier', password: 'slicer-admin-password', token } }));
  await call('POST', '/api/observers', { body: { username: 'lecture', password: 'slicer-observer-password' }, cookie: admin });
  await call('POST', '/api/observers', { body: { username: 'julie', password: 'slicer-operator-password', role: 'operator', machines: [] }, cookie: admin });
  const observer = cookieOf(await call('POST', '/api/login', { body: { username: 'lecture', password: 'slicer-observer-password' } }));
  const operator = cookieOf(await call('POST', '/api/login', { body: { username: 'julie', password: 'slicer-operator-password' } }));
  return { call, admin, observer, operator, directory };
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

test('slicer local : travail de tranchage, fichier rangé dans la bibliothèque, droits et annulation, jamais envoyé', async ctx => {
  const root = await mkdtemp(join(tmpdir(), 'fabcore-slicer-profiles-'));
  ctx.after(() => rm(root, { recursive: true, force: true }));
  await profiles(root);
  const output = join(root, 'plate_1.gcode');
  await writeFile(output, 'G28\nG1 X10\n');
  const runs = [];
  let release = null, busy = false;
  // Faux lanceur : mêmes contrats que createSlicerRunner (arguments, annulation, nettoyage).
  const runner = () => ({
    busy: () => busy,
    async slice(job, signal) {
      runs.push(job); busy = true;
      try {
        await new Promise((done, fail) => { release = done; signal?.addEventListener('abort', () => fail(new ServiceError(409, 'slicer-cancelled'))); });
        return { output, statistics: { seconds: 1800, grams: 7.5, layers: 60 }, durationMs: 5, cleanup: () => {} };
      } finally { busy = false; }
    },
  });
  const { call, admin, observer, operator, directory } = await start(ctx, () => ({ command: '/opt/orcaslicer/AppRun', profiles: root, memoryLimitMb: 1024, timeoutMs: 600_000, runner }));
  assert.equal((await call('POST', '/api/slicer/job', { body: { file: '00000000-0000-0000-0000-000000000000', printer: 'x', process: 'x', filament: 'x' }, cookie: operator })).status, 404, 'opérateur (type « fichiers » par défaut) : autorisé, modèle absent');
  const stl = Buffer.alloc(134); stl.writeUInt32LE(1, 80);
  const model = (await call('POST', '/api/library?name=cube.stl', { body: stl, cookie: admin, type: 'application/octet-stream' })).body;
  assert.equal(model.model.sliceable, true);
  const body = { file: model.id, printer: 'Acme One 0.4 nozzle', process: '0.20mm Standard @Acme', filament: 'Acme PLA', supports: 'off', walls: 3 };
  assert.deepEqual((await call('GET', '/api/slicer/job', { cookie: observer })).body, { job: null });
  assert.equal((await call('POST', '/api/slicer/job', { body })).status, 401);
  assert.equal((await call('POST', '/api/slicer/job', { body, cookie: observer })).status, 403, 'observateur : jamais de tranchage');
  assert.equal((await call('POST', '/api/slicer/job', { body: { ...body, walls: 99 }, cookie: admin })).status, 400);
  assert.equal((await call('POST', '/api/slicer/job', { body: { ...body, filament: 'Autre' }, cookie: admin })).body.error, 'slicer-profile');

  const started = await call('POST', '/api/slicer/job', { body, cookie: admin });
  assert.equal(started.status, 202);
  assert.equal(started.body.state, 'running');
  assert.equal((await call('POST', '/api/slicer/job', { body, cookie: admin })).body.error, 'slicer-busy');
  const running = (await call('GET', '/api/slicer/job', { cookie: observer })).body.job;
  assert.deepEqual([running.id, running.state, running.startedBy], [started.body.id, 'running', 'atelier']);
  assert.equal(runs[0].model, join(directory, 'library', model.id + '.bin'));
  assert.ok(runs[0].settings.includes('--wall-loops=3') && runs[0].settings.includes('--enable-support=0'));
  release();
  let job;
  for (let tries = 0; tries < 50; tries++) { job = (await call('GET', '/api/slicer/job', { cookie: admin })).body.job; if (job.state !== 'running') break; await new Promise(resolve => setTimeout(resolve, 20)); }
  assert.equal(job.state, 'done');
  assert.deepEqual([job.result.name, job.result.seconds, job.result.grams], ['cube-Acme-One.gcode', 1800, 7.5]);
  const files = (await call('GET', '/api/library', { cookie: observer })).body.files;
  const sliced = files.find(file => file.id === job.result.file);
  assert.deepEqual([sliced.family, sliced.slice.source.name, sliced.slice.walls], ['fdm', 'cube.stl', 3]);
  assert.equal(await readFile(join(directory, 'library', sliced.id + '.bin'), 'utf8'), 'G28\nG1 X10\n');

  // Annulation : l'opérateur sans droit « fichiers » ne peut rien ; l'administrateur annule.
  await call('POST', '/api/slicer/job', { body, cookie: admin });
  assert.equal((await call('POST', '/api/slicer/job/cancel', { body: {}, cookie: observer })).status, 403);
  const cancelled = await call('POST', '/api/slicer/job/cancel', { body: {}, cookie: admin });
  assert.equal(cancelled.status, 200);
  for (let tries = 0; tries < 50; tries++) { job = (await call('GET', '/api/slicer/job', { cookie: admin })).body.job; if (job.state !== 'running') break; await new Promise(resolve => setTimeout(resolve, 20)); }
  assert.deepEqual([job.state, job.error], ['cancelled', 'slicer-cancelled']);
  assert.equal((await call('POST', '/api/slicer/job/cancel', { body: {}, cookie: admin })).status, 404);
  assert.equal((await call('GET', '/api/library', { cookie: admin })).body.files.length, 2, 'rien ajouté après annulation');
});
