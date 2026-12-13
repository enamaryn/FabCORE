// Applique la suite de conformité au connecteur d'exemple simulé.
// Pour un nouveau fabricant : copier ce fichier, remplacer la définition et le banc par ceux
// du connecteur (doubles de transport injectés par `load(options)`), voir docs/CONTRIBUTING.md.
import { createSimulatedBench, exampleDefinition } from '../../connectors/example/src/index.ts';
import { connectorConformance } from './connector-conformance.ts';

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
