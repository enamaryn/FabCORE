import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createExampleServices, createSimulatedBench, exampleDefinition } from '../src/index.ts';

const machine = { id: 'a', origin: 'sim://192.168.1.50', accessCode: 'ABCD1234' };

test('la saisie est validée et un secret vide conserve l’ancien', () => {
  assert.deepEqual(exampleDefinition.configure({ host: '192.168.1.50', accessCode: 'ABCD1234' }), { origin: machine.origin, accessCode: 'ABCD1234' });
  assert.equal(exampleDefinition.configure({ host: '8.8.8.8', accessCode: 'ABCD1234' }), null, 'adresse publique refusée');
  assert.equal(exampleDefinition.configure({ host: '192.168.1.50', accessCode: 'court' }), null);
  assert.equal(exampleDefinition.configure({ host: '192.168.1.50', accessCode: '' }, machine)?.accessCode, 'ABCD1234');
});

test('une commande exige un rapport frais et suit les transitions de la machine', async () => {
  const bench = createSimulatedBench();
  bench.add(machine.origin, machine.accessCode, { status: 'printing', progress: 40, file: 'cube.gcode' });
  const api = createExampleServices(bench);
  assert.equal(await api.command(machine, 'pause'), false, 'aucune commande sans lecture préalable');
  assert.deepEqual(bench.received(machine.origin), []);
  assert.equal((await api.read(machine)).status, 'printing');
  assert.equal(await api.command(machine, 'pause'), true);
  assert.equal((await api.read(machine)).status, 'paused');
  assert.equal(await api.command(machine, 'pause'), false, 'pause refusée hors impression');
});

test('mauvais code ou machine injoignable : hors ligne, sans session', async () => {
  const bench = createSimulatedBench();
  bench.add(machine.origin, 'AUTRECODE');
  const api = createExampleServices(bench);
  assert.deepEqual(await api.probe(machine), { ok: false, issue: 'connection', serial: undefined });
  assert.equal(bench.connections(), 0);
});
