import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MeshError, parse3mf, parseStl, type Mesh } from './mesh.ts';
import { axisRotation, compose, faceDown, noRotation, onBed, placementItems, placementMatrix, validRotation } from './placement.ts';
import { readMesh, writePlacement } from '../application/slicer/placement-file.ts';

/** Cube de côté `size` posé à l'origine, en STL binaire (sommets répétés comme dans tout STL). */
function cubeStl(size = 10) {
  const c = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]].map(p => p.map(v => v * size));
  const faces = [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]];
  const data = Buffer.alloc(84 + faces.length * 50);
  data.writeUInt32LE(faces.length, 80);
  faces.forEach((face, i) => face.forEach((corner, k) => c[corner]!.forEach((v, a) => data.writeFloatLE(v, 84 + i * 50 + 12 + k * 12 + a * 4))));
  return data;
}
const near = (actual: number, expected: number, label = '') => assert.ok(Math.abs(actual - expected) < 1e-4, `${label} ${actual} ≠ ${expected}`);

test('maillages : STL binaire et ASCII fusionnés, 3MF avec composants dans un autre fichier et transformations', () => {
  const binary = parseStl(cubeStl());
  assert.deepEqual([binary.vertices.length / 3, binary.triangles.length / 3], [8, 12], 'sommets fusionnés : maillage fermé');
  const ascii = parseStl(new TextEncoder().encode('solid a\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 1 0 0\nvertex 0 1 0\nendloop\nendfacet\nendsolid a\n'));
  assert.deepEqual([ascii.vertices.length / 3, ascii.triangles.length / 3], [3, 1]);
  assert.throws(() => parseStl(new TextEncoder().encode('pas un stl')), MeshError);
  // Projet OrcaSlicer : objet racine fait d'un composant défini dans 3D/Objects, décalé de 100 en X, posé deux fois.
  const files = new Map([
    ['3D/3dmodel.model', `<model xmlns:p="http://schemas.microsoft.com/3dmanufacturing/production/2015/06"><resources><object id="2" type="model"><components><component p:path="/3D/Objects/object_1.model" objectid="1" transform="1 0 0 0 1 0 0 0 1 100 0 0"/></components></object></resources>
<build><item objectid="2" transform="1 0 0 0 1 0 0 0 1 0 0 5"/><item objectid="2" printable="0"/><item objectid="2" transform="1 0 0 0 1 0 0 0 1 0 50 0"/></build></model>`],
    ['3D/Objects/object_1.model', '<model><resources><object id="1" type="model"><mesh><vertices><vertex x="0" y="0" z="0"/><vertex x="1" y="0" z="0"/><vertex x="0" y="1" z="0"/></vertices><triangles><triangle v1="0" v2="1" v3="2"/></triangles></mesh></object></resources></model>'],
  ]);
  const mesh = parse3mf(files);
  assert.equal(mesh.triangles.length / 3, 2, 'pièce non imprimable ignorée');
  assert.deepEqual([...mesh.vertices.slice(0, 3)], [100, 0, 5]);
  assert.deepEqual([...mesh.vertices.slice(9, 12)], [100, 50, 0]);
  assert.throws(() => parse3mf(new Map([['3D/3dmodel.model', '<model><build><item objectid="9"/></build></model>']])), MeshError);
});

test('placement : rotations, pose au sol, centre de l’empreinte, poser sur une face, saisie vérifiée', () => {
  const cube: Mesh = parseStl(cubeStl(10));
  const flat = placementMatrix(cube, { x: 100, y: 50, rotation: noRotation, scale: 2 });
  assert.deepEqual(flat.footprint, { minX: 90, maxX: 110, minY: 40, maxY: 60, height: 20 });
  const tilted = placementMatrix(cube, { x: 0, y: 0, rotation: compose(axisRotation('x', 45), axisRotation('z', 30)), scale: 1 });
  // Le point le plus bas touche le plateau.
  let lowest = Infinity;
  for (let at = 0; at < cube.vertices.length; at += 3) {
    const [x, y, z] = [cube.vertices[at]!, cube.vertices[at + 1]!, cube.vertices[at + 2]!], m = tilted.matrix;
    lowest = Math.min(lowest, x * m[2]! + y * m[5]! + z * m[8]! + m[11]!);
  }
  near(lowest, 0, 'z min');
  near((tilted.footprint.minX + tilted.footprint.maxX) / 2, 0, 'centre X');
  // Face orientée +X : après « poser sur cette face », sa normale pointe vers le bas.
  const down = faceDown([1, 0, 0]);
  const n = [1 * down[0]!, 1 * down[1]!, 1 * down[2]!];
  near(n[0]!, 0); near(n[1]!, 0); near(n[2]!, -1);
  assert.ok(validRotation(down) && validRotation(faceDown([0, 0, 1])) && validRotation(faceDown([0.3, -0.2, 0.9])));
  assert.deepEqual(faceDown([0, 0, -1]), noRotation);
  assert.ok(!validRotation([1, 0, 0, 0, 1, 0, 0, 0, -1]), 'miroir refusé');
  assert.ok(onBed(flat.footprint, { minX: 0, minY: 0, maxX: 220, maxY: 220, height: 250 }));
  assert.ok(!onBed(placementMatrix(cube, { x: 216, y: 50, rotation: noRotation, scale: 1 }).footprint, { minX: 0, minY: 0, maxX: 220, maxY: 220, height: 250 }));
  const id = '0123abcd-0000-0000-0000-000000000000';
  assert.deepEqual(placementItems([{ file: id, x: 1, y: 2, rotation: noRotation, scale: 1 }]), [{ file: id, x: 1, y: 2, rotation: noRotation, scale: 1 }]);
  for (const bad of [[], {}, [{ file: id, x: 1, y: 2, rotation: noRotation, scale: 0 }], [{ file: 'x', x: 1, y: 2, rotation: noRotation, scale: 1 }],
    [{ file: id, x: 1, y: 2, rotation: noRotation, scale: 1, extra: 1 }], [{ file: id, x: 9999, y: 2, rotation: noRotation, scale: 1 }], Array(51).fill({ file: id, x: 1, y: 2, rotation: noRotation, scale: 1 })])
    assert.equal(placementItems(bad), null, JSON.stringify(bad).slice(0, 80));
});

test('placement : 3MF écrit relu à l’identique (un objet par modèle, une pièce par copie)', async ctx => {
  const root = mkdtempSync(join(tmpdir(), 'fabcore-placement-'));
  ctx.after(() => rmSync(root, { recursive: true, force: true }));
  const { writeFileSync } = await import('node:fs');
  writeFileSync(join(root, 'cube.stl'), cubeStl(10));
  const id = '0123abcd-0000-0000-0000-000000000001';
  const target = join(root, 'job-place.3mf');
  await writePlacement(target, [{ file: id, x: 30, y: 30, rotation: noRotation, scale: 1 }, { file: id, x: 100, y: 30, rotation: axisRotation('z', 90), scale: 0.5 }], new Map([[id, { path: join(root, 'cube.stl'), format: 'stl' }]]));
  const mesh = await readMesh(target, '3mf');
  assert.equal(mesh.triangles.length / 3, 24);
  const xs = [...mesh.vertices].filter((_, i) => i % 3 === 0);
  assert.deepEqual([Math.min(...xs), Math.max(...xs)], [25, 102.5]);
});
