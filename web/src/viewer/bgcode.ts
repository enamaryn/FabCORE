// Lecture du G-code binaire Prusa (`.bgcode`, `.bgc`) pour le visualiseur, écrite d'après la spécification publique
// du format (en-tête GCDE, blocs, compression Deflate ou Heatshrink, codage MeatPack). Seuls les blocs G-code sont
// restitués en texte ; métadonnées et miniatures sont ignorées. Le fichier est lu par morceaux, sans le garder entier.

export class BgcodeError extends Error {
  readonly code: 'bgcode-invalid' | 'bgcode-unsupported';
  constructor(code: 'bgcode-invalid' | 'bgcode-unsupported') { super(code); this.code = code; }
}

const BLOCK_LIMIT = 16 * 1024 * 1024; // taille maximale acceptée pour un bloc décompressé
const GCODE_BLOCK = 1;
const THUMBNAIL_BLOCK = 5;

let crcTable: Uint32Array | null = null;
function crc32(bytes: Uint8Array, crc = 0xffffffff) {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  for (const byte of bytes) crc = crcTable[(crc ^ byte) & 0xff]! ^ (crc >>> 8);
  return crc;
}

/** Heatshrink : un bit 1 annonce un octet littéral, un bit 0 une référence (index sur `window` bits, longueur sur `lookahead` bits). */
export function heatshrink(input: Uint8Array, window: number, lookahead: number, size: number) {
  const out = new Uint8Array(size);
  let written = 0, bit = 0;
  const total = input.length * 8;
  const read = (count: number) => {
    let value = 0;
    for (let i = 0; i < count; i++, bit++) value = (value << 1) | ((input[bit >> 3]! >> (7 - (bit & 7))) & 1);
    return value;
  };
  while (written < size) {
    if (bit + 9 > total) break;
    if (read(1)) { out[written++] = read(8); continue; }
    if (bit + window + lookahead > total) break;
    const offset = read(window) + 1, count = read(lookahead) + 1;
    if (offset > written) throw new BgcodeError('bgcode-invalid');
    for (let i = 0; i < count && written < size; i++, written++) out[written] = out[written - offset]!;
  }
  if (written !== size) throw new BgcodeError('bgcode-invalid');
  return out;
}

const PACKED = '0123456789. \nGX';
const PARAMETERS = new Set('XYZEFIJRSGPWHCA');

/** MeatPack : deux caractères par octet, 0b1111 annonce un caractère entier ; les espaces retirés sont remis. */
export function meatpack(input: Uint8Array) {
  let packing = false, noSpaces = false, signal = 0, full = 0, held = '';
  let text = '', space = false;
  const emit = (char: string) => {
    const lineStart = !text.length || text.endsWith('\n');
    if (char === 'G' && lineStart) space = true;
    else if (char === '\n' || char === ' ') space = false;
    else if (space && PARAMETERS.has(char)) text += ' ';
    if (char !== '\n' || !text.endsWith('\n')) text += char;
  };
  const unpack = (nibble: number) => nibble === 0b1011 && noSpaces ? 'E' : PACKED[nibble]!;
  const receive = (byte: number) => {
    if (!packing) return emit(String.fromCharCode(byte));
    if (full > 0) {
      emit(String.fromCharCode(byte));
      if (held) { emit(held); held = ''; }
      full--;
      return;
    }
    const low = byte & 0xf, high = byte >> 4;
    if (low === 0xf) {
      full++;
      if (high === 0xf) full++;
      else held = unpack(high);
      return;
    }
    const first = unpack(low);
    emit(first);
    if (first === '\n') return;
    if (high === 0xf) full++;
    else emit(unpack(high));
  };
  for (const byte of input) {
    if (byte === 0xff) {
      if (signal) { signal = 2; continue; }
      signal = 1;
      continue;
    }
    if (signal === 2) {
      signal = 0;
      if (byte === 251) packing = true;
      else if (byte === 250 || byte === 249) packing = false;
      else if (byte === 247) noSpaces = true;
      else if (byte === 246) noSpaces = false;
      continue;
    }
    if (signal === 1) { signal = 0; receive(0xff); }
    receive(byte);
  }
  return text;
}

