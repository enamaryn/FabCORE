// Suite de conformité commune des connecteurs (MIG-07.1.2).
// Elle vérifie, sans réseau réel, les règles du contrat interne (poc/CONNECTORS.md) :
// manifeste, saisie, ouverture sans commande, lecture normalisée, isolation, cycle de vie,
// commandes non déclarées et réponses perdues sans rejeu, secrets hors journal.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import Value from 'typebox/value';
import { createConnectorRegistry } from '../../poc/connectors.mjs';
import { CommandAction, Telemetry, type ConnectorManifest } from '../domain/index.ts';
import { createTypedConnectorRegistry, definitionManifest, type LegacyDefinition, type LegacyRegistry } from './connectors.ts';

type Machine = Record<string, unknown> & { id: string };

/** Banc d'essai fourni par le connecteur testé : doubles de transport injectés, jamais de machine réelle. */
export interface ConformanceHarness {
  /** Options passées à `load(options)` : elles injectent les doubles de transport. */
  options: Record<string, unknown>;
  /** Rend la machine injoignable. */
  unreachable(machine: Machine): void;
  /** La prochaine commande atteint la machine mais sa réponse est perdue. */
  loseNextResponse(machine: Machine): void;
  /** Commandes effectivement reçues par la machine. */
  received(machine: Machine): readonly string[];
  /** Nombre total de sessions ouvertes par le connecteur. */
  connections(): number;
}

export interface ConformanceSubject {
  kind: string;
  definition: LegacyDefinition & {
    configure(data: Record<string, unknown>, existing?: never): unknown;
    load(options: never): Promise<unknown>;
  };
  /** Saisie acceptée, puis saisies à refuser (adresse publique, identifiant mal formé…). */
  input: { valid: Record<string, unknown>; invalid: Record<string, unknown>[] };
  /** Deux machines distinctes, en impression et prêtes à recevoir une commande déclarée. */
  machines: readonly [Machine, Machine];
  /** Valeurs secrètes des machines, qui ne doivent jamais apparaître dans le journal. */
  secrets: readonly string[];
  /** Crée un banc neuf pour chaque test. */
  harness(): ConformanceHarness;
}

const at = new Date('2026-12-13T10:00:00.000Z');
const commandId = '0f1e2d3c-4b5a-4968-8776-655443322110';
const settle = () => new Promise(resolve => setTimeout(resolve, 20));

/** Vérification structurelle commune, sans appel au transport. */
export function assertConnectorMethods(manifest: ConnectorManifest, loaded: unknown) {
  assert.ok(loaded && typeof loaded === 'object', manifest.id);
  const methods = loaded as Record<string, unknown>;
  const { capabilities: caps, profile } = manifest;
  const check = (name: string, expected: boolean) => {
    const [group = '', key] = name.split('.');
    const method = key ? (methods[group] as Record<string, unknown> | undefined)?.[key] : methods[group];
    assert.equal(typeof method === 'function', expected, `${manifest.id} · ${name}`);
  };
  check('read', true);
  check('probe', true);
  check('command', caps.commandActions.some(action => action !== 'emergencyStop'));
  check('emergencyStop', caps.commandActions.includes('emergencyStop'));
  check('gcode', caps.terminal);
  check('camera', caps.camera);
  check('control.read', caps.controls);
  check('control.execute', caps.controls);
  for (const op of ['list', 'download', 'upload']) check(`files.${op}`, caps.files);
  check('files.start', profile.fileStart);
  if (caps.projects) check('files.downloadOriginal', true);
}

