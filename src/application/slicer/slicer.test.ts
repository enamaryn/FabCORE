import test from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createSlicerCatalog } from './catalog.ts';
import { sliceArguments, sliceSettings } from './settings.ts';
import { createSlicerRunner, type SliceJob, type SlicerRunner } from './runner.ts';
import { createSliceJobs, slicedName } from './jobs.ts';
import { createLibrary } from '../library.ts';
import { ServiceError } from '../errors.ts';
import { Readable } from 'node:stream';

/** Arborescence de profils au format OrcaSlicer : un constructeur, la bibliothèque de matières, héritage et conditions. */
function profiles(root: string) {
  const write = (path: string, value: unknown) => { mkdirSync(dirname(join(root, path)), { recursive: true }); writeFileSync(join(root, path), JSON.stringify(value)); };
  write('Acme.json', { name: 'Acme',
    machine_list: [{ name: 'acme_common', sub_path: 'machine/common.json' }, { name: 'Acme One 0.4 nozzle', sub_path: 'machine/one04.json' }, { name: 'Acme One 0.6 nozzle', sub_path: 'machine/one06.json' }],
    process_list: [{ name: 'fdm_process_common', sub_path: 'process/common.json' }, { name: '0.20mm Standard @Acme', sub_path: 'process/std.json' }, { name: '0.30mm Draft @Acme 0.6', sub_path: 'process/draft.json' }, { name: '0.16mm Notes @Acme', sub_path: 'process/notes.json' }, { name: 'Odd @Acme', sub_path: 'process/odd.json' }],
    filament_list: [{ name: 'Acme PLA', sub_path: 'filament/pla.json' }, { name: 'Acme PETG 0.6', sub_path: 'filament/petg.json' }] });
  write('Acme/machine/common.json', { type: 'machine', name: 'acme_common', printer_model: 'Acme One', printer_notes: 'MODEL_ONE', nozzle_diameter: ['0.4'] });
  write('Acme/machine/one04.json', { type: 'machine', name: 'Acme One 0.4 nozzle', inherits: 'acme_common', instantiation: 'true', printer_variant: '0.4' });
  write('Acme/machine/one06.json', { type: 'machine', name: 'Acme One 0.6 nozzle', inherits: 'acme_common', instantiation: 'true', printer_variant: '0.6', nozzle_diameter: ['0.6'] });
  write('Acme/process/common.json', { type: 'process', name: 'fdm_process_common', layer_height: '0.2' });
  write('Acme/process/std.json', { type: 'process', name: '0.20mm Standard @Acme', inherits: 'fdm_process_common', instantiation: 'true', compatible_printers: ['Acme One 0.4 nozzle'] });
  write('Acme/process/draft.json', { type: 'process', name: '0.30mm Draft @Acme 0.6', instantiation: 'true', layer_height: '0.3', compatible_printers: ['Acme One 0.6 nozzle'] });
  write('Acme/process/notes.json', { type: 'process', name: '0.16mm Notes @Acme', instantiation: 'true', layer_height: '0.16', compatible_printers: [], compatible_printers_condition: 'printer_notes=~/.*MODEL_ONE.*/ and nozzle_diameter[0]==0.4' });
  write('Acme/process/odd.json', { type: 'process', name: 'Odd @Acme', instantiation: 'true', compatible_printers_condition: 'printer_model == "Acme One"' });
  write('Acme/filament/pla.json', { type: 'filament', name: 'Acme PLA', inherits: 'fdm_filament_pla', instantiation: 'true', compatible_printers: ['Acme One 0.4 nozzle', 'Acme One 0.6 nozzle'] });
  write('Acme/filament/petg.json', { type: 'filament', name: 'Acme PETG 0.6', instantiation: 'true', filament_type: ['PETG'], compatible_printers: ['Acme One 0.6 nozzle'] });
  write('OrcaFilamentLibrary.json', { name: 'OrcaFilamentLibrary', filament_list: [{ name: 'fdm_filament_pla', sub_path: 'filament/base.json' }, { name: 'Generic PLA @System', sub_path: 'filament/generic.json' }, { name: 'Brand PLA @System', sub_path: 'filament/brand.json' }] });
  write('OrcaFilamentLibrary/filament/base.json', { type: 'filament', name: 'fdm_filament_pla', filament_type: ['PLA'] });
  write('OrcaFilamentLibrary/filament/generic.json', { type: 'filament', name: 'Generic PLA @System', inherits: 'fdm_filament_pla', instantiation: 'true', compatible_printers: [] });
  write('OrcaFilamentLibrary/filament/brand.json', { type: 'filament', name: 'Brand PLA @System', inherits: 'fdm_filament_pla', instantiation: 'true', compatible_printers: [] });
  write('Broken.json', '{ pas du json');
}

