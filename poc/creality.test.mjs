import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { Readable, Writable } from 'node:stream';
import { createCreality } from './creality.mjs';

test('Creality · caméra MJPEG sur le même hôte uniquement après rapport compatible', async t => {
  const machine = { id: 'one', origin: 'ws://192.168.1.31:9999' };
  const bytes = Buffer.from([255, 216, 1, 2, 255, 217]);
  let frames = 0, calls = 0, type = 'multipart/x-mixed-replace; boundary=printer';
  const monitor = createCreality({
    crealityConnect() {
      const socket = Object.assign(new EventEmitter(), { terminate() {} });
      queueMicrotask(() => socket.emit('message', '{"state":0,"nozzleTemp":21}'));
      return socket;
    },
    openCamera(url) {
      calls++;
      assert.equal(url.href, 'http://192.168.1.31:8080/?action=stream');
      return Object.assign(Readable.from([bytes]), { headers: { 'content-type': type }, statusCode: 200 });
    }
  });
  t.after(() => monitor.close());
  const output = Object.assign(new Writable({ write(chunk, _, done) { assert.deepEqual(chunk, bytes); done(); } }), {
    writeHead(status, headers) { assert.equal(status, 200); assert.equal(headers['Content-Type'], type); }
  });
  const signal = new AbortController().signal;
  assert.equal(await monitor.camera({ ...machine, origin: 'ws://8.8.8.8:9999' }, output, signal), 'no-stream');
  await monitor.camera(machine, output, signal, () => frames++);
  assert.equal(frames, 1);
  type = 'text/html';
  await assert.rejects(monitor.camera(machine, output, signal), /camera-response/);
  assert.equal(calls, 2);
});
