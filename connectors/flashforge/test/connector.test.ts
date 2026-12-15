import test from 'node:test';
import assert from 'node:assert/strict';
import { createFlashforgeServices } from '../src/index.ts';

const createFlashforge = (fetcher: typeof fetch) => createFlashforgeServices({
  validOrigin: origin => origin, readResponse: response => response.json(), fetcher
});
const machine = { origin: 'http://10.1.1.5:8898', serial: 'SN12345', accessCode: 'test1234' };
const signal = new AbortController().signal;

test('Flashforge · lecture, transitions et caméra limitée à la machine', async () => {
  const detail = { status: 'printing', printProgress: 0.45, printFileName: 'part.gcode', rightTemp: 209, platTemp: 58,
    cameraStreamUrl: 'http://10.1.1.5:8080/?action=stream', checkCode: machine.accessCode };
  const api = createFlashforge(async () => Response.json({ code: 0, detail }));
  assert.deepEqual(await api.read(machine), { status: 'printing', transitioning: false, issue: null, progress: 45,
    nozzle: 209, bed: 58, file: 'part.gcode' });
  assert.equal((await api.webcam(machine, signal))?.href, detail.cameraStreamUrl);
  detail.cameraStreamUrl = 'http://10.1.1.6:8080/';
  assert.equal(await api.webcam(machine, signal), null);
  for (const [native, expected] of Object.entries({ pausing: 'connecting', pause: 'paused', cancel: 'ready',
    completed: 'done', busy: 'connecting', error: 'error', unknown: 'connecting' })) {
    detail.status = native;
    assert.equal((await api.read(machine)).status, expected);
  }
  assert.equal((await api.read(machine)).issue, 'flashforge-response');
});

test('Flashforge · commandes LAN sans redirection ni rejeu', async () => {
  const calls: unknown[] = [];
  const api = createFlashforge(async (url, init = {}) => {
    calls.push([url, init.method, init.redirect, JSON.parse(String(init.body))]);
    return calls.length === 4 ? new Response(null, { status: 503 }) : Response.json({ code: 0 });
  });
  assert.equal(await api.command(machine, 'start'), false);
  for (const [action, native] of Object.entries({ pause: 'pause', resume: 'continue', stop: 'cancel' })) {
    assert.equal(await api.command(machine, action), true);
    assert.deepEqual(calls.at(-1), [machine.origin + '/control', 'POST', 'error', {
      serialNumber: machine.serial, checkCode: machine.accessCode, payload: { cmd: 'jobCtl_cmd', args: { jobID: '', action: native } }
    }]);
  }
  await assert.rejects(api.command(machine, 'pause'));
  assert.equal(calls.length, 4);
});
