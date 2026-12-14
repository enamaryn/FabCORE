// MVP-04.3 · réglages Pocket ID (OIDC) saisis dans l'assistant d'administration. Le secret du client est chiffré
// (AES-256-GCM) avec `oidc.key`, fichier privé du dossier de données : une copie de la base seule ne le révèle pas.
// Les variables FABCORE_OIDC_* restent prioritaires ; ce service ne sert que lorsqu'elles sont absentes.
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ServiceError } from './errors.ts';
import type { FabCoreState, StateStore } from './state-store.ts';

export interface OidcSettings { issuer: string; clientId: string; clientSecret: string; adminGroup?: string; operatorGroup?: string; observerGroup?: string }
export interface StoredOidcSettings { issuer: string; clientId: string; sealedSecret: string; adminGroup?: string; operatorGroup?: string; observerGroup?: string }
/** Compte Pocket ID associé à l'administrateur local, par émetteur et identifiant stable (`sub`). */
export interface OidcAdminLink { issuer: string; subject: string }

const text = (value: unknown, max: number) => typeof value === 'string' && value.trim().length <= max ? value.trim() : null;
const groupFields = ['adminGroup', 'operatorGroup', 'observerGroup'] as const;

export function createOidcSettings(directory: string | undefined, store: StateStore, persist: (state: FabCoreState) => Promise<void>) {
  const path = directory ? join(directory, 'oidc.key') : null;
  function key(create: boolean) {
    if (!path) throw new ServiceError(503, 'storage-unavailable');
    try {
      const bytes = readFileSync(path);
      if (bytes.length !== 32) throw new Error();
      return bytes;
    } catch (error) {
      if (!create || (error as NodeJS.ErrnoException).code !== 'ENOENT') throw new ServiceError(503, 'storage-unavailable');
      const bytes = randomBytes(32);
      writeFileSync(path, bytes, { mode: 0o600, flag: 'wx', flush: true });
      return bytes;
    }
  }
  function seal(secret: string) {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key(true), iv);
    cipher.setAAD(Buffer.from('fabcore-oidc'));
    return Buffer.concat([iv, cipher.update(secret), cipher.final(), cipher.getAuthTag()]).toString('base64');
  }
  function open(sealed: string) {
    const bytes = Buffer.from(sealed, 'base64');
    const decipher = createDecipheriv('aes-256-gcm', key(false), bytes.subarray(0, 12));
    decipher.setAAD(Buffer.from('fabcore-oidc'));
    decipher.setAuthTag(bytes.subarray(-16));
    return Buffer.concat([decipher.update(bytes.subarray(12, -16)), decipher.final()]).toString();
  }

  return {
    /** Réglages enregistrés, secret déchiffré ; `null` si absents ou illisibles (clé perdue). */
    read(): OidcSettings | null {
      const stored = store.state.oidcSettings;
      if (!stored) return null;
      try {
        const { sealedSecret, ...rest } = stored;
        return { ...rest, clientSecret: open(sealedSecret) };
      } catch { return null; }
    },
    /** Champs reçus de l'assistant ; secret vide : celui déjà enregistré. Le contrôle HTTPS et des groupes reste au client OIDC. */
    candidate(data: Record<string, unknown>): OidcSettings {
      const issuer = text(data.issuer, 300), clientId = text(data.clientId, 200);
      const secret = typeof data.clientSecret === 'string' && data.clientSecret.length <= 500 ? data.clientSecret : null;
      if (!issuer || !clientId || secret === null) throw new ServiceError(400, 'invalid');
      const groups: Partial<Record<typeof groupFields[number], string>> = {};
      for (const field of groupFields) {
        const value = data[field] === undefined ? '' : text(data[field], 100);
        if (value === null) throw new ServiceError(400, 'invalid');
        if (value) groups[field] = value;
      }
      const clientSecret = secret || this.read()?.clientSecret || '';
      if (!clientSecret) throw new ServiceError(400, 'oidc-secret');
      return { issuer, clientId, clientSecret, ...groups };
    },
    async save(settings: OidcSettings) {
      const { clientSecret, ...rest } = settings;
      await persist({ ...store.state, oidcSettings: { ...rest, sealedSecret: seal(clientSecret) } });
    },
    async clear() {
      const { oidcSettings: _removed, ...rest } = store.state;
      await persist(rest as FabCoreState);
    },
  };
}
