// MVP-13b.7 · 3MF de placement : les pièces choisies sur la vue 3D, avec leurs matrices, dans un projet 3MF minimal
// transmis à OrcaSlicer sans disposition automatique (`--arrange 0`). Lecture bornée des modèles de la bibliothèque,
// écriture d'une archive ZIP standard. Aucun script, aucun réglage d'imprimante n'est copié depuis les sources.
import { readFile, stat, writeFile } from 'node:fs/promises';
import { crc32, deflateRawSync } from 'node:zlib';
import { ServiceError } from '../errors.ts';
import { entryStream, zipEntries } from '../model-inspect.ts';
import { MeshError, parse3mf, parseStl, type Mesh } from '../../domain/mesh.ts';
import { placementMatrix, type PlacementItem } from '../../domain/placement.ts';

/** Texte des `.model` d'un 3MF, au plus 512 Mo décompressés. */
async function modelFiles(path: string): Promise<Map<string, string>> {
  const files = new Map<string, string>();
  let budget = 512 * 1024 * 1024;
  for (const entry of await zipEntries(path, (await stat(path)).size)) {
    if (!/^3D\/.+\.model$/i.test(entry.name)) continue;
    const chunks: Buffer[] = [];
    for await (const chunk of entryStream(path, entry)) {
      budget -= chunk.length;
      if (budget < 0) throw new ServiceError(413, 'mesh-too-large');
      chunks.push(chunk);
    }
    files.set(entry.name, Buffer.concat(chunks).toString('utf8'));
  }
  return files;
}

/** Maillage d'un modèle de la bibliothèque (STL ou 3MF). Lève `model-unreadable` ou `mesh-too-large`. */
export async function readMesh(path: string, format: 'stl' | '3mf'): Promise<Mesh> {
  try {
    return format === 'stl' ? parseStl(await readFile(path)) : parse3mf(await modelFiles(path));
  } catch (failure) {
    if (failure instanceof MeshError) throw new ServiceError(failure.message === 'mesh-too-large' ? 413 : 400, failure.message);
    throw failure;
  }
}

const number = (value: number) => String(Math.round(value * 1e5) / 1e5);

/** XML 3MF : un objet par modèle distinct, un élément de construction par pièce. */
export function placementModel(meshes: Mesh[], items: { mesh: number; matrix: number[] }[]): string {
  const parts = ['<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">\n<resources>\n'];
  meshes.forEach((mesh, index) => {
    parts.push(`<object id="${index + 1}" type="model"><mesh><vertices>\n`);
    const v = mesh.vertices;
    for (let at = 0; at < v.length; at += 3) parts.push(`<vertex x="${number(v[at]!)}" y="${number(v[at + 1]!)}" z="${number(v[at + 2]!)}"/>\n`);
    parts.push('</vertices><triangles>\n');
    const t = mesh.triangles;
    for (let at = 0; at < t.length; at += 3) parts.push(`<triangle v1="${t[at]}" v2="${t[at + 1]}" v3="${t[at + 2]}"/>\n`);
    parts.push('</triangles></mesh></object>\n');
  });
  parts.push('</resources>\n<build>\n');
  for (const item of items) parts.push(`<item objectid="${item.mesh + 1}" transform="${item.matrix.map(number).join(' ')}"/>\n`);
  parts.push('</build>\n</model>\n');
  return parts.join('');
}

/** Archive ZIP (méthode deflate) sans dossier ni lien : noms fixes. */
function zip(entries: [string, Buffer][]): Buffer {
  const locals: Buffer[] = [], centrals: Buffer[] = [];
  let offset = 0;
  for (const [name, data] of entries) {
    const packed = deflateRawSync(data), nameBytes = Buffer.from(name), crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(8, 8);
    local.writeUInt32LE(crc, 14); local.writeUInt32LE(packed.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(nameBytes.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(8, 10);
    central.writeUInt32LE(crc, 16); central.writeUInt32LE(packed.length, 20); central.writeUInt32LE(data.length, 24); central.writeUInt16LE(nameBytes.length, 28); central.writeUInt32LE(offset, 42);
    locals.push(local, nameBytes, packed); centrals.push(central, nameBytes);
    offset += 30 + nameBytes.length + packed.length;
  }
  const centralSize = centrals.reduce((total, part) => total + part.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(centralSize, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, ...centrals, end]);
}

/**
 * Écrit le 3MF de placement. `sources` donne le chemin et le format de chaque modèle de la bibliothèque cité par les
 * pièces ; chaque modèle n'est lu qu'une fois, même s'il est copié plusieurs fois.
 */
export async function writePlacement(target: string, items: PlacementItem[], sources: Map<string, { path: string; format: 'stl' | '3mf' }>): Promise<void> {
  const meshes: Mesh[] = [], indexOf = new Map<string, number>();
  let triangles = 0;
  const placed: { mesh: number; matrix: number[] }[] = [];
  for (const item of items) {
    let index = indexOf.get(item.file);
    if (index === undefined) {
      const source = sources.get(item.file);
      if (!source) throw new ServiceError(404, 'missing');
      const mesh = await readMesh(source.path, source.format);
      triangles += mesh.triangles.length / 3;
      if (triangles > 3_000_000) throw new ServiceError(413, 'mesh-too-large');
      index = meshes.push(mesh) - 1;
      indexOf.set(item.file, index);
    }
    placed.push({ mesh: index, matrix: placementMatrix(meshes[index]!, item).matrix });
  }
  await writeFile(target, zip([
    ['[Content_Types].xml', Buffer.from('<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>\n')],
    ['_rels/.rels', Buffer.from('<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>\n')],
    ['3D/3dmodel.model', Buffer.from(placementModel(meshes, placed))],
  ]), { mode: 0o600 });
}
