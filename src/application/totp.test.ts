import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { URI, TOTP } from 'otpauth';
import { createTotpEnrollment } from './totp.ts';
import { createPersist, type FabCoreState, type StateStore } from './state-store.ts';

test('TOTP : expiration, plafond des essais et échec de stockage ne verrouillent pas le compte', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'fabcore-totp-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const store: StateStore = { state: { version: 1, admin: null, machines: [] }, save() { throw new Error('storage-unavailable'); } };
  let now = 1800000000000;
  const service = createTotpEnrollment(directory, store, createPersist(store), () => now);
  const session = { username: 'admin' };
  const old = service.begin(session);
  now = old.expires;
  await assert.rejects(service.confirm(session, '123456'), /expired/);
  service.begin(session);
  for (let i = 0; i < 4; i++) await assert.rejects(service.confirm(session, ''), /totp-code/);
  await assert.rejects(service.confirm(session, ''), /expired/);
  const otp = URI.parse(service.begin(session).uri);
  assert.ok(otp instanceof TOTP);
  const code = otp.generate({ timestamp: now });
  await assert.rejects(service.confirm(session, code), /storage-unavailable/);
  assert.equal(service.active(session.username), false);
  await assert.rejects(service.confirm(session, code), /expired/);
});

test('TOTP : remplacement sans interruption, annulation et refus des écritures non durables', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'fabcore-rotation-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  let fail = false;
  let state: FabCoreState = { version: 1, admin: null, machines: [] };
  const store: StateStore = {
    get state() { return state; },
    save(next) {
      if (fail) throw new Error('storage-unavailable');
      state = next;
    },
  };
  let now = 1800000000000;
  const service = createTotpEnrollment(directory, store, createPersist(store), () => now);
  const session = { username: 'admin' };
  const code = (factor: TOTP) => factor.generate({ timestamp: now });
  const old = URI.parse(service.begin(session).uri);
  assert.ok(old instanceof TOTP);
  await service.confirm(session, code(old));
  now += 30000;
  service.begin(session, code(old));
  service.cancel(session);
  await assert.rejects(service.confirm(session, '123456'), /expired/);
  now += 30000;
  const rejected = URI.parse(service.begin(session, code(old)).uri);
  assert.ok(rejected instanceof TOTP);
  fail = true;
  await assert.rejects(service.confirm(session, code(rejected)), /storage-unavailable/);
  now += 30000;
  await assert.rejects(service.disable(session, code(old)), /storage-unavailable/);
  assert.ok(service.active('admin'));
  fail = false;
  now += 30000;
  const next = URI.parse(service.begin(session, code(old)).uri);
  assert.ok(next instanceof TOTP);
  await assert.rejects(service.confirm(session, 'invalid'), /totp-code/);
  now += 30000;
  assert.ok(service.verify('admin', code(old)));
  await service.confirm(session, code(next));
  assert.equal(store.state.totpEnrollments?.length, 1);
  now += 30000;
  assert.equal(service.verify('admin', code(old)), false);
  assert.ok(service.verify('admin', code(next)));
  await assert.rejects(service.disable(session, code(next)), /totp-code/);
  now += 30000;
  await service.disable(session, code(next));
  assert.equal(service.active('admin'), false);
});
