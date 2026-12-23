// Lecture des archives ZIP dans le navigateur (modèles 3MF de la vue du plateau, MVP-13b.7) : répertoire central,
// entrées stockées ou compressées (deflate), décompression native `DecompressionStream`. Tailles bornées.

export class ZipError extends Error {}

const textOf = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

async function inflate(data: Uint8Array, limit: number): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  const reader = stream.getReader(), parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) { await reader.cancel(); throw new ZipError('zip-too-large'); }
    parts.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const part of parts) { out.set(part, at); at += part.length; }
  return out;
}

/** Textes des entrées retenues par `wanted`, par nom (sans « / » initial). */
export async function readZipTexts(buffer: ArrayBuffer, wanted: (name: string) => boolean, limit = 512 * 1024 * 1024): Promise<Map<string, string>> {
  const bytes = new Uint8Array(buffer), view = new DataView(buffer);
  let end = -1;
  for (let at = bytes.length - 22; at >= Math.max(0, bytes.length - 65_557); at--) if (view.getUint32(at, true) === 0x06054b50) { end = at; break; }
  if (end < 0) throw new ZipError('zip-unreadable');
  const count = view.getUint16(end + 10, true);
  let entry = view.getUint32(end + 16, true), total = 0;
  const files = new Map<string, string>();
  for (let index = 0; index < count; index++) {
    if (entry + 46 > bytes.length || view.getUint32(entry, true) !== 0x02014b50) throw new ZipError('zip-unreadable');
    const method = view.getUint16(entry + 10, true), compressed = view.getUint32(entry + 20, true), size = view.getUint32(entry + 24, true);
    const nameLength = view.getUint16(entry + 28, true), extra = view.getUint16(entry + 30, true), comment = view.getUint16(entry + 32, true);
    const local = view.getUint32(entry + 42, true);
    const name = textOf(bytes.subarray(entry + 46, entry + 46 + nameLength)).replace(/^\/+/, '');
    entry += 46 + nameLength + extra + comment;
    if (!wanted(name)) continue;
    if (local + 30 > bytes.length || view.getUint32(local, true) !== 0x04034b50) throw new ZipError('zip-unreadable');
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    const data = bytes.subarray(start, start + compressed);
    total += size;
    if (total > limit) throw new ZipError('zip-too-large');
    if (method === 0) files.set(name, textOf(data));
    else if (method === 8) files.set(name, textOf(await inflate(data, limit)));
    else throw new ZipError('zip-unreadable');
  }
  return files;
}
