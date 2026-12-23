// MVP-13b.2 · lecture d'un modèle 3D source (STL ou 3MF) avant tranchage local. Rien n'est extrait sur le disque ni
// exécuté : le STL est compté, l'archive 3MF est lue entrée par entrée en mémoire bornée. Un 3MF ne contenant que du
// G-code déjà tranché est signalé, car le slicer a besoin du maillage source pour préparer une autre machine.
import { createReadStream } from 'node:fs';
import { open, stat } from 'node:fs/promises';
import { createInflateRaw } from 'node:zlib';
import { ServiceError } from './errors.ts';

export interface ModelSummary {
  format: 'stl' | '3mf';
  /** Triangles du maillage (0 si l'archive n'en contient pas). */
  triangles: number;
  /** Objets maillés trouvés (un STL compte pour un). */
  objects: number;
  /** Plaques déjà tranchées (`Metadata/plate_N.gcode`) dans un 3MF. */
  slicedPlates: number;
  /** Le maillage est exploitable par le slicer local. */
  sliceable: boolean;
  /** L'archive déclare un script de post-traitement : il ne sera jamais exécuté. */
  embeddedScripts: boolean;
}

export const modelExtension = /\.(stl|3mf)$/i;
const limits = { entries: 4096, central: 4 * 1024 * 1024, settings: 8 * 1024 * 1024, uncompressed: 2 * 1024 * 1024 * 1024 };

/** Compte les occurrences d'un motif dans un flux, motif à cheval entre deux morceaux compris. */
async function countIn(stream: AsyncIterable<Buffer>, patterns: string[], budget: number): Promise<number[]> {
  const needles = patterns.map(pattern => Buffer.from(pattern));
  const keep = Math.max(...needles.map(needle => needle.length)) - 1;
  const counts = needles.map(() => 0);
  let carry = Buffer.alloc(0), total = 0;
  for await (const chunk of stream) {
    total += chunk.length;
    if (total > budget) throw new ServiceError(413, 'model-too-large');
    const buffer = Buffer.concat([carry, chunk]);
    needles.forEach((needle, index) => {
      // Un motif qui finit dans la reprise a déjà été compté au morceau précédent.
      for (let at = buffer.indexOf(needle); at !== -1; at = buffer.indexOf(needle, at + 1)) if (at + needle.length > carry.length) counts[index]!++;
    });
    carry = buffer.subarray(Math.max(0, buffer.length - keep));
  }
  return counts;
}

async function inspectStl(path: string, size: number): Promise<ModelSummary> {
  if (size < 84) throw new ServiceError(400, 'model-unreadable');
  const handle = await open(path, 'r');
  const head = Buffer.alloc(84);
  try { await handle.read(head, 0, 84, 0); } finally { await handle.close(); }
  const declared = head.readUInt32LE(80);
  // STL binaire : 80 octets d'en-tête, le nombre de triangles, puis 50 octets par triangle. Certains en-têtes binaires
  // commencent par « solid » : la taille exacte prime.
  if (declared > 0 && size === 84 + 50 * declared) return { format: 'stl', triangles: declared, objects: 1, slicedPlates: 0, sliceable: true, embeddedScripts: false };
  if (!/^\s*solid/i.test(head.toString('latin1'))) throw new ServiceError(400, 'model-unreadable');
  const [facets, vertices] = await countIn(createReadStream(path), ['endfacet', 'vertex'], limits.uncompressed);
  if (!facets || vertices! < facets! * 3) throw new ServiceError(400, 'model-unreadable');
  return { format: 'stl', triangles: facets!, objects: 1, slicedPlates: 0, sliceable: true, embeddedScripts: false };
}

export interface Entry { name: string; method: number; packed: number; size: number; offset: number }

