import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { URI, TOTP } from 'otpauth';
import { createTotpEnrollment } from './totp.ts';
import { createPersist, type StateStore } from './state-store.ts';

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
