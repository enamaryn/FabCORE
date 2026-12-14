// MVP-08.4 · Web Push : notifications sur le téléphone ou l'ordinateur, navigateur fermé compris (PWA installée sur iPhone).
// Chiffrement RFC 8291 (aes128gcm) et identification VAPID RFC 8292 avec node:crypto, sans dépendance.
// Clés et abonnements dans `push/` du dossier de données (sauvegardés). Jamais d'adresse d'abonnement dans les journaux.
import { createECDH, createHash, createPrivateKey, generateKeyPairSync, hkdfSync, randomBytes, sign, createCipheriv } from 'node:crypto';
import type { JsonWebKey } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Role } from './access.ts';

export interface PushOwner { username: string; federated?: boolean; role?: Role }
export interface PushSubscriptionInput { endpoint: string; keys: { p256dh: string; auth: string } }
interface StoredSubscription extends PushSubscriptionInput { id: string; owner: PushOwner; createdAt: string }
export interface PushDevice { id: string; service: string; createdAt: string }
export interface PushPayload { title: string; body: string; url: string; tag?: string }
export type PushFetch = (url: string, init: { method: string; headers: Record<string, string>; body: Uint8Array; signal?: AbortSignal }) => Promise<{ status: number }>;

/**
 * Services de notification des navigateurs acceptés : le serveur n'envoie qu'à eux, jamais à une adresse du réseau local
 * (une adresse d'abonnement est fournie par le navigateur, donc par le client).
 */
const services = ['fcm.googleapis.com', 'android.googleapis.com', 'push.services.mozilla.com', 'push.apple.com', 'notify.windows.com'];
const perAccount = 10, total = 500, recordSize = 4096;
const b64 = (data: Uint8Array) => Buffer.from(data).toString('base64url');
const unb64 = (text: string) => Buffer.from(text, 'base64url');

/** Service reconnu de l'adresse d'abonnement (`null` si refusée). */
export function pushService(endpoint: string): string | null {
  let url: URL;
  try { url = new URL(endpoint); } catch { return null; }
  if (url.protocol !== 'https:' || url.username || url.password || url.port || endpoint.length > 1024) return null;
  const host = url.hostname.toLowerCase();
  return services.find(service => host === service || host.endsWith('.' + service)) ?? null;
}

/** Abonnement reçu du navigateur : adresse d'un service connu, clé publique P-256 non compressée, secret de 16 octets. */
export function pushSubscription(input: unknown): PushSubscriptionInput | null {
  if (typeof input !== 'object' || input === null) return null;
  const { endpoint, keys } = input as Record<string, unknown>;
  if (typeof endpoint !== 'string' || !pushService(endpoint) || typeof keys !== 'object' || keys === null) return null;
  const { p256dh, auth } = keys as Record<string, unknown>;
  if (typeof p256dh !== 'string' || typeof auth !== 'string' || !/^[\w-]+={0,2}$/.test(p256dh) || !/^[\w-]+={0,2}$/.test(auth)) return null;
  const key = unb64(p256dh), secret = unb64(auth);
  if (key.length !== 65 || key[0] !== 4 || secret.length !== 16) return null;
  return { endpoint, keys: { p256dh: b64(key), auth: b64(secret) } };
}

/** Message chiffré aes128gcm pour un abonnement (RFC 8291, un seul enregistrement). */
export function encryptPush(payload: Uint8Array, subscription: PushSubscriptionInput, salt = randomBytes(16)): Buffer {
  if (payload.length > recordSize - 17) throw new Error('push-payload-too-large');
  const clientKey = unb64(subscription.keys.p256dh), authSecret = unb64(subscription.keys.auth);
  const server = createECDH('prime256v1');
  server.generateKeys();
  const serverKey = server.getPublicKey();
  const shared = server.computeSecret(clientKey);
  const ikm = Buffer.from(hkdfSync('sha256', shared, authSecret, Buffer.concat([Buffer.from('WebPush: info\0'), clientKey, serverKey]), 32));
  const key = Buffer.from(hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16));
  const nonce = Buffer.from(hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12));
  const cipher = createCipheriv('aes-128-gcm', key, nonce);
  const body = Buffer.concat([cipher.update(Buffer.concat([payload, Buffer.from([2])])), cipher.final(), cipher.getAuthTag()]);
  const header = Buffer.alloc(21);
  salt.copy(header, 0);
  header.writeUInt32BE(recordSize, 16);
  header[20] = serverKey.length;
  return Buffer.concat([header, serverKey, body]);
}