export async function zipEntries(path: string, size: number): Promise<Entry[]> {
  const handle = await open(path, 'r');
  try {
    const tail = Buffer.alloc(Math.min(size, 65_557));
    await handle.read(tail, 0, tail.length, size - tail.length);
    const end = tail.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
    if (end < 0 || end + 22 > tail.length) throw new ServiceError(400, 'model-unreadable');
    const count = tail.readUInt16LE(end + 10), centralSize = tail.readUInt32LE(end + 12), centralOffset = tail.readUInt32LE(end + 16);
    // ZIP64 (0xFFFF/0xFFFFFFFF) non pris en charge : bien au-delà des tailles acceptées par la bibliothèque.
    if (count === 0xffff || centralOffset === 0xffffffff || count > limits.entries || centralSize > limits.central || centralOffset + centralSize > size) throw new ServiceError(400, 'model-unreadable');
    const central = Buffer.alloc(centralSize);
    await handle.read(central, 0, centralSize, centralOffset);
    const entries: Entry[] = [];
    for (let at = 0, index = 0; index < count; index++) {
      if (at + 46 > central.length || central.readUInt32LE(at) !== 0x02014b50) throw new ServiceError(400, 'model-unreadable');
      const nameLength = central.readUInt16LE(at + 28);
      entries.push({ name: central.subarray(at + 46, at + 46 + nameLength).toString('utf8'), method: central.readUInt16LE(at + 10),
        packed: central.readUInt32LE(at + 20), size: central.readUInt32LE(at + 24), offset: central.readUInt32LE(at + 42) });
      at += 46 + nameLength + central.readUInt16LE(at + 30) + central.readUInt16LE(at + 32);
    }
    // Position réelle des données : après l'en-tête local, dont les longueurs peuvent différer du répertoire central.
    for (const entry of entries) {
      const local = Buffer.alloc(30);
      await handle.read(local, 0, 30, entry.offset);
      if (local.readUInt32LE(0) !== 0x04034b50) throw new ServiceError(400, 'model-unreadable');
      entry.offset += 30 + local.readUInt16LE(26) + local.readUInt16LE(28);
      if (entry.offset + entry.packed > centralOffset || (entry.method !== 0 && entry.method !== 8)) throw new ServiceError(400, 'model-unreadable');
    }
    return entries;
  } finally { await handle.close(); }
}

export function entryStream(path: string, entry: Entry): AsyncIterable<Buffer> {
  if (entry.packed === 0) return (async function* () { /* entrée vide */ })();
  const raw = createReadStream(path, { start: entry.offset, end: entry.offset + entry.packed - 1 });
  if (entry.method === 0) return raw;
  const inflate = createInflateRaw();
  raw.on('error', failure => inflate.destroy(failure));
  return raw.pipe(inflate);
}

async function entryText(path: string, entry: Entry): Promise<string> {
  if (entry.size > limits.settings) return '';
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of entryStream(path, entry)) {
    total += chunk.length;
    if (total > limits.settings) throw new ServiceError(413, 'model-too-large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/** Script de post-traitement déclaré : réglages Orca/Bambu (JSON) ou PrusaSlicer (`clé = valeur`). */
export function declaresScripts(text: string): boolean {
  try {
    const value = (JSON.parse(text) as { post_process?: unknown }).post_process;
    if (Array.isArray(value)) return value.some(item => typeof item === 'string' && item.trim() !== '');
    if (typeof value === 'string') return value.trim() !== '';
    return false;
  } catch {
    return /^[ \t]*;?[ \t]*post_process[ \t]*=[ \t]*\S/m.test(text);
  }
}

async function inspect3mf(path: string, size: number): Promise<ModelSummary> {
  const entries = await zipEntries(path, size);
  let triangles = 0, objects = 0, budget = limits.uncompressed, embeddedScripts = false;
  const slicedPlates = entries.filter(entry => /^Metadata\/plate_\d+\.gcode$/.test(entry.name)).length;
  for (const entry of entries) {
    if (/^3D\/.+\.model$/i.test(entry.name)) {
      const [found, meshes] = await countIn(entryStream(path, entry), ['<triangle ', '<mesh'], budget);
      triangles += found!; objects += found ? meshes! : 0; budget -= entry.size;
    } else if (/^Metadata\/.+\.config$/i.test(entry.name)) {
      if (declaresScripts(await entryText(path, entry))) embeddedScripts = true;
    }
  }
  return { format: '3mf', triangles, objects, slicedPlates, sliceable: triangles > 0, embeddedScripts };
}

/**
 * Lit un modèle source. Refuse un STL illisible ; un 3MF sans maillage reste un fichier valable (projet déjà tranché),
 * signalé par `sliceable: false`. Lève `model-unreadable` (400) ou `model-too-large` (413, archive trop décompressée).
 */
export async function inspectModel(path: string, name: string): Promise<ModelSummary> {
  const { size } = await stat(path);
  try {
    return /\.stl$/i.test(name) ? await inspectStl(path, size) : await inspect3mf(path, size);
  } catch (failure) {
    if (failure instanceof ServiceError) throw failure;
    throw new ServiceError(400, 'model-unreadable');
  }
}

/** Message à montrer quand le modèle ne peut pas être tranché, ou `null`. */
export const modelProblem = (model: ModelSummary): 'model-gcode-only' | 'model-empty' | null =>
  model.sliceable ? null : model.slicedPlates > 0 ? 'model-gcode-only' : 'model-empty';
