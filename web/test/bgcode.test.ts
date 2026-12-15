// MVP-09.3 : G-code binaire Prusa (.bgcode) lu par le visualiseur. Les fichiers d'essai sont construits ici, d'après
// la spécification publique du format, pour couvrir chaque compression et chaque codage.
import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';
import { BgcodeError, createBgcodeReader, heatshrink, meatpack } from '../src/viewer/bgcode.ts';
import { loadGcode, ViewerLoadError } from '../src/viewer/load.ts';
import { parseRoute } from '../src/route.ts';

const u16 = (value: number) => { const b = Buffer.alloc(2); b.writeUInt16LE(value); return b; };
const u32 = (value: number) => { const b = Buffer.alloc(4); b.writeUInt32LE(value >>> 0); return b; };
function crc32(bytes: Buffer) {
  let crc = 0xffffffff;
  for (const byte of bytes) { crc ^= byte; for (let k = 0; k < 8; k++) crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1; }
  return (crc ^ 0xffffffff) >>> 0;
}
function block(type: number, compression: number, raw: Buffer, stored: Buffer, params: Buffer, checksum: boolean) {
  const head = Buffer.concat([u16(type), u16(compression), u32(raw.length), ...(compression ? [u32(stored.length)] : [])]);
  const body = Buffer.concat([head, params, stored]);
  return checksum ? Buffer.concat([body, u32(crc32(body))]) : body;
}
const file = (checksum: boolean, ...blocks: Buffer[]) => Buffer.concat([Buffer.from('GCDE'), u32(1), u16(checksum ? 1 : 0), ...blocks]);
/** Heatshrink réduit aux littéraux et à une référence arrière : suffisant pour vérifier la lecture des bits. */
function shrink(bytes: Buffer, window: number, reference?: { at: number; offset: number; count: number }) {
  const bits: number[] = [];
  const push = (value: number, count: number) => { for (let i = count - 1; i >= 0; i--) bits.push((value >> i) & 1); };
  for (let i = 0; i < bytes.length;) {
    if (reference && i === reference.at) { push(0, 1); push(reference.offset - 1, window); push(reference.count - 1, 4); i += reference.count; continue; }
    push(1, 1); push(bytes[i]!, 8); i++;
  }
  const out = Buffer.alloc(Math.ceil(bits.length / 8));
  bits.forEach((bit, index) => { if (bit) out[index >> 3]! |= 0x80 >> (index & 7); });
  return out;
}
async function read(bytes: Buffer, step = 5) {
  const reader = createBgcodeReader();
  let text = '';
  for (let i = 0; i < bytes.length; i += step) text += await reader.write(new Uint8Array(bytes.subarray(i, i + step)));
  reader.end();
  return text;
}

const gcode = 'G1 X10 Y10 E1\nG1 X20 Y10 E2\n';
const meta = block(3, 0, Buffer.from('printer_model=MK4\n'), Buffer.from('printer_model=MK4\n'), u16(0), true);
const thumb = block(5, 0, Buffer.from([1, 2, 3]), Buffer.from([1, 2, 3]), Buffer.concat([u16(0), u16(1), u16(1)]), true);

test('bgcode : blocs sans compression, Deflate et Heatshrink 11/12, métadonnées et miniatures ignorées', async () => {
  const raw = Buffer.from(gcode);
  assert.equal(await read(file(true, meta, thumb, block(1, 0, raw, raw, u16(0), true))), gcode);
  assert.equal(await read(file(false, block(1, 1, raw, deflateSync(raw), u16(0), false))), gcode);
  assert.equal(await read(file(true, block(1, 2, raw, shrink(raw, 11), u16(0), true)), 3), gcode);
  // « G1 X20 » répété : référence arrière de 6 octets à 14 octets de distance.
  const repeated = Buffer.from('G1 X20\nG1 Y20\nG1 X20\n');
  assert.equal(await read(file(true, block(1, 3, repeated, shrink(repeated, 12, { at: 14, offset: 14, count: 6 }), u16(0), true))), repeated.toString());
});

test('heatshrink : référence avant le début ou fichier trop court refusés', () => {
  assert.throws(() => heatshrink(shrink(Buffer.from('AB'), 11, { at: 1, offset: 4, count: 1 }), 11, 4, 2), BgcodeError);
  assert.throws(() => heatshrink(shrink(Buffer.from('AB'), 11), 11, 4, 3), BgcodeError);
});

