import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crc32, deflateRawSync } from 'node:zlib';
import { declaresScripts, inspectModel, modelProblem } from './model-inspect.ts';

/** Archive ZIP minimale (entrées stockées ou compressées), comme un 3MF. */
function zip(entries: Record<string, string | Buffer>, { deflate = true } = {}): Buffer {
  const locals: Buffer[] = [], centrals: Buffer[] = [];
  let offset = 0;
  for (const [name, content] of Object.entries(entries)) {
    const data = Buffer.isBuffer(content) ? content : Buffer.from(content);
    const packed = deflate ? deflateRawSync(data) : data, file = Buffer.from(name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(deflate ? 8 : 0, 8);
    local.writeUInt32LE(crc32(data), 14); local.writeUInt32LE(packed.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(file.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(deflate ? 8 : 0, 10);
    central.writeUInt32LE(crc32(data), 16); central.writeUInt32LE(packed.length, 20); central.writeUInt32LE(data.length, 24); central.writeUInt16LE(file.length, 28); central.writeUInt32LE(offset, 42);
    locals.push(local, file, packed); centrals.push(central, file);
    offset += 30 + file.length + packed.length;
  }
  const directory = Buffer.concat(centrals), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(centrals.length / 2, 8); end.writeUInt16LE(centrals.length / 2, 10);
  end.writeUInt32LE(directory.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}
const mesh = (count: number) => '<?xml version="1.0"?><model><resources><object id="1" type="model"><mesh><vertices><vertex x="0" y="0" z="0"/><vertex x="1" y="0" z="0"/><vertex x="0" y="1" z="0"/></vertices><triangles>' +
  '<triangle v1="0" v2="1" v3="2"/>'.repeat(count) + '</triangles></mesh></object></resources><build><item objectid="1"/></build></model>';
function binaryStl(count: number, header = 'binary'): Buffer {
  const buffer = Buffer.alloc(84 + 50 * count);
  buffer.write(header, 0, 'latin1'); buffer.writeUInt32LE(count, 80);
  return buffer;
}
const asciiStl = (count: number) => 'solid cube\n' + '  facet normal 0 0 1\n    outer loop\n      vertex 0 0 0\n      vertex 1 0 0\n      vertex 0 1 0\n    endloop\n  endfacet\n'.repeat(count) + 'endsolid cube\n';

test('modèle : STL binaire et ASCII comptés, STL abîmé refusé', async ctx => {
  const directory = mkdtempSync(join(tmpdir(), 'fabcore-model-'));
  ctx.after(() => rmSync(directory, { recursive: true, force: true }));
  const write = (name: string, content: string | Buffer) => { const path = join(directory, name); writeFileSync(path, content); return path; };
  assert.deepEqual(await inspectModel(write('a.stl', binaryStl(12)), 'a.stl'), { format: 'stl', triangles: 12, objects: 1, slicedPlates: 0, sliceable: true, embeddedScripts: false });
  // En-tête binaire commençant par « solid » : la taille exacte désigne un STL binaire.
  assert.equal((await inspectModel(write('b.stl', binaryStl(3, 'solid trompeur')), 'b.stl')).triangles, 3);
  // Assez de triangles pour couvrir plusieurs morceaux de lecture (motif à cheval compris).
  assert.equal((await inspectModel(write('c.stl', asciiStl(2000)), 'c.stl')).triangles, 2000);
  for (const [name, content] of [['court.stl', 'solid'], ['tronque.stl', binaryStl(10).subarray(0, 300)], ['vide.stl', binaryStl(0)], ['texte.stl', 'bonjour '.repeat(20)], ['sans-sommet.stl', 'solid x\nfacet normal 0 0 1\nendfacet\n'.repeat(10)]] as const)
    await assert.rejects(inspectModel(write(name, content), name), { message: 'model-unreadable' }, name);
});

test('modèle : 3MF avec maillage, G-code seul, archive vide ou abîmée, scripts embarqués', async ctx => {
  const directory = mkdtempSync(join(tmpdir(), 'fabcore-model-'));
  ctx.after(() => rmSync(directory, { recursive: true, force: true }));
  const write = (name: string, content: Buffer) => { const path = join(directory, name); writeFileSync(path, content); return path; };
  const types = { '[Content_Types].xml': '<Types/>', '_rels/.rels': '<Relationships/>' };
  const withMesh = await inspectModel(write('m.3mf', zip({ ...types, '3D/3dmodel.model': mesh(5000), '3D/Objects/part_2.model': mesh(7) })), 'm.3mf');
  assert.deepEqual(withMesh, { format: '3mf', triangles: 5007, objects: 2, slicedPlates: 0, sliceable: true, embeddedScripts: false });
  assert.equal(modelProblem(withMesh), null);
  assert.equal((await inspectModel(write('stocke.3mf', zip({ ...types, '3D/3dmodel.model': mesh(4) }, { deflate: false })), 'stocke.3mf')).triangles, 4);

  const gcodeOnly = await inspectModel(write('g.3mf', zip({ ...types, 'Metadata/plate_1.gcode': 'G28\n', 'Metadata/plate_1.gcode.md5': 'x', 'Metadata/plate_2.gcode': 'G28\n' })), 'g.3mf');
  assert.deepEqual([gcodeOnly.sliceable, gcodeOnly.slicedPlates, modelProblem(gcodeOnly)], [false, 2, 'model-gcode-only']);
  assert.equal(modelProblem(await inspectModel(write('vide.3mf', zip(types)), 'vide.3mf')), 'model-empty');
  // Projet tranché avec son maillage : retranchable.
  assert.deepEqual((({ sliceable, slicedPlates }) => [sliceable, slicedPlates])(await inspectModel(write('both.3mf', zip({ ...types, '3D/3dmodel.model': mesh(2), 'Metadata/plate_1.gcode': 'G28\n' })), 'both.3mf')), [true, 1]);

  const scripted = zip({ ...types, '3D/3dmodel.model': mesh(1), 'Metadata/project_settings.config': JSON.stringify({ post_process: ['/usr/bin/touch /tmp/x'] }) });
  assert.equal((await inspectModel(write('s.3mf', scripted), 's.3mf')).embeddedScripts, true);
  const prusa = zip({ ...types, '3D/3dmodel.model': mesh(1), 'Metadata/Slic3r_PE.config': '; layer_height = 0.2\n; post_process = /bin/sh evil.sh\n' });
  assert.equal((await inspectModel(write('p.3mf', prusa), 'p.3mf')).embeddedScripts, true);

  await assert.rejects(inspectModel(write('abime.3mf', Buffer.from('PK pas une archive')), 'abime.3mf'), { message: 'model-unreadable' });
  const broken = zip({ ...types, '3D/3dmodel.model': mesh(50) });
  await assert.rejects(inspectModel(write('coupe.3mf', broken.subarray(0, broken.length - 30)), 'coupe.3mf'), { message: 'model-unreadable' });
  // Données compressées corrompues : refus propre, sans exception non traitée.
  const corrupt = Buffer.from(broken); corrupt.fill(0xff, 80, 120);
  await assert.rejects(inspectModel(write('corrompu.3mf', corrupt), 'corrompu.3mf'), { message: 'model-unreadable' });
});

test('modèle : scripts déclarés selon le format des réglages', () => {
  assert.equal(declaresScripts(JSON.stringify({ post_process: [] })), false);
  assert.equal(declaresScripts(JSON.stringify({ post_process: [''] })), false);
  assert.equal(declaresScripts(JSON.stringify({ post_process: ['python3 x.py'] })), true);
  assert.equal(declaresScripts(JSON.stringify({ layer_height: '0.2' })), false);
  assert.equal(declaresScripts('; post_process = \n; layer_height = 0.2'), false);
  assert.equal(declaresScripts('post_process = /usr/bin/script'), true);
});
