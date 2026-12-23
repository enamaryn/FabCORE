import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { createLibrary, libraryName } from './library.ts';

const body = (text: string) => Readable.from([Buffer.from(text)]);
const read = async (stream: Readable) => { const chunks: Buffer[] = []; for await (const chunk of stream) chunks.push(chunk as Buffer); return Buffer.concat(chunks).toString(); };

test('bibliothèque : noms sûrs, taille vérifiée, quota, doublon, relecture après redémarrage', async ctx => {
  const directory = mkdtempSync(join(tmpdir(), 'fabcore-library-'));
  ctx.after(() => rmSync(directory, { recursive: true, force: true }));
  for (const name of ['cube.gcode', 'plaque.NC', 'part.bgcode', 'plate.3mf', 'a b (2).gco', 'support.STL']) assert.equal(libraryName(name), name);
  for (const name of ['../x.gcode', 'dir/x.gcode', '.hidden.gcode', ' x.gcode', 'x.txt', 'é.gcode', 'x'.repeat(200) + '.gcode', null]) assert.equal(libraryName(name), null);
  const library = createLibrary({ directory, fileLimit: 10, quota: 15 });
  const cube = await library.add({ name: 'cube.gcode', size: 4, uploadedBy: 'atelier' }, body('G28\n'));
  assert.equal(cube.family, 'fdm');
  assert.equal((await library.add({ name: 'logo.nc', size: 3, uploadedBy: 'julie' }, body('G0\n'))).family, 'laser');
  await assert.rejects(library.add({ name: 'CUBE.gcode', size: 1, uploadedBy: 'atelier' }, body('x')), { message: 'file-exists' });
  await assert.rejects(library.add({ name: 'big.gcode', size: 11, uploadedBy: 'atelier' }, body('x'.repeat(11))), { message: 'file-too-large' });
  await assert.rejects(library.add({ name: 'full.gcode', size: 9, uploadedBy: 'atelier' }, body('x'.repeat(9))), { message: 'file-quota' });
  await assert.rejects(library.add({ name: 'short.gcode', size: 5, uploadedBy: 'atelier' }, body('abc')), { message: 'file-truncated' });
  await assert.rejects(library.add({ name: 'long.gcode', size: 2, uploadedBy: 'atelier' }, body('abcdef')), { message: 'file-too-large' });
  assert.deepEqual(readdirSync(join(directory, 'library')).sort(), [...[cube.id, library.list().find(file => file.name === 'logo.nc')!.id].map(id => id + '.bin'), 'index.json'].sort(), 'aucun reste après un échec');
  const reopened = createLibrary({ directory, fileLimit: 10, quota: 15 });
  assert.deepEqual(reopened.list().map(file => file.name).sort(), ['cube.gcode', 'logo.nc']);
  assert.equal(await read(reopened.open(cube.id).stream()), 'G28\n');
  assert.equal(reopened.limits().used, 7);
  reopened.remove(cube.id);
  assert.throws(() => reopened.open(cube.id), { message: 'missing' });
  assert.throws(() => reopened.get('../../etc'), { message: 'missing' });
});