/** Enregistre les tests de conformité de `subject` dans le fichier de test appelant. */
export function connectorConformance(subject: ConformanceSubject): void {
  const { kind, definition, machines: [first, second] } = subject;
  const manifest: ConnectorManifest = definitionManifest(kind, definition);

  function open() {
    const harness = subject.harness();
    const traces: unknown[] = [];
    const options = { ...harness.options, diagnostics: { trace: (...args: unknown[]) => { traces.push(args); } } };
    const legacy = createConnectorRegistry(options, ((name: string) => name === kind ? definition : null) as never) as unknown as LegacyRegistry & {
      read(kind: string, machine: Machine): Promise<unknown>;
    };
    const typed = createTypedConnectorRegistry(options, legacy, () => at, name => {
      if (name !== kind) throw new Error(`connector.unknown:${name}`);
      return manifest;
    });
    return { harness, traces, legacy, typed, connector: typed.connector<Machine>(kind) };
  }

  describe(`conformité du connecteur ${kind}`, () => {
    test('le manifeste est valide et reflète les méthodes réellement fournies', async () => {
      const { legacy } = open();
      try { assertConnectorMethods(manifest, await legacy.get(kind)); }
      finally { legacy.close(); }
    });

    test('la saisie est validée côté serveur', () => {
      assert.ok(definition.configure(subject.input.valid), 'saisie valide acceptée');
      for (const input of subject.input.invalid) assert.ok(!definition.configure(input), `saisie refusée : ${JSON.stringify(Object.keys(input))}`);
    });

    test('l’ouverture n’émet aucune commande et la lecture respecte le contrat du domaine', async () => {
      const { harness, connector, typed } = open();
      await connector.open();
      assert.deepEqual([harness.received(first), harness.received(second)], [[], []], 'aucune commande à l’ouverture');
      const telemetry = await connector.read(first);
      assert.ok(Value.Check(Telemetry, telemetry), 'lecture conforme au schéma Telemetry');
      harness.unreachable(second);
      const lost = await connector.read(second);
      assert.ok(Value.Check(Telemetry, lost));
      assert.equal(lost.status, 'offline', 'une machine injoignable est hors ligne');
      assert.deepEqual([lost.nozzle, lost.bed, lost.progress, lost.file], [null, null, null, null], 'aucune valeur inventée hors ligne');
      typed.close();
    });

    test('deux machines restent isolées et oublier une machine invalide sa session', async () => {
      const { harness, connector, typed } = open();
      await connector.read(first);
      await connector.read(second);
      const [action] = manifest.capabilities.commandActions.filter(name => name !== 'emergencyStop' && name !== 'start');
      assert.ok(action, 'au moins une commande ordinaire déclarée');
      await connector.command(first, action, commandId);
      assert.deepEqual(harness.received(first), [action]);
      assert.deepEqual(harness.received(second), [], 'aucune commande ne traverse vers une autre machine');
      const before = harness.connections();
      connector.forget(first.id, true);
      await connector.read(second);
      assert.equal(harness.connections(), before, 'oublier une machine ne touche pas les autres');
      await connector.read(first);
      assert.equal(harness.connections(), before + 1, 'une machine oubliée rouvre une nouvelle session');
      typed.close();
    });

    test('fermer le registre empêche toute réouverture tardive', async () => {
      const { harness, legacy, typed } = open();
      await legacy.read(kind, first);
      typed.close();
      const before = harness.connections();
      assert.equal(await legacy.get(kind), null);
      assert.equal(await legacy.read(kind, first), null);
      assert.equal(harness.connections(), before, 'aucune connexion après fermeture');
    });

    test('une action non déclarée est refusée avant le transport', async () => {
      const { harness, connector, typed } = open();
      await connector.read(first);
      const undeclared = (CommandAction.anyOf.map(({ const: name }) => name) as string[])
        .filter(name => !manifest.capabilities.commandActions.includes(name as never));
      for (const action of undeclared) {
        const result = await connector.command(first, action as never, commandId);
        assert.equal(result.outcome, 'rejected', action);
        assert.deepEqual(result.error, { code: 'command.unsupported' });
      }
      assert.deepEqual(harness.received(first), []);
      typed.close();
    });

    test('une réponse perdue reste d’issue inconnue, sans rejeu', async () => {
      const { harness, connector, typed } = open();
      await connector.read(first);
      const [action] = manifest.capabilities.commandActions.filter(name => name !== 'emergencyStop' && name !== 'start');
      assert.ok(action);
      harness.loseNextResponse(first);
      const result = await connector.command(first, action, commandId);
      assert.equal(result.outcome, 'unknown');
      assert.deepEqual(result.error, { code: 'command.unconfirmed' });
      await settle();
      assert.deepEqual(harness.received(first), [action], 'commande reçue une seule fois');
      typed.close();
    });

    test('les secrets des machines restent hors du journal', async () => {
      const { traces, connector, typed } = open();
      await connector.read(first);
      const [action] = manifest.capabilities.commandActions.filter(name => name !== 'emergencyStop' && name !== 'start');
      if (action) await connector.command(first, action, commandId);
      assert.ok(traces.length > 0, 'les opérations sont tracées');
      const journal = JSON.stringify(traces);
      for (const secret of subject.secrets) assert.equal(journal.includes(secret), false, 'secret présent dans le journal');
      typed.close();
    });
  });
}
