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
  const old = await service.begin(session);
  now = old.expires;
  await assert.rejects(service.confirm(session, '123456'), /expired/);
  await service.begin(session);
  for (let i = 0; i < 4; i++) await assert.rejects(service.confirm(session, ''), /totp-code/);
  await assert.rejects(service.confirm(session, ''), /expired/);
  const otp = URI.parse((await service.begin(session)).uri);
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
  const old = URI.parse((await service.begin(session)).uri);
  assert.ok(old instanceof TOTP);
  await service.confirm(session, code(old));
  now += 30000;
  await service.begin(session, code(old));
  service.cancel(session);
  await assert.rejects(service.confirm(session, '123456'), /expired/);
  now += 30000;
  const rejected = URI.parse((await service.begin(session, code(old))).uri);
  assert.ok(rejected instanceof TOTP);
  fail = true;
  await assert.rejects(service.confirm(session, code(rejected)), /storage-unavailable/);
  now += 30000;
  await assert.rejects(service.disable(session, code(old)), /storage-unavailable/);
  assert.ok(service.active('admin'));
  fail = false;
  now += 30000;
  const next = URI.parse((await service.begin(session, code(old))).uri);
  assert.ok(next instanceof TOTP);
  await assert.rejects(service.confirm(session, 'invalid'), /totp-code/);
  now += 30000;
  assert.ok(await service.verify('admin', code(old)));
  await service.confirm(session, code(next));
  assert.equal(store.state.totpEnrollments?.length, 1);
  now += 30000;
  assert.equal(await service.verify('admin', code(old)), false);
  assert.ok(await service.verify('admin', code(next)));
  await assert.rejects(service.disable(session, code(next)), /totp-code/);
  now += 30000;
  await service.disable(session, code(next));
  assert.equal(service.active('admin'), false);
});

test('Codes de récupération : émis une fois, stockés en empreinte, usage unique et régénération', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'fabcore-recovery-'));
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
  assert.equal(service.remaining('admin'), null);
  const otp = URI.parse((await service.begin(session)).uri);
  assert.ok(otp instanceof TOTP);
  const codes = await service.confirm(session, otp.generate({ timestamp: now }));
  assert.equal(codes.length, 10);
  assert.equal(new Set(codes).size, 10);
  for (const code of codes) assert.match(code, /^[0-9a-hjkmnp-tv-z]{4}-[0-9a-hjkmnp-tv-z]{4}-[0-9a-hjkmnp-tv-z]{4}$/);
  const stored = JSON.stringify(state);
  for (const code of codes) {
    assert.ok(!stored.includes(code));
    assert.ok(!stored.includes(code.replace(/-/g, '')));
  }
  assert.equal(service.remaining('admin'), 10);
  // Saisie tolérante : majuscules, espaces, sans tirets.
  assert.ok(await service.verify('admin', ' ' + codes[0]!.toUpperCase().replace(/-/g, ' ') + ' '));
  assert.equal(service.remaining('admin'), 9);
  assert.equal(await service.verify('admin', codes[0]), false);
  assert.equal(await service.verify('other', codes[1]), false);
  assert.equal(await service.verify('admin', 'zzzz-zzzz-zzzz'), false);
  // Effacement non durable : le code n'ouvre rien et reste utilisable.
  fail = true;
  await assert.rejects(service.verify('admin', codes[1]), /storage-unavailable/);
  fail = false;
  assert.equal(service.remaining('admin'), 9);
  // Perte du téléphone : un code de récupération autorise le remplacement du facteur.
  const replacement = URI.parse((await service.begin(session, codes[1])).uri);
  assert.ok(replacement instanceof TOTP);
  assert.equal(service.remaining('admin'), 8);
  now += 30000;
  const renewed = await service.confirm(session, replacement.generate({ timestamp: now }));
  assert.equal(service.remaining('admin'), 10);
  assert.equal(await service.verify('admin', codes[2]), false);
  // Régénération : anciens codes invalidés, compteur anti-rejeu TOTP conservé.
  now += 30000;
  const used = replacement.generate({ timestamp: now });
  assert.ok(await service.verify('admin', used));
  assert.equal(service.remaining('admin'), 10);
  await assert.rejects(service.regenerate(session, 'bad'), /totp-code/);
  const fresh = await service.regenerate(session, renewed[1]);
  assert.equal(fresh.length, 10);
  assert.equal(await service.verify('admin', renewed[2]), false);
  assert.equal(await service.verify('admin', used), false);
  assert.ok(await service.verify('admin', fresh[0]));
  await service.disable(session, fresh[1]);
  assert.equal(service.remaining('admin'), null);
  await rm(join(directory, 'totp.key'));
  assert.equal(await service.verify('admin', fresh[2]), false);
});