test('slicer : catalogue des imprimantes, réglages et matières compatibles (héritage, conditions)', ctx => {
  const root = mkdtempSync(join(tmpdir(), 'fabcore-slicer-profiles-'));
  ctx.after(() => rmSync(root, { recursive: true, force: true }));
  profiles(root);
  const catalog = createSlicerCatalog(root);
  assert.equal(catalog.available(), true);
  assert.deepEqual(catalog.printers(), [
    { name: 'Acme One 0.4 nozzle', vendor: 'Acme', model: 'Acme One', nozzle: '0.4' },
    { name: 'Acme One 0.6 nozzle', vendor: 'Acme', model: 'Acme One', nozzle: '0.6' },
  ], 'profils de base non sélectionnables écartés, constructeur illisible ignoré');
  const one = catalog.options('Acme One 0.4 nozzle')!;
  assert.deepEqual(one.processes, [{ name: '0.16mm Notes @Acme', layerHeight: 0.16 }, { name: '0.20mm Standard @Acme', layerHeight: 0.2 }], 'condition hors grammaire refusée');
  assert.deepEqual(one.filaments, [
    { name: 'Acme PLA', type: 'PLA', vendor: 'Acme', generic: false },
    { name: 'Generic PLA @System', type: 'PLA', vendor: 'OrcaFilamentLibrary', generic: true },
  ], 'matières de marque de la bibliothèque non proposées');
  const big = catalog.options('Acme One 0.6 nozzle')!;
  assert.deepEqual(big.processes.map(item => item.name), ['0.30mm Draft @Acme 0.6']);
  assert.deepEqual(big.filaments.map(item => item.name), ['Acme PETG 0.6', 'Acme PLA', 'Generic PLA @System']);
  assert.equal(catalog.options('Inconnue'), null);
  assert.equal(catalog.file('Acme', 'process', 'fdm_process_common'), null, 'profil de base jamais passé seul');
  assert.equal(createSlicerCatalog(join(root, 'absent')).available(), false);
});