test('MeatPack : paires de caractères, caractères entiers, mode sans espaces et espaces remis', () => {
  // Activer le codage (FF FF FB) puis « G1 X1\n » : G/1, espace/X, 1/\n.
  assert.equal(meatpack(new Uint8Array([0xff, 0xff, 0xfb, 0x1d, 0xeb, 0xc1])), 'G1 X1\n');
  // Caractère hors table (« M ») : quartet 0b1111 suivi de l'octet entier, puis le second caractère gardé.
  assert.equal(meatpack(new Uint8Array([0xff, 0xff, 0xfb, 0x1f, 0x4d, 0x0c])), 'M1\n');
  // Mode sans espaces (FF FF F7) : 0b1011 vaut « E » et l'espace est remis avant chaque paramètre.
  assert.equal(meatpack(new Uint8Array([0xff, 0xff, 0xfb, 0xff, 0xff, 0xf7, 0x1d, 0x1e, 0x1b, 0xcf, 0x59])), 'G1 X1 E1 Y\n');
  // Codage coupé (FF FF FA) : octets recopiés tels quels, commentaires compris.
  assert.equal(meatpack(new Uint8Array([0xff, 0xff, 0xfa, ...Buffer.from('; note\n')])), '; note\n');
});

test('bgcode : en-tête, version, codage, somme de contrôle et fin tronquée vérifiés', async () => {
  const raw = Buffer.from(gcode);
  const good = file(true, block(1, 0, raw, raw, u16(0), true));
  const codeOf = async (bytes: Buffer) => { try { await read(bytes); return 'ok'; } catch (error) { return error instanceof BgcodeError ? error.code : 'other'; } };
  assert.equal(await codeOf(Buffer.concat([Buffer.from('GCDX'), good.subarray(4)])), 'bgcode-invalid');
  assert.equal(await codeOf(Buffer.concat([good.subarray(0, 4), u32(2), good.subarray(8)])), 'bgcode-unsupported');
  assert.equal(await codeOf(file(false, block(1, 4, raw, raw, u16(0), false))), 'bgcode-unsupported');
  assert.equal(await codeOf(file(false, block(1, 0, raw, raw, u16(3), false))), 'bgcode-unsupported');
  const damaged = Buffer.from(good); damaged[damaged.length - 6]! ^= 1;
  assert.equal(await codeOf(damaged), 'bgcode-invalid');
  assert.equal(await codeOf(good.subarray(0, good.length - 1)), 'bgcode-invalid');
  assert.equal(await codeOf(file(false, block(1, 1, raw, Buffer.from('pas du deflate'), u16(0), false))), 'bgcode-invalid');
});

test('visualiseur : binaire demandé en original, fichier de bibliothèque, erreurs de format remontées', async () => {
  const raw = Buffer.from(gcode);
  const bytes = file(true, meta, block(1, 1, raw, deflateSync(raw), u16(0), true));
  const urls: string[] = [];
  const fetcher = (async (url: string) => { urls.push(url); return new Response(bytes); }) as unknown as typeof fetch;
  const signal = new AbortController().signal;
  const id = '11111111-1111-4111-8111-111111111111';
  const machine = await loadGcode({ kind: 'machine', machineId: id, path: 'usb/cube.bgcode' }, { laser: false, signal, fetcher });
  assert.equal(machine.layers.length, 1);
  assert.equal(machine.types.length, 2);
  await loadGcode({ kind: 'library', id, name: 'cube.BGC' }, { laser: false, signal, fetcher });
  assert.deepEqual(urls, ['/api/machines/' + id + '/file?path=usb%2Fcube.bgcode&download=1', '/api/library/' + id]);
  const local = await loadGcode({ kind: 'local', file: Object.assign(new Blob([bytes]), { name: 'cube.bgcode' }) }, { laser: false, signal });
  assert.equal(local.types.length, 2);
  await assert.rejects(loadGcode({ kind: 'local', file: Object.assign(new Blob([Buffer.from('G1 X1')]), { name: 'faux.bgcode' }) }, { laser: false, signal }),
    (error: unknown) => error instanceof ViewerLoadError && error.code === 'bgcode-invalid');
  // Le texte garde sa requête d'origine.
  await loadGcode({ kind: 'library', id, name: 'cube.gcode' }, { laser: false, signal, fetcher: (async () => new Response(gcode)) as unknown as typeof fetch });
});

test('routes : fichier de bibliothèque dans le visualiseur, identifiant strict', () => {
  const id = '11111111-1111-4111-8111-111111111111';
  assert.deepEqual(parseRoute('#library/' + id + '/view'), { kind: 'library-viewer', id });
  for (const hash of ['#library/abc/view', '#library/' + id, '#library/' + id + '/view/x']) assert.equal(parseRoute(hash), null, hash);
});
