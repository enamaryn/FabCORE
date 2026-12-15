import test from 'node:test';
import assert from 'node:assert/strict';
import { connectorCatalog, connectorDefinition } from './connectors.mjs';

const profiles = Object.keys(connectorCatalog).filter(id => id.startsWith('moonraker-'));
assert.ok(profiles.length);
for (const kind of profiles) test(kind + ' · sonde LAN, télémétrie et commandes sans répétition', async () => {
  const definition = connectorDefinition(kind);
  const origin = 'http://192.168.1.23:8088';
  const machine = definition.configure({ origin, apiKey: 'key' });
  assert.equal(definition.configure({ origin: 'https://example.com' }), undefined);
  assert.equal(definition.configure({ origin: 'http://10.0.0.1', apiKey: '' }, machine).apiKey, '');
  assert.equal(definition.verify, true);
  const calls = [];
  let code = 403;
  const api = await definition.load({ fetchFiles: async (url, options) => {
    calls.push([url, options.headers['X-Api-Key'], options.redirect]);
    if (code !== 200) return new Response(null, { status: code });
    const status = { webhooks: { state: 'ready' }, print_stats: { state: 'printing', filename: 'part.gcode' },
      virtual_sdcard: { progress: 0.23 }, extruder: { temperature: 210 }, heater_bed: { temperature: 60 } };
    return Response.json({ result: options.method === 'POST' ? 'ok' : { status } });
  } });
  assert.equal((await api.probe(machine, {})).ok, false);
  code = 200;
  assert.equal((await api.probe(machine, {})).ok, true);
  const snapshot = await api.read(machine);
  assert.deepEqual([snapshot.status, snapshot.progress, snapshot.nozzle, snapshot.bed, snapshot.file], ['printing', 23, 210, 60, 'part.gcode']);
  for (const [action, path] of [['pause','pause'], ['resume','resume'], ['stop','cancel']]) {
    assert.equal(await api.command(machine, action), true);
    assert.deepEqual(calls.at(-1), [origin + '/printer/print/' + path, 'key', 'error']);
  }
  code = 503;
  await assert.rejects(api.command(machine, 'pause'));
  assert.equal(calls.length, 7);
});
