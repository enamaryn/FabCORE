import test from 'node:test';
import assert from 'node:assert/strict';
import { connectorDefinition } from './connectors.mjs';

const machine = { origin: 'http://10.1.1.5:8898', serial: 'SN12345', accessCode: 'test1234' };
const signal = new AbortController().signal;

test('Flashforge · secrets liés à la machine et à son origine LAN', async () => {
  const definition = connectorDefinition('flashforge');
  const input = { host: '10.1.1.5', serial: machine.serial, accessCode: '' };
  assert.deepEqual(definition.configure(input, machine), machine);
  assert.equal(definition.configure({ ...input, host: '10.1.1.6' }, machine), undefined);
  assert.equal(definition.configure({ ...input, serial: 'OTHER' }, machine), undefined);
  assert.equal(definition.configure({ ...input, host: '8.8.8.8', accessCode: 'abc' }, machine), undefined);
  const api = await definition.load({ fetchFiles: async () => Response.json({ code: 1, message: machine.accessCode }) });
  assert.equal((await api.probe(machine, { signal })).ok, false);
  assert.equal((await api.read(machine)).issue, 'flashforge-access');
});