test('slicer : réglages vérifiés et ligne de commande sans valeur libre', ctx => {
  const root = mkdtempSync(join(tmpdir(), 'fabcore-slicer-profiles-'));
  ctx.after(() => rmSync(root, { recursive: true, force: true }));
  profiles(root);
  const catalog = createSlicerCatalog(root);
  const settings = sliceSettings({ printer: 'Acme One 0.4 nozzle', process: '0.20mm Standard @Acme', filament: 'Generic PLA @System', infill: 25, supports: 'tree' });
  assert.deepEqual(sliceArguments(catalog, root, settings), [
    '--load-settings', `${join(root, 'Acme/machine/one04.json')};${join(root, 'Acme/process/std.json')}`,
    '--load-filaments', join(root, 'OrcaFilamentLibrary/filament/generic.json'),
    '--sparse-infill-density=25%', '--enable-support=1', '--support-type=tree(auto)',
  ]);
  assert.deepEqual(sliceArguments(catalog, root, { ...settings, infill: undefined, supports: 'off' } as never).slice(4), ['--enable-support=0']);
  assert.deepEqual(sliceArguments(catalog, root, sliceSettings({ ...settings, infill: undefined, supports: 'off', walls: 4, topLayers: 6, bottomLayers: 0, infillPattern: 'gyroid' })).slice(4),
    ['--sparse-infill-pattern=gyroid', '--wall-loops=4', '--top-shell-layers=6', '--bottom-shell-layers=0', '--enable-support=0']);
  assert.deepEqual(sliceArguments(catalog, root, sliceSettings({ printer: 'Acme One 0.4 nozzle', process: '0.20mm Standard @Acme', filament: 'Acme PLA' })).length, 4);
  for (const bad of [null, [], {}, { ...settings, infill: 101 }, { ...settings, infill: 2.5 }, { ...settings, supports: 'all' }, { ...settings, extra: 1 }, { ...settings, printer: 'a;b' }, { ...settings, process: '' }, { ...settings, walls: 21 }, { ...settings, topLayers: -1 }, { ...settings, infillPattern: 'gyroid;x' }])
    assert.throws(() => sliceSettings(bad), { message: 'slicer-settings' });
  for (const wrong of [{ process: '0.30mm Draft @Acme 0.6' }, { filament: 'Acme PETG 0.6' }, { filament: 'Brand PLA @System' }, { printer: 'Inconnue' }])
    assert.throws(() => sliceArguments(catalog, root, { ...settings, ...wrong }), { message: 'slicer-profile' }, JSON.stringify(wrong));

  // Matière des supports (MVP-13b.8) : filament 2 chargé après celui de la pièce, tout le support ou les interfaces seules.
  const two = sliceSettings({ ...settings, infill: undefined, supportFilament: 'Acme PLA' });
  assert.deepEqual(sliceArguments(catalog, root, two).slice(2), [
    '--load-filaments', `${join(root, 'OrcaFilamentLibrary/filament/generic.json')};${join(root, 'Acme/filament/pla.json')}`,
    '--enable-support=1', '--support-type=tree(auto)', '--support-filament=2', '--support-interface-filament=2',
  ]);
  assert.deepEqual(sliceArguments(catalog, root, sliceSettings({ ...settings, infill: undefined, supportFilament: 'Acme PLA', supportFilamentScope: 'interface' })).slice(-2), ['--support-filament=0', '--support-interface-filament=2']);
  assert.throws(() => sliceArguments(catalog, root, { ...two, supportFilament: 'Acme PETG 0.6' }), { message: 'slicer-profile' }, 'matière de support incompatible avec la buse');
  for (const bad of [{ supportFilament: 'Acme PLA', supports: 'off' }, { supportFilament: 'Generic PLA @System' }, { supportFilamentScope: 'interface' }, { supportFilament: 'Acme PLA', supportFilamentScope: 'body' }, { supportFilament: 'a;b' }])
    assert.throws(() => sliceSettings({ ...settings, ...bad }), { message: 'slicer-settings' }, JSON.stringify(bad));
});

/** Faux OrcaSlicer : le nom du modèle choisit le comportement. */
const FAKE = `#!/usr/bin/env node
const fs = require('node:fs'), path = require('node:path');
const args = process.argv.slice(2), out = args[args.indexOf('--outputdir') + 1], model = fs.realpathSync(args.at(-1));
fs.writeFileSync(path.join(out, '..', 'trace.json'), JSON.stringify({ args, env: process.env }));
const kind = fs.readFileSync(model, 'utf8').trim();
const done = () => {
  fs.writeFileSync(path.join(out, 'plate_1.gcode'), 'G28\\n');
  if (args.includes('--export-3mf')) fs.writeFileSync(path.join(out, 'plate.gcode.3mf'), 'PK');
  fs.writeFileSync(path.join(out, 'plate_1.statistics.json'), JSON.stringify({ summary: { time: 2479.6, weight: 11.3, layer_count: 240, filament_changes: 0 } }));
  fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify({ return_code: 0 }));
};
if (kind === 'ok') done();
else if (kind === 'slow') setTimeout(done, 60000);
else if (kind === 'fat') { const keep = []; const grow = () => { keep.push(Buffer.alloc(32 * 1024 * 1024, 1)); setTimeout(grow, 20); }; grow(); }
else if (kind === 'bed') { fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify({ return_code: -50 })); process.exit(206); }
else if (kind === 'oom') process.kill(process.pid, 'SIGKILL');
else process.exit(1);
`;