async function inflate(input: Uint8Array, size: number) {
  try {
    const stream = new Blob([input as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate'));
    const out = new Uint8Array(await new Response(stream).arrayBuffer());
    if (out.length !== size) throw new BgcodeError('bgcode-invalid');
    return out;
  } catch (error) { throw error instanceof BgcodeError ? error : new BgcodeError('bgcode-invalid'); }
}

/** Décodeur incrémental : `write` reçoit les octets du fichier et rend le G-code texte des blocs complets. */
export function createBgcodeReader() {
  let pending = new Uint8Array(0);
  let checksum: number | null = null;
  const decoder = new TextDecoder();

  const append = (chunk: Uint8Array) => {
    const next = new Uint8Array(pending.length + chunk.length);
    next.set(pending); next.set(chunk, pending.length);
    pending = next;
  };

  async function block(view: DataView): Promise<{ used: number; text: string } | null> {
    if (pending.length < 8) return null;
    const type = view.getUint16(0, true), compression = view.getUint16(2, true), size = view.getUint32(4, true);
    if (compression > 3) throw new BgcodeError('bgcode-unsupported');
    if (type > THUMBNAIL_BLOCK || size > BLOCK_LIMIT) throw new BgcodeError('bgcode-invalid');
    const header = compression ? 12 : 8;
    if (pending.length < header) return null;
    const stored = compression ? view.getUint32(8, true) : size;
    if (stored > BLOCK_LIMIT) throw new BgcodeError('bgcode-invalid');
    const params = type === THUMBNAIL_BLOCK ? 6 : 2;
    const used = header + params + stored + (checksum ? 4 : 0);
    if (pending.length < used) return null;
    if (checksum) {
      const expected = view.getUint32(used - 4, true);
      if (((crc32(pending.subarray(0, used - 4)) ^ 0xffffffff) >>> 0) !== expected) throw new BgcodeError('bgcode-invalid');
    }
    if (type !== GCODE_BLOCK) return { used, text: '' };
    const encoding = view.getUint16(header, true);
    if (encoding > 2) throw new BgcodeError('bgcode-unsupported');
    const data = pending.slice(header + params, header + params + stored);
    const raw = compression === 0 ? data : compression === 1 ? await inflate(data, size) : heatshrink(data, compression === 2 ? 11 : 12, 4, size);
    const text = encoding === 0 ? decoder.decode(raw) : meatpack(raw);
    return { used, text: text.endsWith('\n') ? text : text + '\n' };
  }

  return {
    async write(chunk: Uint8Array) {
      append(chunk);
      if (checksum === null) {
        if (pending.length < 10) return '';
        const view = new DataView(pending.buffer, pending.byteOffset, pending.byteLength);
        if (view.getUint32(0, true) !== 0x45444347) throw new BgcodeError('bgcode-invalid'); // « GCDE »
        if (view.getUint32(4, true) !== 1) throw new BgcodeError('bgcode-unsupported');
        const kind = view.getUint16(8, true);
        if (kind > 1) throw new BgcodeError('bgcode-unsupported');
        checksum = kind;
        pending = pending.slice(10);
      }
      let text = '';
      for (;;) {
        const result = await block(new DataView(pending.buffer, pending.byteOffset, pending.byteLength));
        if (!result) break;
        text += result.text;
        pending = pending.slice(result.used);
      }
      return text;
    },
    /** Signale la fin du fichier : un en-tête absent ou un bloc tronqué rend le fichier invalide. */
    end() { if (checksum === null || pending.length) throw new BgcodeError('bgcode-invalid'); },
  };
}

