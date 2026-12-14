import test from 'node:test';
import assert from 'node:assert/strict';
import { createDecipheriv, createECDH, createPublicKey, hkdfSync, randomBytes, verify } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createWebPush, encryptPush, pushService, pushSubscription } from './web-push.ts';

/** Navigateur simulé : clés de l'abonnement et déchiffrement RFC 8291. */
function browser(endpoint = 'https://fcm.googleapis.com/fcm/send/abc') {
  const ecdh = createECDH('prime256v1');
  ecdh.generateKeys();
  const auth = randomBytes(16);
  const subscription = { endpoint, keys: { p256dh: ecdh.getPublicKey().toString('base64url'), auth: auth.toString('base64url') } };
  const decrypt = (message: Buffer) => {
    const salt = message.subarray(0, 16), length = message[20]!, serverKey = message.subarray(21, 21 + length), body = message.subarray(21 + length);
    assert.equal(message.readUInt32BE(16), 4096);
    const ikm = Buffer.from(hkdfSync('sha256', ecdh.computeSecret(serverKey), auth, Buffer.concat([Buffer.from('WebPush: info\0'), ecdh.getPublicKey(), serverKey]), 32));
    const key = Buffer.from(hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16));
    const nonce = Buffer.from(hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12));
    const decipher = createDecipheriv('aes-128-gcm', key, nonce);
    decipher.setAuthTag(body.subarray(body.length - 16));
    const plain = Buffer.concat([decipher.update(body.subarray(0, body.length - 16)), decipher.final()]);
    assert.equal(plain[plain.length - 1], 2);
    return plain.subarray(0, plain.length - 1).toString();
  };
  return { subscription, decrypt };
}

test('Web Push : seuls les services de notification des navigateurs sont acceptés', () => {
  assert.equal(pushService('https://fcm.googleapis.com/fcm/send/x'), 'fcm.googleapis.com');
  assert.equal(pushService('https://web.push.apple.com/abc'), 'push.apple.com');
  assert.equal(pushService('https://updates.push.services.mozilla.com/wpush/v2/x'), 'push.services.mozilla.com');
  for (const bad of ['http://fcm.googleapis.com/x', 'https://192.168.1.10/x', 'https://evilfcm.googleapis.com.example/x', 'https://fcm.googleapis.com:8443/x', 'https://u:p@fcm.googleapis.com/x', 'nope'])
    assert.equal(pushService(bad), null, bad);
  const { subscription } = browser();
  assert.ok(pushSubscription(subscription));
  assert.equal(pushSubscription({ ...subscription, keys: { ...subscription.keys, auth: 'AAAA' } }), null);
  assert.equal(pushSubscription({ ...subscription, keys: { ...subscription.keys, p256dh: Buffer.alloc(65).toString('base64url') } }), null);
  assert.equal(pushSubscription({ endpoint: 'https://127.0.0.1/x', keys: subscription.keys }), null);
});

test('Web Push : message déchiffrable par le navigateur (RFC 8291)', () => {
  const { subscription, decrypt } = browser();
  assert.equal(decrypt(encryptPush(Buffer.from('{"title":"Voron"}'), subscription)), '{"title":"Voron"}');
  assert.throws(() => encryptPush(Buffer.alloc(5000), subscription), /too-large/);
});

test('Web Push : clés VAPID conservées, envoi signé, abonnement expiré retiré', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'fabcore-push-'));
  try {
    const calls: Array<{ url: string; headers: Record<string, string>; body: Uint8Array }> = [];
    let status = 201;
    const push = createWebPush({ directory, subject: 'https://fabcore.example', now: () => new Date('2026-12-14T20:00:00Z'),
      fetch: async (url, init) => { calls.push({ url, headers: init.headers, body: init.body }); return { status }; } });
    const phone = browser(), laptop = browser('https://web.push.apple.com/xyz');
    push.subscribe({ username: 'ana' }, phone.subscription);
    assert.equal(push.subscribe({ username: 'ana' }, laptop.subscription).length, 2);
    assert.equal(statSync(join(directory, 'push', 'vapid.json')).mode & 0o777, 0o600);
    // Rechargé : mêmes clés, mêmes abonnements.
    const again = createWebPush({ directory });
    assert.equal(again.publicKey(), push.publicKey());
    assert.equal(again.devices('ana').length, 2);
    assert.deepEqual(again.devices('bob'), []);

    assert.deepEqual(await push.send('ana', { title: 'Voron', body: 'Terminé', url: '/app#alerts' }, 'high'), { sent: 2, failed: 0 });
    const first = calls[0]!;
    assert.equal(first.url, phone.subscription.endpoint);
    assert.equal(first.headers.Urgency, 'high');
    assert.equal(first.headers['Content-Encoding'], 'aes128gcm');
    assert.deepEqual(JSON.parse(phone.decrypt(Buffer.from(first.body))), { title: 'Voron', body: 'Terminé', url: '/app#alerts' });
    // Jeton VAPID : audience = service, signé par la clé publique annoncée.
    const [, token, key] = /^vapid t=([^,]+), k=(.+)$/.exec(first.headers.Authorization!)!;
    assert.equal(key, push.publicKey());
    const [head, claims, signature] = token!.split('.');
    assert.deepEqual(JSON.parse(Buffer.from(claims!, 'base64url').toString()), { aud: 'https://fcm.googleapis.com', exp: Math.floor(Date.parse('2026-12-14T20:00:00Z') / 1000) + 43200, sub: 'https://fabcore.example' });
    const raw = Buffer.from(key!, 'base64url');
    const publicKey = createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: raw.subarray(1, 33).toString('base64url'), y: raw.subarray(33).toString('base64url') }, format: 'jwk' });
    assert.ok(verify('sha256', Buffer.from(`${head}.${claims}`), { key: publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(signature!, 'base64url')));

    status = 410;
    assert.deepEqual(await push.send('ana', { title: 't', body: 'b', url: '/app' }), { sent: 0, failed: 2 });
    assert.deepEqual(push.devices('ana'), []);
    assert.equal(JSON.parse(readFileSync(join(directory, 'push', 'subscriptions.json'), 'utf8')).length, 0);
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

test('Web Push : dix appareils au plus par compte, retrait par le compte seulement', () => {
  const push = createWebPush();
  for (let index = 0; index < 12; index++) push.subscribe({ username: 'ana' }, browser(`https://fcm.googleapis.com/fcm/send/${index}`).subscription);
  const devices = push.devices('ana');
  assert.equal(devices.length, 10);
  assert.deepEqual(push.unsubscribe('bob', { id: devices[0]!.id }).length, 0);
  assert.equal(push.devices('ana').length, 10);
  assert.equal(push.unsubscribe('ana', { id: devices[0]!.id }).length, 9);
  assert.equal(push.unsubscribe('ana', { endpoint: 'https://fcm.googleapis.com/fcm/send/11' }).length, 8);
});
