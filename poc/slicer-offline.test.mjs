// MVP-13b.6 · parcours complet du slicer local hors ligne : vrai serveur, vrai lanceur isolé (processus, limites,
// annulation, nettoyage) et faux OrcaSlicer qui suit le contrat de la version 2.5 (arguments, fichiers produits,
// `result.json`). Aucun réseau, aucune machine : le tranchage ne doit jamais rien envoyer ni lancer.
import test from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { chmod, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { crc32 } from 'node:zlib';
import { createFabCore } from './server.mjs';

/** Faux OrcaSlicer : vérifie ce qu'il reçoit et produit les fichiers de la version 2.5 ; un réglage « lent » attend. */
const FAKE = `#!/usr/bin/env node
const fs = require('node:fs'), path = require('node:path');
const args = process.argv.slice(2), at = name => args[args.indexOf(name) + 1];
const out = at('--outputdir'), model = args.at(-1), settings = at('--load-settings');
fs.writeFileSync(path.join(out, '..', 'pid'), String(process.pid));
const head = fs.readFileSync(model).subarray(0, 4);
const kind = model.endsWith('.3mf') ? (head.toString('latin1') === 'PK\\u0003\\u0004' ? '3mf' : 'bad') : 'stl';
const finish = () => {
  if (kind === 'bad') { fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify({ return_code: -6 })); process.exit(250); }
  fs.writeFileSync(path.join(out, 'plate_1.gcode'), '; tranché hors ligne depuis ' + kind + '\\nG28\\nG1 X10 E1\\n');
  fs.writeFileSync(path.join(out, 'plate_1.statistics.json'), JSON.stringify({ summary: { time: 600, weight: 3.2, layer_count: 50 } }));
  fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify({ return_code: 0 }));
};
if (settings.includes('slow')) setTimeout(finish, 60000); else finish();
`;

async function profiles(root) {
  const write = async (path, value) => { await mkdir(dirname(join(root, path)), { recursive: true }); await writeFile(join(root, path), JSON.stringify(value)); };
  await write('Acme.json', { name: 'Acme', machine_list: [{ name: 'Acme One 0.4 nozzle', sub_path: 'machine/one.json' }, { name: 'Acme Two 0.6 nozzle', sub_path: 'machine/two.json' }],
    process_list: [{ name: '0.20mm Standard @Acme', sub_path: 'process/std.json' }, { name: '0.20mm slow @Acme', sub_path: 'process/slow.json' }],
    filament_list: [{ name: 'Acme PLA', sub_path: 'filament/pla.json' }, { name: 'Acme PETG 0.6', sub_path: 'filament/petg.json' }] });
  await write('Acme/machine/one.json', { type: 'machine', name: 'Acme One 0.4 nozzle', instantiation: 'true', printer_model: 'Acme One', printer_variant: '0.4' });
  await write('Acme/machine/two.json', { type: 'machine', name: 'Acme Two 0.6 nozzle', instantiation: 'true', printer_model: 'Acme Two', printer_variant: '0.6' });
  await write('Acme/process/std.json', { type: 'process', name: '0.20mm Standard @Acme', instantiation: 'true', layer_height: '0.2', compatible_printers: ['Acme One 0.4 nozzle'] });
  await write('Acme/process/slow.json', { type: 'process', name: '0.20mm slow @Acme', instantiation: 'true', layer_height: '0.2', compatible_printers: ['Acme One 0.4 nozzle'] });
  await write('Acme/filament/pla.json', { type: 'filament', name: 'Acme PLA', instantiation: 'true', filament_type: ['PLA'], compatible_printers: ['Acme One 0.4 nozzle'] });
  await write('Acme/filament/petg.json', { type: 'filament', name: 'Acme PETG 0.6', instantiation: 'true', filament_type: ['PETG'], compatible_printers: ['Acme Two 0.6 nozzle'] });
}

/** Archive ZIP stockée (sans compression), suffisante pour un 3MF de test. */
function zip(entries) {
  const locals = [], centrals = [];
  let offset = 0;
  for (const [name, content] of Object.entries(entries)) {
    const data = Buffer.from(content), file = Buffer.from(name), local = Buffer.alloc(30), central = Buffer.alloc(46);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt32LE(crc32(data), 14); local.writeUInt32LE(data.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(file.length, 26);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt32LE(crc32(data), 16); central.writeUInt32LE(data.length, 20); central.writeUInt32LE(data.length, 24); central.writeUInt16LE(file.length, 28); central.writeUInt32LE(offset, 42);
    locals.push(local, file, data); centrals.push(central, file);
    offset += 30 + file.length + data.length;
  }
  const directory = Buffer.concat(centrals), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(centrals.length / 2, 8); end.writeUInt16LE(centrals.length / 2, 10); end.writeUInt32LE(directory.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}
const triangle = '<vertices><vertex x="0" y="0" z="0"/><vertex x="10" y="0" z="0"/><vertex x="0" y="10" z="0"/><vertex x="0" y="0" z="10"/></vertices><triangles><triangle v1="0" v2="1" v3="2"/><triangle v1="0" v2="1" v3="3"/><triangle v1="0" v2="2" v3="3"/><triangle v1="1" v2="2" v3="3"/></triangles>';
const geometry3mf = zip({ '[Content_Types].xml': '<Types/>', '3D/3dmodel.model': `<model unit="millimeter"><resources><object id="1" type="model"><mesh>${triangle}</mesh></object></resources><build><item objectid="1"/></build></model>` });
const gcodeOnly3mf = zip({ '[Content_Types].xml': '<Types/>', 'Metadata/plate_1.gcode': 'G28\n', '3D/3dmodel.model': '<model><resources/><build/></model>' });
function stl() { const data = Buffer.alloc(84 + 50); data.writeUInt32LE(1, 80); [0, 0, 0, 10, 0, 0, 0, 10, 0].forEach((value, i) => data.writeFloatLE(value, 96 + i * 4)); return data; }

test('slicer hors ligne : STL et 3MF tranchés, archive sans maillage et profil incompatible refusés, annulation propre, jamais de lancement', async ctx => {
  const directory = await mkdtemp(join(tmpdir(), 'fabcore-slicer-offline-'));
  ctx.after(() => rm(directory, { recursive: true, force: true }));
  const root = join(directory, 'orca');
  await profiles(join(root, 'profiles'));
  const command = join(root, 'orca-slicer');
  await writeFile(command, FAKE); await chmod(command, 0o755);
  const origin = 'http://fabcore.test';
  const sent = [];
  const { server, token } = createFabCore({ directory: join(directory, 'data'), origin, activationToken: 'offline-activation-token', alertIntervalMs: 3_600_000, logLevel: 'error',
    slicer: { command, profiles: join(root, 'profiles'), memoryLimitMb: 512, timeoutMs: 30_000 },
    readPrinter: async () => ({ status: 'ready', issue: null, nozzle: 20, bed: 20, progress: 0, file: '' }),
    sendCommand: async (...args) => { sent.push(args); return { ok: true }; } });
  ctx.after(() => new Promise(resolve => server.close(resolve)));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const call = (method, path, { body, cookie, type = 'application/json' } = {}) => new Promise((resolve, reject) => {
    const payload = body === undefined ? undefined : Buffer.isBuffer(body) ? body : JSON.stringify(body);
    const req = request(base + path, { method, headers: { Host: 'fabcore.test', Origin: origin, ...(cookie ? { Cookie: cookie } : {}), ...(payload === undefined ? {} : { 'Content-Type': type, 'Content-Length': String(Buffer.byteLength(payload)) }) } }, async res => {
      const chunks = []; for await (const chunk of res) chunks.push(chunk);
      let parsed = null; try { parsed = JSON.parse(Buffer.concat(chunks).toString()); } catch { parsed = Buffer.concat(chunks).toString(); }
      resolve({ status: res.statusCode, body: parsed });
    }); req.on('error', reject); req.end(payload);
  });
  const setup = await new Promise((resolve, reject) => {
    const payload = JSON.stringify({ username: 'atelier', password: 'offline-admin-password', token });
    const req = request(base + '/api/setup', { method: 'POST', headers: { Host: 'fabcore.test', Origin: origin, 'Content-Type': 'application/json', 'Content-Length': String(Buffer.byteLength(payload)) } }, res => { res.resume(); resolve(res.headers['set-cookie'][0].split(';')[0]); });
    req.on('error', reject); req.end(payload);
  });
  const admin = setup;
  // Une machine dans le parc : rien ne doit lui être envoyé.
  const added = await call('POST', '/api/machines', { body: { name: 'Voron', origin: 'http://192.168.1.40:7125' }, cookie: admin });
  assert.ok(added.status < 300, JSON.stringify(added));
  const upload = async (name, data) => (await call('POST', '/api/library?name=' + encodeURIComponent(name), { body: data, cookie: admin, type: 'application/octet-stream' })).body;
  const settings = { printer: 'Acme One 0.4 nozzle', process: '0.20mm Standard @Acme', filament: 'Acme PLA' };
  const wait = async () => {
    for (let tries = 0; tries < 200; tries++) {
      const job = (await call('GET', '/api/slicer/job', { cookie: admin })).body.job;
      if (job.state !== 'running') return job;
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    throw new Error('tranchage sans fin');
  };
  const work = join(directory, 'data', 'slicer');
  const leftovers = async () => (await readdir(work).catch(() => [])).filter(name => name.startsWith('job-'));

  // STL puis 3MF avec géométrie : tranchés, rangés dans la bibliothèque, aucun fichier temporaire laissé.
  for (const [name, data, kind] of [['cube.stl', stl(), 'stl'], ['piece.3mf', geometry3mf, '3mf']]) {
    const model = await upload(name, data);
    assert.equal(model.model?.sliceable, true, name + ' ' + JSON.stringify(model));
    assert.equal((await call('POST', '/api/slicer/job', { body: { file: model.id, ...settings }, cookie: admin })).status, 202, name);
    const job = await wait();
    assert.equal(job.state, 'done', name + ' : ' + job.error);
    const produced = await call('GET', '/api/library/' + job.result.file, { cookie: admin });
    assert.match(produced.body, new RegExp('tranché hors ligne depuis ' + kind), name);
    assert.deepEqual(await leftovers(), [], name + ' : dossier de travail retiré');
  }

  // Archive sans maillage (3MF déjà tranché) : rangée, jamais confiée à OrcaSlicer.
  const gcodeOnly = await upload('deja-tranche.3mf', gcodeOnly3mf);
  assert.equal(gcodeOnly.model?.sliceable, false);
  assert.equal((await call('POST', '/api/slicer/job', { body: { file: gcodeOnly.id, ...settings }, cookie: admin })).body.error, 'model-not-sliceable');

  // Profil incompatible : matière d'une autre buse, réglage d'une autre imprimante.
  const cube = (await call('GET', '/api/library', { cookie: admin })).body.files.find(file => file.name === 'cube.stl');
  for (const wrong of [{ filament: 'Acme PETG 0.6' }, { printer: 'Acme Two 0.6 nozzle' }]) {
    const refused = await call('POST', '/api/slicer/job', { body: { file: cube.id, ...settings, ...wrong }, cookie: admin });
    assert.deepEqual([refused.status, refused.body.error], [409, 'slicer-profile'], JSON.stringify(wrong));
  }

  // Annulation : OrcaSlicer arrêté, dossier de travail retiré, rien ajouté à la bibliothèque.
  const before = (await call('GET', '/api/library', { cookie: admin })).body.files.length;
  assert.equal((await call('POST', '/api/slicer/job', { body: { file: cube.id, ...settings, process: '0.20mm slow @Acme' }, cookie: admin })).status, 202);
  let pid = null;
  for (let tries = 0; tries < 200 && !pid; tries++) {
    const [job] = await leftovers();
    pid = job ? Number(await readFile(join(work, job, 'pid'), 'utf8').catch(() => '')) || null : null;
    if (!pid) await new Promise(resolve => setTimeout(resolve, 25));
  }
  assert.ok(pid, 'OrcaSlicer lancé');
  assert.equal((await call('POST', '/api/slicer/job/cancel', { body: {}, cookie: admin })).status, 200);
  const cancelled = await wait();
  assert.deepEqual([cancelled.state, cancelled.error], ['cancelled', 'slicer-cancelled']);
  assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' }, 'processus arrêté');
  assert.deepEqual(await leftovers(), []);
  assert.equal((await call('GET', '/api/library', { cookie: admin })).body.files.length, before);

  // Aucun lancement automatique : aucune commande machine, aucun envoi, rien dans le journal hors bibliothèque et slicer.
  assert.deepEqual(sent, []);
  const audit = (await call('GET', '/api/audit', { cookie: admin })).body.entries;
  assert.ok(audit.some(entry => entry.action === 'POST /api/slicer/job'), 'journal lu');
  assert.deepEqual(audit.map(entry => entry.action).filter(action => action.startsWith('POST /api/machines/')), [], 'aucune écriture vers une machine');
});
