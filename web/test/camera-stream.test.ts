// MVP-07.2 : découpage MJPEG, délais de reconnexion et refus définitifs du lecteur de flux caméra.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createMjpegParser, finalRefusal, reconnectDelay } from '../src/camera-stream.ts';

const bytes = (...parts: (string | number[])[]) => new Uint8Array(parts.flatMap(part => typeof part === 'string' ? [...new TextEncoder().encode(part)] : part));
const jpeg = (n: number) => [0xff, 0xd8, n, 0xff, 0xd9];

test('MJPEG : Content-Length, frontière seule, morceaux coupés n’importe où', () => {
  const frames: number[] = [];
  const parser = createMjpegParser('multipart/x-mixed-replace; boundary="frame"', frame => frames.push(frame[2]!));
  const stream = bytes('--frame\r\nContent-Type: image/jpeg\r\nContent-Length: 5\r\n\r\n', jpeg(1), '\r\n--frame\r\nContent-Type: image/jpeg\r\n\r\n', jpeg(2), '\r\n--frame\r\nContent-Length: 5\r\n\r\n', jpeg(3));
  for (let index = 0; index < stream.length; index += 3) parser.push(stream.subarray(index, index + 3));
  assert.deepEqual(frames, [1, 2, 3], 'image sans longueur rendue à la frontière suivante');
});

test('MJPEG : frontière préfixée « -- » et flux sans frontière (marqueurs JPEG)', () => {
  const frames: number[] = [];
  createMjpegParser('multipart/x-mixed-replace;boundary=--cam', frame => frames.push(frame[2]!)).push(bytes('--cam\r\nContent-Length: 5\r\n\r\n', jpeg(7)));
  const raw = createMjpegParser('image/jpeg', frame => frames.push(frame[2]!));
  raw.push(bytes('bruit', jpeg(8).slice(0, 3))); raw.push(bytes(jpeg(8).slice(3), jpeg(9)));
  assert.deepEqual(frames, [7, 8, 9]);
});

test('MJPEG : tampon borné sans image complète', () => {
  const parser = createMjpegParser('', () => {});
  assert.throws(() => parser.push(new Uint8Array(9 * 1024 * 1024).fill(1).map((_, index) => index === 0 ? 0xff : index === 1 ? 0xd8 : 1)), /camera-frame-too-large/);
});

test('reconnexion : délai croissant plafonné, refus définitifs sans nouvel essai', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 10].map(reconnectDelay), [2000, 4000, 8000, 16000, 30000, 30000]);
  assert.deepEqual([401, 403, 404, 429, 502, 503].map(finalRefusal), ['signed-out', 'forbidden', 'unsupported', null, null, null]);
});