export function createWebPush({ directory, fetch = globalThis.fetch as unknown as PushFetch, subject = 'mailto:fabcore@localhost', now = () => new Date() }: { directory?: string | undefined; fetch?: PushFetch; subject?: string; now?: () => Date } = {}) {
  const base = directory ? join(directory, 'push') : null;
  const keyPath = base ? join(base, 'vapid.json') : null;
  const listPath = base ? join(base, 'subscriptions.json') : null;
  const write = (file: string | null, value: unknown) => {
    if (!file || !base) return;
    mkdirSync(base, { recursive: true, mode: 0o700 });
    writeFileSync(file + '.tmp', JSON.stringify(value), { mode: 0o600 });
    renameSync(file + '.tmp', file);
  };
  const read = (file: string | null) => { if (!file) return null; try { return JSON.parse(readFileSync(file, 'utf8')) as unknown; } catch { return null; } };

  // Clés VAPID : créées une fois et conservées ; les changer invaliderait tous les abonnements.
  let jwk = read(keyPath) as { kty?: string; crv?: string; x?: string; y?: string; d?: string } | null;
  if (!jwk || jwk.kty !== 'EC' || jwk.crv !== 'P-256' || !jwk.x || !jwk.y || !jwk.d) {
    jwk = generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ format: 'jwk' }) as typeof jwk;
    write(keyPath, jwk);
  }
  const privateKey = createPrivateKey({ key: jwk as JsonWebKey, format: 'jwk' });
  const publicKey = b64(Buffer.concat([Buffer.from([4]), unb64(jwk!.x!), unb64(jwk!.y!)]));

  let subscriptions: StoredSubscription[] = [];
  const stored = read(listPath);
  if (Array.isArray(stored)) for (const item of stored as StoredSubscription[]) {
    const valid = pushSubscription(item);
    if (valid && typeof item.id === 'string' && typeof item.owner?.username === 'string' && typeof item.createdAt === 'string') subscriptions.push({ ...valid, id: item.id, owner: item.owner, createdAt: item.createdAt });
  }
  const save = (next: StoredSubscription[]) => { write(listPath, next); subscriptions = next; };
  const devices = (username: string): PushDevice[] => subscriptions.filter(item => item.owner.username === username)
    .map(item => ({ id: item.id, service: pushService(item.endpoint)!, createdAt: item.createdAt }));
  const idOf = (endpoint: string) => createHash('sha256').update(endpoint).digest('base64url').slice(0, 16);

  function authorization(endpoint: string) {
    const segment = (value: unknown) => b64(Buffer.from(JSON.stringify(value)));
    const unsigned = `${segment({ typ: 'JWT', alg: 'ES256' })}.${segment({ aud: new URL(endpoint).origin, exp: Math.floor(now().getTime() / 1000) + 12 * 3600, sub: subject })}`;
    const signature = sign('sha256', Buffer.from(unsigned), { key: privateKey, dsaEncoding: 'ieee-p1363' });
    return `vapid t=${unsigned}.${b64(signature)}, k=${publicKey}`;
  }

  return {
    publicKey: () => publicKey,
    devices,
    /** Comptes ayant au moins un appareil abonné. */
    owners: (): PushOwner[] => [...new Map(subscriptions.map(item => [item.owner.username, item.owner])).values()],
    /** Enregistre l'appareil (le plus ancien remplacé au-delà de 10 par compte) ; rôle Pocket ID relu à chaque visite. */
    subscribe(owner: PushOwner, input: PushSubscriptionInput) {
      const others = subscriptions.filter(item => item.endpoint !== input.endpoint);
      const mine = others.filter(item => item.owner.username === owner.username);
      const dropped = new Set(mine.slice(0, Math.max(0, mine.length - perAccount + 1)).map(item => item.id));
      const next = [...others.filter(item => !dropped.has(item.id)), { ...input, id: idOf(input.endpoint), owner, createdAt: now().toISOString() }];
      if (next.length > total) throw new Error('push-limit');
      save(next);
      return devices(owner.username);
    },
    refresh(owner: PushOwner) {
      if (!subscriptions.some(item => item.owner.username === owner.username && (item.owner.role !== owner.role || item.owner.federated !== owner.federated))) return;
      save(subscriptions.map(item => item.owner.username === owner.username ? { ...item, owner } : item));
    },
    /** Retire un appareil du compte, par adresse (navigateur) ou par identifiant (liste). */
    unsubscribe(username: string, { endpoint, id }: { endpoint?: string; id?: string }) {
      const next = subscriptions.filter(item => !(item.owner.username === username && (item.endpoint === endpoint || item.id === id)));
      if (next.length !== subscriptions.length) save(next);
      return devices(username);
    },
    /** Envoie à tous les appareils du compte ; un abonnement expiré (404/410) est retiré. Nombre d'appareils joints. */
    async send(username: string, payload: PushPayload, urgency: 'normal' | 'high' = 'normal'): Promise<{ sent: number; failed: number }> {
      const targets = subscriptions.filter(item => item.owner.username === username);
      const body = Buffer.from(JSON.stringify(payload).slice(0, 3000));
      const gone = new Set<string>();
      const results = await Promise.all(targets.map(async item => {
        try {
          const response = await fetch(item.endpoint, {
            method: 'POST', body: encryptPush(body, item), signal: AbortSignal.timeout(10_000),
            headers: { Authorization: authorization(item.endpoint), TTL: '86400', Urgency: urgency, 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream' },
          });
          if (response.status === 404 || response.status === 410) gone.add(item.id);
          return response.status >= 200 && response.status < 300;
        } catch { return false; }
      }));
      if (gone.size) { try { save(subscriptions.filter(item => !gone.has(item.id))); } catch { /* nouvel essai au prochain envoi */ } }
      const sent = results.filter(Boolean).length;
      return { sent, failed: results.length - sent };
    },
  };
}
export type WebPush = ReturnType<typeof createWebPush>;
