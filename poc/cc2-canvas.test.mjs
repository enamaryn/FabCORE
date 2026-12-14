import test from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createFabCore } from './server.mjs';
import { connectorDefinition } from './connectors.mjs';
import { createElegooFiles } from './elegoo-files.mjs';

const file = { filename: 'two.gcode', size: 53, create_time: 123, color_map: [
  { t: 2, name: 'PLA', color: '#112233' }, { t: 0, name: 'PETG', color: '#111111' }
] };
const trays = [
  { tray_id: 0, status: 0, filament_type: 'PLA' },
  { tray_id: 1, status: 2, filament_type: 'PETG' },
  { tray_id: 2, status: 1, filament_type: 'PLA', filament_color: '#FFFFFF' },
  { tray_id: 3, status: 1, filament_type: 'PLA' }
];
function harness() {
  const state = { file, trays, sent: [], status: 'ready' };
  const files = createElegooFiles(async (_machine, method, params) => {
    state.sent.push({ method, params });
    state.status = 'printing';
    return true;
  }, {
    queryFiles: async () => ({ error_code: 0, file_list: [state.file] }),
    queryCanvas: async () => ({ error_code: 0, canvas_info: { canvas_list: [{ canvas_id: 0, connected: 1, tray_list: state.trays }] } })
  });
  return { files, state };
}

test('CANVAS · métadonnées et emplacements confirmés, sans repli sur la première bobine', async () => {
  const { files, state } = harness();
  const path = file.filename;
  const machine = { serial: 'TESTCC2055' };
  const { revision, filaments } = await files.canvasPlan(machine, path);
  assert.deepEqual(filaments.map(f => [f.id, f.choices.map(c => c.slot)]), [[2, [2, 3]], [0, [1]]]);
  const other = await files.canvasPlan({ serial: 'OTHERCC2055' }, path);
  assert.notEqual(other.revision, revision);
  const start = slots => files.start(machine, path, { canvas: { revision, slots }, beforeSend: async () => {} });
  for (const slots of [[2], [2, 2], [1, 2], [0, 1], [4, 1], ['2', 1], [], null]) await assert.rejects(start(slots), /canvas-invalid/);
  state.file = { ...file, size: 57 };
  await assert.rejects(start([2, 1]), /canvas-invalid/);
  state.file = file;
  state.trays = trays.slice(0, 3);
  await assert.rejects(start([2, 1]), /canvas-invalid/);
  state.trays = trays;
  for (const color_map of [undefined, [], [file.color_map[0], file.color_map[0]], [{ t: 4, name: 'PLA' }]]) {
    state.file = { ...file, color_map };
    await assert.rejects(files.canvasPlan(machine, path), /canvas-invalid/);
  }
  assert.equal(state.sent.length, 0);
});

test('CANVAS · requêtes HTTP, contrôle final et lancement 1020 unique sur double MQTT', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'fabcore-canvas-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const { files, state } = harness();
  const definition = connectorDefinition('elegoo');
  t.mock.method(definition, 'load', async () => ({
    files, read: async () => ({ status: state.status, issue: null }), probe: async () => ({ ok: true, serial: 'TESTCC2055' })
  }));
  const origin = 'http://fabcore.test';
  const { server, token } = createFabCore({ directory, origin });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  let cookie = '';
  const call = (path, body) => new Promise((resolve, reject) => {
    const req = request({ hostname: '127.0.0.1', port: server.address().port, path, method: body ? 'POST' : 'GET',
      headers: { Host: 'fabcore.test', Origin: origin, Cookie: cookie, ...(body ? { 'Content-Type': 'application/json' } : {}) } }, async res => {
      if (res.headers['set-cookie']) cookie = res.headers['set-cookie'][0].split(';')[0];
      const chunks = [];
      for await (const chunk of res) chunks.push(chunk);
      resolve(JSON.parse(Buffer.concat(chunks).toString()));
    });
    req.on('error', reject);
    req.end(JSON.stringify(body));
  });
  await call('/api/setup', { token, username: 'admin', password: 'test-canvas-password' });
  const { id } = await call('/api/machines', { kind: 'elegoo', name: 'CC2', host: '192.168.1.61', accessCode: 'test-code' });
  assert.ok(id);
  const base = '/api/machines/' + id;
  const plan = await call(base + '/file?canvas=1&path=two.gcode');
  assert.equal(plan.filaments.length, 2);
  const body = { path: file.filename, confirm: true, filamentMode: 'canvas', revision: plan.revision, slots: [3, 1] };
  assert.equal((await call(base + '/print', { ...body, revision: 'old' })).error, 'canvas-invalid');
  const start = files.start;
  files.start = (...args) => { state.status = 'printing'; return start(...args); };
  assert.equal((await call(base + '/print', body)).error, 'command-state');
  assert.equal(state.sent.length, 0);
  files.start = start;
  state.status = 'ready';
  assert.equal((await call(base + '/print', body)).status, 'printing');
  assert.equal(state.sent.length, 1);
  assert.equal(state.sent[0].method, 1020);
  assert.deepEqual(state.sent[0].params.config.slot_map, [{ t: 2, canvas_id: 0, tray_id: 3 }, { t: 0, canvas_id: 0, tray_id: 1 }]);
});
