// Applique la suite de conformité au connecteur d'exemple simulé.
// Pour un nouveau fabricant : copier ce fichier, remplacer la définition et le banc par ceux
// du connecteur (doubles de transport injectés par `load(options)`), voir docs/CONTRIBUTING.md.
import { createSimulatedBench, exampleDefinition } from '../../connectors/example/src/index.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tmpdir } from 'node:os';
import { createConnectorRegistry } from '../../poc/connectors.mjs';
import { connectorManifests, definitionManifest } from './connectors.ts';
import { assertConnectorMethods, connectorConformance } from './connector-conformance.ts';

const machines = [
  { id: '6a0f3c1e-2b4d-4e8f-9a1b-3c5d7e9f1a2b', origin: 'sim://192.168.1.50', accessCode: 'SECRET01' },
  { id: '7b1a4d2f-3c5e-4f9a-8b2c-4d6e8f0a2b3c', origin: 'sim://192.168.1.51', accessCode: 'SECRET02' },
] as const;

connectorConformance({
  kind: 'example',
  definition: exampleDefinition as never,
  input: {
    valid: { host: '192.168.1.50', accessCode: 'SECRET01' },
    invalid: [{ host: '8.8.8.8', accessCode: 'SECRET01' }, { host: '192.168.1.50', accessCode: 'court' }, { host: 'sim.local', accessCode: 'SECRET01' }, {}],
  },
  machines,
  secrets: machines.map(({ accessCode }) => accessCode),
  harness() {
    const bench = createSimulatedBench();
    for (const { origin, accessCode } of machines) bench.add(origin, accessCode, { status: 'printing', progress: 25, file: 'cube.gcode' });
    return {
      options: { exampleBench: bench },
      unreachable: machine => bench.reachable(String(machine.origin), false),
      loseNextResponse: machine => bench.loseNextResponse(String(machine.origin)),
      received: machine => bench.received(String(machine.origin)),
      connections: () => bench.connections(),
    };
  },
});

for (const manifest of connectorManifests()) {
  test(`contrat v1 · ${manifest.id} · adaptateur réel sans machine`, async t => {
    const registry = createConnectorRegistry({ directory: tmpdir() });
    t.after(() => registry.close());
    const loaded = await registry.get(manifest.id);
    assertConnectorMethods(manifest, loaded);
    assert.equal(await registry.get(manifest.id), loaded);
    registry.close();
    assert.equal(await registry.get(manifest.id), null);
  });
}

test('contrat v1 · refus des déclarations incohérentes et des preuves manquantes', () => {
  const profile = { ...exampleDefinition.profile, limitations: [], validatedFirmware: [] };
  const definition = { ...exampleDefinition, profile };
  const check = (changes: object) => definitionManifest('example', { ...definition, ...changes });
  assert.throws(() => check({ commands: false }), /invalid:example:commands/);
  assert.throws(() => check({ profile: { ...profile, fileStart: true } }), /invalid:example:files/);
  assert.throws(() => check({ profile: { ...profile, maturity: 'validated' } }), /invalid:example:validatedFirmware/);
  assert.throws(() => check({ profile: { ...profile, discovery: 'cloud' } }), /manifest-invalid/);
  assert.throws(() => check({ profile: { ...profile, password: 'secret' } }), /manifest-invalid/);
  assert.throws(() => assertConnectorMethods(check({}), { read() {}, probe() {}, command() {}, camera() {} }), /camera/);
});

test('contrat v1 · découverte, événements et lancement selon le modèle', () => {
  const all = connectorManifests();
  const manual = all.filter(m => m.profile.discovery === 'manual').map(m => m.id);
  assert.deepEqual(manual.sort(), all.map(m => m.id).filter(id => id.startsWith('moonraker-') || ['creality', 'prusalink', 'flashforge'].includes(id)).sort());
  for (const m of all) {
    assert.equal(m.events, 'machine.telemetry');
    assert.equal(m.state, 'read');
    assert.equal(m.profile.fileStart, !['longer-ray5', 'xtool-m2', 'creality', 'flashforge'].includes(m.id));
    assert.equal(m.capabilities.commandActions.includes('start'), m.id === 'xtool-m2');
  }
  const cc2 = all.find(m => m.id === 'elegoo')!;
  assert.equal(cc2.capabilities.camera, true);
  assert.deepEqual(cc2.capabilities.commandActions, ['pause', 'stop']);
  assert.throws(() => assertConnectorMethods(cc2, {
    read() {}, probe() {}, command() {}, camera() {}, control: { read() {}, execute() {} },
    files: { list() {}, download() {}, upload() {} },
  }), /files.start/);
});