test('slicer : lanceur isolé, environnement minimal, erreurs, limite mémoire, délai et annulation', async ctx => {
  const root = mkdtempSync(join(tmpdir(), 'fabcore-slicer-run-'));
  ctx.after(() => rmSync(root, { recursive: true, force: true }));
  const command = join(root, 'orca-slicer');
  writeFileSync(command, FAKE); chmodSync(command, 0o755);
  const model = (name: string) => { const path = join(root, name + '.bin'); writeFileSync(path, name); return path; };
  const jobs = join(root, 'jobs');
  mkdirSync(join(jobs, 'job-ancien'), { recursive: true }); writeFileSync(join(jobs, 'autre.txt'), 'gardé');
  process.env.FABCORE_TEST_SECRET = 'ne-doit-pas-passer';
  ctx.after(() => { delete process.env.FABCORE_TEST_SECRET; });
  const runner = createSlicerRunner({ command, directory: jobs, memoryLimitMb: 150, timeoutMs: 1500, graceMs: 200, pollMs: 50 });
  assert.deepEqual(readdirSync(jobs), ['autre.txt'], 'restes d\u2019un arrêt brutal retirés, rien d\u2019autre');

  const result = await runner.slice({ model: model('ok'), format: 'stl', settings: ['--load-settings', 'a.json;b.json'], project: true });
  assert.match(result.output, /plate\.gcode\.3mf$/);
  assert.deepEqual(result.statistics, { seconds: 2479.6, grams: 11.3, layers: 240 });
  const work = dirname(dirname(result.output));
  const trace = JSON.parse(readFileSync(join(work, 'trace.json'), 'utf8')) as { args: string[]; env: Record<string, string> };
  assert.deepEqual(trace.args.slice(0, 4), ['--datadir', join(work, 'data'), '--load-settings', 'a.json;b.json']);
  assert.ok(trace.args.includes('--export-statistics') && trace.args.at(-1) === join(work, 'model.stl'));
  assert.equal(trace.env.TMPDIR, join(work, 'tmp'));
  assert.equal(trace.env.FABCORE_TEST_SECRET, undefined, 'aucune variable de FabCore transmise');
  result.cleanup();
  assert.equal(existsSync(work), false);

  await assert.rejects(runner.slice({ model: model('bed'), format: 'stl', settings: [] }), { message: 'slicer-outside-bed' });
  await assert.rejects(runner.slice({ model: model('crash'), format: '3mf', settings: [] }), { message: 'slicer-failed' });
  await assert.rejects(runner.slice({ model: model('oom'), format: 'stl', settings: [] }), { message: 'slicer-memory' });
  await assert.rejects(runner.slice({ model: model('fat'), format: 'stl', settings: [] }), { message: 'slicer-memory' });
  await assert.rejects(runner.slice({ model: model('slow'), format: 'stl', settings: [] }), { message: 'slicer-timeout' });

  // Annulation : arrêt rapide, aucun fichier gardé ; un seul tranchage à la fois.
  const controller = new AbortController();
  const pending = runner.slice({ model: model('slow'), format: 'stl', settings: [] }, controller.signal);
  assert.equal(runner.busy(), true);
  await assert.rejects(runner.slice({ model: model('ok'), format: 'stl', settings: [] }), { message: 'slicer-busy' });
  const asked = Date.now();
  setTimeout(() => controller.abort(), 100);
  await assert.rejects(pending, { message: 'slicer-cancelled' });
  assert.ok(Date.now() - asked < 1500, 'annulation sans attendre la fin');
  assert.equal(runner.busy(), false);
  assert.deepEqual(runner.leftovers(), ['autre.txt'], 'dossiers de travail retirés après chaque échec');

  const missing = createSlicerRunner({ command: join(root, 'absent'), directory: jobs });
  await assert.rejects(missing.slice({ model: model('ok'), format: 'stl', settings: [] }), { message: 'slicer-unavailable' });
});

/** STL binaire minimal (un triangle) : modèle tranchable pour la bibliothèque. */
const stl = () => { const data = Buffer.alloc(84 + 50); data.writeUInt32LE(1, 80); return data; };

