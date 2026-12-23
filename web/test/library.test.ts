import test from 'node:test';
import assert from 'node:assert/strict';
import { createApi, type LibraryFile } from '../src/api.ts';
import { parseRoute } from '../src/route.ts';
import { canReceive, guessFamily, libraryCandidates, libraryExtension, modelFile, modelState, sendName } from '../src/library.ts';
import type { MachineData } from '../src/types.ts';

const machine = (id: string, changes: Record<string, unknown> = {}) => ({ id, name: id, kind: 'klipper', status: 'ready', cameraOpen: false, capabilities: { files: true, printJob: true, fileFamily: 'fdm' }, ...changes }) as unknown as MachineData;
const file = (name: string, family: 'fdm' | 'laser' = 'fdm', size = 100): LibraryFile => ({ id: 'f', name, size, family, uploadedBy: 'atelier', uploadedAt: '2026-12-15T10:00:00.000Z' });

test('bibliothèque : route, appels API et envoi vers une seule machine', async () => {
  assert.deepEqual(parseRoute('#library'), { kind: 'library' });
  const calls: Array<[string, string | undefined]> = [];
  const api = createApi(async (url, init) => {
    calls.push([String(url), typeof init?.body === 'string' ? init.body : undefined]);
    return String(url).endsWith('/send') ? Response.json({ path: 'cube.gcode', destination: 'm1' }) : Response.json({ files: [], limits: { fileLimit: 1, quota: 2, used: 0 }, canUpload: true });
  });
  assert.equal((await api.library()).canUpload, true);
  assert.deepEqual(await api.librarySend('f1', 'm1', 'cube.gcode'), { path: 'cube.gcode', destination: 'm1' });
  await api.libraryDelete('f1');
  assert.deepEqual(calls, [['/api/library', undefined], ['/api/library/f1/send', JSON.stringify({ machine: 'm1', name: 'cube.gcode', confirm: true })], ['/api/library/f1/delete', '{}']]);
  const wrong = createApi(async () => Response.json({ path: 'cube.gcode', destination: 'autre' }));
  await assert.rejects(wrong.librarySend('f1', 'm1', 'cube.gcode'), /upload-unknown/);
});

test('bibliothèque : machines compatibles par famille, format et taille ; destination disponible', () => {
  const machines = [machine('voron'), machine('mk4', { kind: 'prusalink' }), machine('p2s', { kind: 'bambu', capabilities: { files: true, projects: true, fileFamily: 'fdm' } }),
    machine('ray5', { kind: 'longer-ray5', capabilities: { files: true, fileFamily: 'laser' } }), machine('none', { capabilities: { files: false } })];
  assert.deepEqual(libraryCandidates(file('cube.gcode'), machines).map(item => item.id), ['voron', 'mk4', 'p2s']);
  assert.deepEqual(libraryCandidates(file('cube.bgcode'), machines).map(item => item.id), ['mk4']);
  assert.deepEqual(libraryCandidates(file('plate.3mf'), machines).map(item => item.id), ['p2s']);
  assert.deepEqual(libraryCandidates(file('logo.nc', 'laser'), machines).map(item => item.id), ['ray5']);
  assert.deepEqual(libraryCandidates(file('big.nc', 'laser', 20 * 1024 * 1024), machines).map(item => item.id), [], 'Ray5 : 16 Mio au plus');
  assert.equal(guessFamily('logo.NC'), 'laser'); assert.equal(guessFamily('cube.gcode'), 'fdm');
  assert.equal(canReceive(machine('a'), 'admin'), true);
  assert.equal(canReceive(machine('a'), 'observer'), false);
  assert.equal(canReceive(machine('a', { status: 'offline' }), 'admin'), false);
  assert.equal(canReceive(machine('r', { kind: 'longer-ray5', status: 'printing' }), 'admin'), false);
  assert.equal(sendName(file('cube.gcode'), 'copie.gcode', machine('a')), true);
  assert.equal(sendName(file('cube.gcode'), 'copie.3mf', machine('a')), false);
  assert.equal(sendName(file('cube.bgcode'), 'cube.gcode', machine('mk4', { kind: 'prusalink' })), false);
});

test('bibliothèque : modèle 3D source (MVP-13b.2), jamais envoyé sans tranchage', () => {
  const machines = [machine('voron'), machine('p2s', { kind: 'bambu', capabilities: { files: true, projects: true, fileFamily: 'fdm' } })];
  const summary = { format: '3mf' as const, triangles: 10, objects: 1, slicedPlates: 0, sliceable: true, embeddedScripts: false };
  assert.equal(libraryExtension.test('support.STL'), true);
  assert.equal(modelFile('support.stl') && modelFile('plate.3mf') && !modelFile('cube.gcode'), true);
  assert.deepEqual(libraryCandidates({ ...file('support.stl'), model: { ...summary, format: 'stl' } }, machines), []);
  assert.deepEqual(libraryCandidates({ ...file('modele.3mf'), model: summary }, machines), [], '3MF sans plaque tranchée');
  assert.deepEqual(libraryCandidates({ ...file('plaque.3mf'), model: { ...summary, slicedPlates: 1 } }, machines).map(item => item.id), ['p2s']);
  assert.deepEqual(libraryCandidates(file('ancien.3mf'), machines).map(item => item.id), ['p2s'], '3MF déposé avant MVP-13b.2 : inchangé');
  assert.equal(modelState(file('cube.gcode')), null);
  assert.equal(modelState({ ...file('m.3mf'), model: summary }), 'sliceable');
  assert.equal(modelState({ ...file('g.3mf'), model: { ...summary, triangles: 0, sliceable: false, slicedPlates: 2 } }), 'gcode-only');
  assert.equal(modelState({ ...file('v.3mf'), model: { ...summary, triangles: 0, sliceable: false } }), 'empty');
});
