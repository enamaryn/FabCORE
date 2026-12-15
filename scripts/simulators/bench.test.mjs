import assert from 'node:assert/strict';
import { test, mock } from 'node:test';
import { Socket } from 'node:net';
import dgram from 'node:dgram';
import Value from 'typebox/value';
import { Telemetry, CommandResult } from '../../src/domain/index.ts';
import { connectorManifests } from '../../src/application/connectors.ts';
import { createSimulator, kinds, replay } from './bench.mjs';

// Détecter la tentative même si le lecteur transforme l’exception en état hors ligne.
const blocked = () => { throw new Error('network-disabled'); };
const guards = [
  mock.method(Socket.prototype, 'connect', blocked),
  mock.method(dgram, 'createSocket', blocked),
  mock.method(globalThis, 'fetch', blocked)
];
const id = '00000000-0000-4000-8000-000000000001';

test('Le banc couvre exactement le catalogue et refuse les entrées inconnues', async () => {
  assert.deepEqual([...kinds].sort(), connectorManifests().map(m => m.id).sort());
  assert.throws(() => createSimulator('constructor'), /unknown/);
  await assert.rejects(replay('klipper', 'invalid'), /unknown-scenario/);
  const a = createSimulator('klipper'), b = createSimulator('klipper');
  assert.throws(() => a.set('ready', 101), /invalid-state/);
  assert.throws(() => a.set('invalid'), /invalid-state/);
  a.set('printing', 50);
  assert.notEqual((await a.read()).machineId, (await b.read()).machineId);
  assert.equal((await b.read()).status, 'ready');
  a.close();
  assert.throws(() => a.read(), /closed/);
  assert.equal((await b.read()).status, 'ready');
  b.close();
});

for (const kind of kinds) {
  test(kind + ' · cycle, panne et mesure fraîche après reconnexion', async () => {
    const cycle = await replay(kind);
    const end = ['octoprint', 'longer-ray5'].includes(kind) ? 'ready' : 'done';
    assert.deepEqual(cycle.map(r => r.status), ['ready', 'printing', 'paused', 'printing', end]);
    assert.equal(cycle[2].outcome, 'accepted');
    assert.deepEqual((await replay(kind, 'fault')).map(r => r.status), ['ready', 'printing', 'error', 'ready']);
    const samples = await replay(kind, 'disconnect');
    assert.deepEqual(samples.map(r => r.status), ['ready', 'printing', 'offline', 'printing', end]);
    assert.equal(samples[2].progress, null);
    assert.equal(samples[2].file, null);
    assert.ok(samples[2].issue);
    if (kind !== 'xtool-m2') {
      assert.equal(samples[1].progress, 25);
      assert.equal(samples[3].progress, 60);
      assert.equal(samples[3].file, kind === 'longer-ray5' ? 'demo.nc' : 'demo.gcode');
    }
    assert.deepEqual(samples, await replay(kind, 'disconnect'));
    for (const { kind: profile, event, scenario, ...report } of samples) {
      assert.ok(Value.Check(Telemetry, report), profile + '/' + scenario + '/' + event);
      assert.ok(!JSON.stringify(report).includes('SIMULATE'));
    }
  });

  test(kind + ' · refus, réponse perdue sans rejeu et commandes déclarées', async t => {
    const sim = createSimulator(kind);
    t.after(sim.close);
    assert.equal((await sim.command('pause', id)).outcome, 'rejected');
    sim.set('printing', 30);
    sim.disconnect();
    assert.equal((await sim.command('stop', id)).outcome, 'rejected');
    sim.reconnect();
    sim.loseNextResponse();
    const result = await sim.command('pause', id);
    assert.ok(Value.Check(CommandResult, result));
    assert.equal(result.outcome, 'unknown');
    assert.equal((await sim.read()).status, 'paused');
    assert.equal((await sim.read()).status, 'paused');
    assert.deepEqual(sim.received(), ['pause']);
    const resume = await sim.command('resume', id);
    assert.equal(resume.outcome, kind === 'elegoo' ? 'rejected' : 'accepted');
    assert.equal((await sim.command('stop', id)).outcome, 'accepted');
    assert.equal((await sim.read()).status, 'ready');
    assert.equal((await sim.command('start', id)).outcome, 'rejected');
    assert.deepEqual(sim.received(), kind === 'elegoo' ? ['pause', 'stop'] : ['pause', 'resume', 'stop']);
  });
}

test('Aucune tentative de connexion TCP, UDP ou fetch', () => {
  for (const guard of guards) assert.equal(guard.mock.callCount(), 0);
});