test('slicer : travail de tranchage en arrière-plan, rangé dans la bibliothèque, un seul à la fois, annulation', async ctx => {
  const root = mkdtempSync(join(tmpdir(), 'fabcore-slicer-jobs-'));
  ctx.after(() => rmSync(root, { recursive: true, force: true }));
  profiles(join(root, 'profiles'));
  const catalog = createSlicerCatalog(join(root, 'profiles'));
  const library = createLibrary({ directory: root });
  const model = await library.add({ name: 'Support cable.stl', size: stl().length, uploadedBy: 'atelier' }, Readable.from([stl()]));
  const gcode = await library.add({ name: 'piece.gcode', size: 4, uploadedBy: 'atelier' }, Readable.from([Buffer.from('G28\n')]));
  let release: (() => void) | null = null, seen: SliceJob | null = null, failWith: string | null = null;
  const output = join(root, 'out.gcode'); writeFileSync(output, 'G1 X1\n');
  let cleaned = 0, busy = false;
  const runner = {
    busy: () => busy,
    async slice(job: SliceJob, signal?: AbortSignal) {
      seen = job; busy = true;
      try {
        await new Promise<void>((done, fail) => { release = done; signal?.addEventListener('abort', () => fail(new ServiceError(409, 'slicer-cancelled'))); });
        if (failWith) throw new ServiceError(422, failWith);
        return { output, statistics: { seconds: 3600, grams: 12.5, layers: 100 }, durationMs: 42, cleanup: () => { cleaned++; } };
      } finally { busy = false; }
    },
    leftovers: () => [],
  } as unknown as SlicerRunner;
  const finished: string[] = [];
  const jobs = createSliceJobs({ runner, catalog, profiles: join(root, 'profiles'), library, directory: join(root, 'slicer'), finished: job => finished.push(job.state) });
  const settings = { printer: 'Acme One 0.4 nozzle', process: '0.20mm Standard @Acme', filament: 'Acme PLA', infill: 20, walls: 3, infillPattern: 'gyroid' };

  assert.throws(() => jobs.start(gcode.id, settings, 'atelier'), { message: 'model-not-sliceable' });
  assert.throws(() => jobs.start('00000000-0000-0000-0000-000000000000', settings, 'atelier'), { message: 'missing' });
  assert.throws(() => jobs.start(model.id, { ...settings, walls: 0 }, 'atelier'), { message: 'slicer-settings' });
  assert.throws(() => jobs.start(model.id, { ...settings, infillPattern: 'spirale' }, 'atelier'), { message: 'slicer-settings' });
  assert.throws(() => jobs.start(model.id, { ...settings, filament: 'Acme PETG 0.6' }, 'atelier'), { message: 'slicer-profile' });
  assert.equal(jobs.current(), null);

  const started = jobs.start(model.id, settings, 'operateur');
  assert.equal(started.state, 'running');
  assert.throws(() => jobs.start(model.id, settings, 'atelier'), { message: 'slicer-busy' });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(seen!.format, 'stl');
  assert.equal(seen!.project, false);
  assert.ok(seen!.settings.includes('--sparse-infill-pattern=gyroid') && seen!.settings.includes('--wall-loops=3'));
  release!();
  await jobs.settled();
  const done = jobs.current()!;
  assert.equal(done.state, 'done');
  assert.equal(done.result!.name, 'Support-cable-Acme-One.gcode');
  assert.deepEqual([done.result!.seconds, done.result!.grams, done.result!.layers], [3600, 12.5, 100]);
  const stored = library.get(done.result!.file);
  assert.equal(stored.uploadedBy, 'operateur');
  assert.deepEqual(stored.slice, { source: { id: model.id, name: 'Support cable.stl' }, ...settings, seconds: 3600, grams: 12.5, layers: 100 });
  assert.equal(readFileSync(library.path(stored.id), 'utf8'), 'G1 X1\n');
  assert.equal(cleaned, 1, 'dossier de travail retiré après la copie');

  // Même nom ensuite : suffixe plutôt que remplacement.
  const second = jobs.start(model.id, settings, 'atelier');
  assert.throws(() => jobs.cancel('autre', false), { message: 'forbidden' }, 'un opérateur n\u2019annule que son travail');
  await new Promise(resolve => setImmediate(resolve));
  release!();
  await jobs.settled();
  assert.equal(jobs.current()!.result!.name, 'Support-cable-Acme-One-2.gcode');
  assert.equal(jobs.current()!.id, second.id);

  // Annulation (administrateur) et échec : rien n'est ajouté.
  const count = library.list().length;
  jobs.start(model.id, settings, 'operateur');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(jobs.cancel('atelier', true).state, 'running');
  await jobs.settled();
  assert.deepEqual([jobs.current()!.state, jobs.current()!.error], ['cancelled', 'slicer-cancelled']);
  failWith = 'slicer-outside-bed';
  jobs.start(model.id, settings, 'operateur');
  await new Promise(resolve => setImmediate(resolve));
  release!();
  await jobs.settled();
  assert.deepEqual([jobs.current()!.state, jobs.current()!.error], ['failed', 'slicer-outside-bed']);
  assert.equal(library.list().length, count);
  assert.throws(() => jobs.cancel('atelier', true), { message: 'missing' });
  assert.deepEqual(finished, ['done', 'done', 'cancelled', 'failed']);
  assert.equal(slicedName('ma pièce (v2).3mf', 'Bambu Lab P2S'), 'ma-pi-ce-v2-Bambu-Lab-P2S');
});
