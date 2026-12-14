import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { cloudLeftovers, removeCloudData } from './cloud-cleanup.ts';
import { createPersist, type FabCoreState, type StateStore } from './state-store.ts';

function memory(initial: Partial<FabCoreState>) {
  let state: FabCoreState = { version: 1, admin: null, machines: [], ...initial };
  const saves: FabCoreState[] = [];
  let failing = false;
  const store: StateStore = { get state() { return state; }, async save(next) { if (failing) throw new Error('storage-unavailable'); saves.push(next); state = next; } };
  return { store, persist: createPersist(store), saves, fail: (value: boolean) => { failing = value; } };
}

const cloudId = '11111111-1111-4111-8111-111111111111';
const legacy = () => ({
  cloudAccounts: [{ id: cloudId, provider: 'bambu', name: 'Compte', region: 'global' }],
  machines: [
    { id: '22222222-2222-4222-8222-222222222222', kind: 'bambu-cloud', name: 'P2S cloud', cloudAccountId: cloudId },
    { id: '33333333-3333-4333-8333-333333333333', kind: 'moonraker', name: 'Voron', host: '192.168.1.10' },
  ],
}) as unknown as Partial<FabCoreState>;

function dataDirectory(ctx: { after(fn: () => void): void }) {
  const directory = mkdtempSync(join(tmpdir(), 'fabcore-cloud-'));
  ctx.after(() => rmSync(directory, { recursive: true, force: true }));
  writeFileSync(join(directory, 'cloud-secret.key'), 'secret');
  for (const name of ['cloud-logs', 'bambu-application-credentials']) { mkdirSync(join(directory, name)); writeFileSync(join(directory, name, 'a.log'), 'x'); }
  writeFileSync(join(directory, 'totp.key'), 'garder');
  return directory;
}

test('retrait cloud : machines détachées avant les comptes, fichiers effacés, autres données intactes', async ctx => {
  const directory = dataDirectory(ctx);
  const { store, persist, saves } = memory(legacy());
  assert.deepEqual(await removeCloudData({ store, persist, directory }), { accounts: 1 });
  assert.equal(saves.length, 2);
  assert.ok(saves[0]!.machines.every(machine => machine.cloudAccountId === undefined), 'clé étrangère libérée en premier');
  assert.equal(saves[0]!.cloudAccounts?.length, 1);
  assert.deepEqual(store.state.cloudAccounts, []);
  assert.deepEqual(store.state.machines.map(machine => machine.kind), ['bambu-cloud', 'moonraker'], 'la machine cloud reste listée');
  for (const name of cloudLeftovers) assert.equal(existsSync(join(directory, name)), false, name);
  assert.equal(existsSync(join(directory, 'totp.key')), true);

  // Idempotent : un second démarrage n'écrit plus rien.
  assert.deepEqual(await removeCloudData({ store, persist, directory }), { accounts: 0 });
  assert.equal(saves.length, 2);
});

test('retrait cloud : stockage indisponible, les fichiers restent pour le prochain démarrage', async ctx => {
  const directory = dataDirectory(ctx);
  const { store, persist, fail } = memory(legacy());
  fail(true);
  await assert.rejects(removeCloudData({ store, persist, directory }));
  assert.equal(existsSync(join(directory, 'cloud-secret.key')), true);
  assert.equal(store.state.cloudAccounts?.length, 1);
});
