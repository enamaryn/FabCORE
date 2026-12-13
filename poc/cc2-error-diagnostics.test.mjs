import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable, Writable } from 'node:stream';
import { setImmediate } from 'node:timers/promises';
import { test } from 'node:test';
import { CC2DownloadFetchError } from '../connectors/elegoo/src/files.ts';
import { currentRequestId, withRequestId } from '../src/http/correlation.ts';
import { cameraInterruptedDetails, streamCamera } from './camera.mjs';
import { createDiagnostics } from './diagnostics.mjs';
import { createElegooFiles } from './elegoo-files.mjs';
import { createMachineLogs, instrumentConnector, safeErrorCode, safeMachineDetails } from './machine-logs.mjs';

const token = 'fake/CC2+token=demo';
const machine = {
  id: '00000000-0000-4000-8000-000000000001', kind: 'elegoo',
  origin: 'mqtt://192.168.1.60:1883', accessCode: token,
};
const secretUrl = 'http://192.168.1.60/download?X-Token=' + encodeURIComponent(token);
const networkError = code => Object.assign(new Error(token + ' ' + secretUrl), { code });

for (const header of [
  'multipart/x-mixed-replace; boundary=frame; charset=UTF-8',
  'Multipart/X-Mixed-Replace; charset=utf-8; boundary="frame"',
]) {
  test(`caméra MJPEG : paramètres supplémentaires acceptés (${header})`, async () => {
    const image = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
    const chunks = [];
    const output = new Writable({ write(chunk, _encoding, done) { chunks.push(chunk); done(); } });
    output.writeHead = (status, headers) => {
      assert.equal(status, 200);
      assert.equal(headers['Content-Type'], 'multipart/x-mixed-replace; boundary=frame');
    };
    const upstream = Readable.from([image]);
    upstream.statusCode = 200;
    upstream.headers = { 'content-type': header };
    let frames = 0;
    assert.equal(await streamCamera(new URL('http://192.168.1.60:8080/video'), output,
      new AbortController().signal, async () => upstream, () => { frames++; }), true);
    assert.equal(frames, 1);
    assert.deepEqual(Buffer.concat(chunks), image);
  });
}

for (const [status, type, outcome] of [
  [401, 'application/json', 'camera-http-status'],
  [302, 'text/html', 'camera-http-status'],
  [503, 'text/html', 'camera-http-status'],
  [200, 'text/html; token=' + token, 'camera-content-type'],
  [200, 'multipart/x-mixed-replace', 'camera-content-type'],
  [200, 'multipart/x-mixed-replace; boundary="bad boundary"', 'camera-content-type'],
  [200, 'multipart/x-mixed-replace; boundary=' + 'x'.repeat(71), 'camera-content-type'],
]) {
  test(`caméra : refus HTTP/type détaillé sans relayer de contenu (${status}, ${outcome})`, async ctx => {
    const { diagnostics, read } = await setup(ctx);
    const upstream = Readable.from([secretUrl]);
    upstream.statusCode = status;
    upstream.headers = { 'content-type': type, location: secretUrl };
    const output = new Writable({ write: assert.fail });
    output.writeHead = assert.fail;
    await assert.rejects(streamCamera(new URL('http://192.168.1.60:8080/video'), output,
      new AbortController().signal, async () => upstream), error => {
      diagnostics.record('camera', 'interrupted', machine.id, cameraInterruptedDetails(error, true));
      return true;
    });
    assert.equal(upstream.destroyed, true);
    assert.deepEqual(read()[0].details, { phase: 'http-response', status, outcome, beforeFirstFrame: true });
  });
}

async function setup(ctx) {
  const directory = await mkdtemp(join(tmpdir(), 'fabcore-cc2-diagnostics-'));
  ctx.after(() => rm(directory, { recursive: true, force: true }));
  const journal = createMachineLogs({ directory, machines: () => [machine], context: currentRequestId });
  const diagnostics = createDiagnostics({ journal, context: currentRequestId });
  return { diagnostics, read() {
    const raw = journal.read(machine.id);
    for (const secret of [token, encodeURIComponent(token), 'X-Token', secretUrl]) {
      assert.equal(raw.includes(secret), false);
    }
    return raw.trim().split('\n').map(line => JSON.parse(line));
  } };
}

