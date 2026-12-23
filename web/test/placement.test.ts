import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { matrix4Elements, newPiece, pieceChecks, placementMesh } from '../src/placement.ts';
import { axisRotation, noRotation, placementMatrix } from '../../src/domain/placement.ts';
import { writePlacement } from '../../src/application/slicer/placement-file.ts';

function cubeStl(size = 10) {
  const c = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]].map(p => p.map(v => v * size));
  const faces = [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]];
  const data = Buffer.alloc(84 + faces.length * 50);
  data.writeUInt32LE(faces.length, 80);
  faces.forEach((face, i) => face.forEach((corner, k) => c[corner]!.forEach((v, a) => data.writeFloatLE(v, 84 + i * 50 + 12 + k * 12 + a * 4))));
  return data;
}
const bed = { minX: 0, minY: 0, maxX: 220, maxY: 220, height: 250 };
const id = '0123abcd-0000-0000-0000-000000000002';
const buffer = (data: Buffer) => data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;

test('vue du plateau : STL et 3MF (archive compressée) lus dans le navigateur comme sur le serveur', async ctx => {
  const stl = await placementMesh(buffer(cubeStl()), 'stl');
  assert.equal(stl.triangles.length / 3, 12);
  const root = mkdtempSync(join(tmpdir(), 'fabcore-place-web-'));
  ctx.after(() => rmSync(root, { recursive: true, force: true }));
  writeFileSync(join(root, 'cube.stl'), cubeStl());
  await writePlacement(join(root, 'plate.3mf'), [{ file: id, x: 20, y: 20, rotation: noRotation, scale: 1 }, { file: id, x: 60, y: 20, rotation: noRotation, scale: 1 }], new Map([[id, { path: join(root, 'cube.stl'), format: 'stl' }]]));
  const project = await placementMesh(buffer(readFileSync(join(root, 'plate.3mf'))), '3mf');
  assert.equal(project.triangles.length / 3, 24);
  await assert.rejects(placementMesh(new ArrayBuffer(10), '3mf'));
});

test('vue du plateau : nouvelle pièce, copie à côté, pièces hors plateau, matrice three.js', () => {
  const mesh = { vertices: new Float32Array([0, 0, 0, 10, 0, 0, 0, 10, 0, 0, 0, 10]), triangles: new Uint32Array([0, 1, 2, 0, 1, 3, 0, 2, 3, 1, 2, 3]) };
  const first = newPiece(id, bed);
  assert.deepEqual([first.x, first.y, first.scale], [110, 110, 1]);
  const copy = newPiece(id, bed, { item: first, footprint: placementMatrix(mesh, first).footprint }, mesh, { rotation: axisRotation('z', 90), scale: 2 });
  assert.deepEqual([copy.x, copy.y, copy.scale], [130, 110, 2], 'à 5 mm à droite de la première');
  const meshes = new Map([[id, mesh]]);
  assert.deepEqual(pieceChecks([first, { ...first, x: 216 }, { ...first, file: 'autre' }], meshes, bed).checks, ['ok', 'off-bed', 'loading']);
  // Matrix4.set (ligne par ligne, vecteurs colonne) donne le même point que la matrice 3MF (vecteurs ligne).
  const m = placementMatrix(mesh, { ...first, rotation: axisRotation('x', 30) }).matrix, e = matrix4Elements(m);
  const [x, y, z] = [1, 2, 3];
  assert.deepEqual([e[0] * x + e[1] * y + e[2] * z + e[3], e[4] * x + e[5] * y + e[6] * z + e[7], e[8] * x + e[9] * y + e[10] * z + e[11]].map(v => v.toFixed(6)),
    [x * m[0]! + y * m[3]! + z * m[6]! + m[9]!, x * m[1]! + y * m[4]! + z * m[7]! + m[10]!, x * m[2]! + y * m[5]! + z * m[8]! + m[11]!].map(v => v.toFixed(6)));
});
