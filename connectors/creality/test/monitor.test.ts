import { EventEmitter } from 'node:events';
import assert from 'node:assert/strict';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { createCrealityMonitor } from '../src/index.ts';

const machine = { id: 'k1', origin: 'ws://192.168.1.40:9999' };
class Socket extends EventEmitter {
  readyState = 1;
  sent: string[] = [];
  send(text: string) { this.sent.push(text); }
  terminate() { this.readyState = 3; this.emit('close'); }
  report(data: unknown) { this.emit('message', Buffer.from(JSON.stringify(data)), false); }
}
function setup(timeout = 500, stale = 20000) {
  const sockets: Socket[] = [];
  const monitor = createCrealityMonitor({ timeout, stale, privateIPv4: host => host.startsWith('192.168.'),
    connect(url) {
      assert.equal(url, machine.origin + '/');
      const socket = new Socket();
      sockets.push(socket);
      return socket as never;
    } });
  return { monitor, sockets };
}

test('Creality · fusion des trames, mesures absentes, erreurs, déconnexion et nouvelle session', async t => {
  const { monitor, sockets } = setup();
  t.after(() => monitor.close());
  const first = monitor.read(machine), other = monitor.read(machine);
  assert.equal(sockets.length, 1);
  const ws = sockets[0]!;
  ws.emit('message', 'ok');
  ws.emit('message', '{');
  ws.report({ deviceState: 1, nozzleTemp: '211.5' });
  ws.report({ state: 1, printFileName: 'part.gcode', printProgress: '38' });
  assert.deepEqual(await first, { status: 'printing', nozzle: 211.5, bed: null, progress: 38, file: 'part.gcode', issue: null });
  assert.deepEqual(await first, await other);
  ws.report({ method: 'get', params: { bedTemp0: 62, dProgress: 42, nozzleTemp: 900 } });
  assert.deepEqual(await monitor.read(machine), { status: 'printing', nozzle: null, bed: 62, progress: 42, file: 'part.gcode', issue: null });
  ws.report({ err: { errcode: 1, key: 30001 } });
  assert.equal((await monitor.read(machine)).status, 'error');
  assert.equal(await monitor.command(machine, 'pause'), false);
  ws.report({ err: { errcode: 0, key: 30000 }, state: 5 });
  assert.equal((await monitor.read(machine)).status, 'paused');
  ws.report({ state: 2 });
  assert.equal((await monitor.read(machine)).status, 'done');
  ws.report({ deviceState: -1 });
  const next = monitor.read(machine);
  ws.report({ state: 1, nozzleTemp: 202 });
  sockets[1]!.report({ state: 0, bedTemp: 25 });
  assert.deepEqual(await next, { status: 'ready', nozzle: null, bed: 25, progress: null, file: '', issue: null });
  assert.deepEqual(ws.sent, []);
});

test('Creality · confirmation par état stable seulement, aucun rejeu après coupure', async t => {
  const { monitor, sockets } = setup();
  t.after(() => monitor.close());
  assert.equal(await monitor.command(machine, 'stop'), false);
  const ready = monitor.read(machine);
  const ws = sockets[0]!;
  ws.report({ state: 1, bedTemp: 60 });
  await ready;
  for (const action of ['resume', 'start', 'emergencyStop', 'constructor']) assert.equal(await monitor.command(machine, action), false);
  const pause = monitor.command(machine, 'pause');
  ws.report({ state: 6 });
  assert.equal((await monitor.read(machine)).status, 'connecting');
  assert.equal(await monitor.command(machine, 'pause'), false);
  ws.report({ state: 5 });
  assert.equal(await pause, true);
  const resume = monitor.command(machine, 'resume');
  ws.emit('close');
  await assert.rejects(resume, /command-unconfirmed/);
  assert.equal(ws.sent.length, 2);
  assert.equal(sockets.length, 1);
});

test('Creality · adresses, sonde sans état, annulation et expiration du cache', async t => {
  const { monitor, sockets } = setup(30, 20);
  t.after(() => monitor.close());
  for (const origin of ['ws://8.8.8.8:9999', machine.origin + '/other', 'ws://192.168.1.40:9988']) {
    assert.equal((await monitor.read({ ...machine, origin })).status, 'offline');
  }
  assert.equal(sockets.length, 0);
  const controller = new AbortController();
  const probe = monitor.probe(machine, { signal: controller.signal });
  controller.abort();
  assert.equal((await probe).ok, false);
  assert.equal(sockets[0]!.readyState, 3);
  const incomplete = monitor.probe(machine);
  sockets[1]!.report({ deviceState: 1, nozzleTemp: 20 });
  assert.deepEqual(await incomplete, { ok: false, issue: 'creality-report' });
  const read = monitor.read(machine);
  sockets[2]!.report({ state: 1, bedTemp: 60 });
  await read;
  await delay(50);
  assert.equal(await monitor.command(machine, 'stop'), false);
  assert.equal(sockets[2]!.readyState, 3);
});

test('Creality · délai sans confirmation et trames non probantes', async t => {
  const { monitor, sockets } = setup(30);
  t.after(() => monitor.close());
  const read = monitor.read(machine);
  const ws = sockets[0]!;
  ws.report({ state: 1, nozzleTemp: 210 });
  await read;
  const pause = monitor.command(machine, 'pause');
  ws.emit('message', 'ok');
  ws.report({ printProgress: 50 });
  await assert.rejects(pause, /command-unconfirmed/);
  assert.equal(ws.sent.length, 1);
  assert.equal((await monitor.read(machine)).status, 'printing');
});