for (const [phase, frames, code] of [
  ['opening', 0, 'ECONNREFUSED'],
  ['reading', 0, 'ECONNRESET'],
  ['reading', 1, 'ECONNRESET'],
]) {
  test(`CC2 caméra : ${phase}, ${frames} image(s), journal corrélé`, async ctx => {
    const { diagnostics, read } = await setup(ctx);
    const requestId = `cc2-camera-${phase}-${frames}`;
    const output = new Writable({ write(_chunk, _encoding, done) { done(); } });
    output.writeHead = () => {};
    const controller = new AbortController();
    const open = async () => {
      await setImmediate();
      if (phase === 'opening') throw networkError(code);
      const upstream = Readable.from((async function* () {
        if (frames) yield Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
        await setImmediate();
        throw networkError(code);
      })());
      upstream.statusCode = 200;
      upstream.headers = { 'content-type': 'multipart/x-mixed-replace; boundary=frame' };
      return upstream;
    };
    let beforeFirstFrame = true;
    await withRequestId(requestId, new EventEmitter(), async () => {
      diagnostics.record('camera', 'opening', machine.id);
      await assert.rejects(streamCamera(new URL('http://192.168.1.60:8080/video'), output, controller.signal,
        open, () => { beforeFirstFrame = false; }), error => {
        diagnostics.record('camera', 'interrupted', machine.id, cameraInterruptedDetails(error, beforeFirstFrame));
        return true;
      });
    });
    const [opening, interrupted] = read();
    assert.equal(opening.event, 'opening');
    assert.equal(opening.requestId, requestId);
    assert.equal(interrupted.event, 'interrupted');
    assert.equal(interrupted.requestId, requestId);
    assert.deepEqual(interrupted.details, { phase, causeCode: code, beforeFirstFrame: frames === 0 });
  });
}

test('CC2 téléchargement : rejet imbriqué et statut HTTP journalisés avec leurs identifiants', async ctx => {
  const { diagnostics, read } = await setup(ctx);
  const original = new TypeError(secretUrl, { cause: new Error(token, { cause: networkError('UND_ERR_SOCKET') }) });
  let fail = true;
  const response = new Response(secretUrl, { status: 503, headers: { 'X-Token': token } });
  const files = createElegooFiles(assert.fail, {
    queryFiles: assert.fail,
    async fetcher(url) {
      assert.equal(url.protocol, 'http:');
      assert.equal(url.pathname, '/download');
      assert.equal(url.searchParams.get('X-Token'), token);
      await setImmediate();
      if (fail) throw original;
      return response;
    },
  });
  instrumentConnector({ files }, diagnostics);
  await withRequestId('cc2-download-fetch', new EventEmitter(), () =>
    assert.rejects(files.download(machine, 'demo.gcode'), error =>
      error instanceof CC2DownloadFetchError && error.cause === original));
  fail = false;
  assert.equal(await withRequestId('cc2-download-http', new EventEmitter(), () =>
    files.download(machine, 'demo.gcode')), response);
  await response.body.cancel();

  const [fetchStart, fetchError, httpStart, httpError] = read();
  for (const [start, failure, requestId] of [
    [fetchStart, fetchError, 'cc2-download-fetch'],
    [httpStart, httpError, 'cc2-download-http'],
  ]) {
    assert.equal(start.event, 'operation-start');
    assert.equal(start.details.transport, 'http');
    assert.equal(start.details.port, '80');
    assert.equal(failure.event, 'operation-error');
    assert.equal(start.requestId, requestId);
    assert.equal(failure.requestId, requestId);
    assert.equal(failure.details.operation, 'files.download');
    assert.equal(failure.details.code, 'operation-failed');
  }
  assert.equal(fetchError.details.phase, 'fetch');
  assert.equal(fetchError.details.causeCode, 'UND_ERR_SOCKET');
  assert.equal(httpError.details.phase, 'http-response');
  assert.equal(httpError.details.status, 503);
});

test('CC2 diagnostics : causes inconnues ou cycliques et détails hors liste', () => {
  const error = networkError(secretUrl);
  error.cause = error;
  assert.equal(safeErrorCode(error), 'unknown-error');
  let deep = networkError('ECONNREFUSED');
  for (let depth = 0; depth < 8; depth++) deep = new Error(token, { cause: deep });
  assert.equal(safeErrorCode(deep), 'unknown-error');
  assert.deepEqual(safeMachineDetails({
    phase: secretUrl, causeCode: token, beforeFirstFrame: { data: token },
  }), {});
});
