import assert from 'node:assert/strict';
import test from 'node:test';
import { createAccountService, digest } from './accounts.ts';
import { ServiceError } from './errors.ts';
import { createPersist, type FabCoreState, type StateStore } from './state-store.ts';

const status = (expected: number, message: string) => (error: unknown) =>
  error instanceof ServiceError && error.statusCode === expected && error.message === message;

const credentials = { username: 'atelier', password: 'long-admin-password' };
const activation = (token: string) => ({ hash: digest(token), expires: 2000 });

test('bootstrap : une activation concurrente attend l’écriture et ne peut pas écraser le compte', async () => {
  let state: FabCoreState = { version: 1, admin: null, machines: [] };
  const started = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  let writes = 0;
  const store: StateStore = {
    get state() { return state; },
    async save(next) {
      writes++;
      started.resolve();
      await release.promise;
      state = next;
    },
  };
  const service = createAccountService({ store, persist: createPersist(store), activation: activation('initial'), now: () => 1000 });
  const first = service.setup({ ...credentials, token: 'initial' });
  await started.promise;
  const second = assert.rejects(service.setup({ ...credentials, username: 'autre', token: 'initial' }), status(409, 'installed'));
  release.resolve();
  assert.deepEqual(await first, { username: 'atelier', role: 'admin' });
  await second;
  assert.equal(writes, 1);
  assert.deepEqual(await service.authenticate(credentials), { username: 'atelier', role: 'admin' });
});

test('bootstrap : reprise après échec de stockage et verrouillage après redémarrage', async () => {
  let state: FabCoreState = { version: 1, admin: null, machines: [] };
  let fail = true;
  const store: StateStore = {
    get state() { return state; },
    async save(next) {
      if (fail) throw new Error('storage-unavailable');
      state = next;
    },
  };
  const start = (token?: string) => createAccountService({
    store, persist: createPersist(store), activation: token ? activation(token) : null, now: () => 1000,
  });
  const initial = start('initial');
  await assert.rejects(initial.setup({ ...credentials, token: 'initial' }), status(503, 'storage-unavailable'));
  assert.equal(initial.installed(), false);

  fail = false;
  const restarted = start('nouveau');
  await assert.rejects(restarted.setup({ ...credentials, token: 'initial' }), status(403, 'token'));
  await restarted.setup({ ...credentials, token: 'nouveau' });

  const installed = start();
  assert.equal(installed.installed(), true);
  await assert.rejects(installed.setup({ ...credentials, token: 'nouveau' }), status(409, 'installed'));
  assert.deepEqual(await installed.authenticate(credentials), { username: 'atelier', role: 'admin' });
});
