// Jeton d'installation renouvelé hors du service (MVP-03.2, `fabcore setup-token rotate`).
// Le fichier ne contient que l'empreinte SHA-256 et l'échéance : le jeton en clair n'est affiché qu'au terminal
// qui l'a demandé. Le service relit ce fichier à chaque contrôle ; le dernier jeton émis remplace les précédents.
import { randomBytes } from 'node:crypto';
import { readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { digest, type Activation } from './accounts.ts';

export const setupTokenFile = 'setup-token.json';
export const setupTokenAge = 15 * 60 * 1000;

/** Émet un jeton (192 bits), écrit son empreinte en 0600 et le renvoie en clair une seule fois. */
export function issueSetupToken(directory: string, { now = Date.now(), age = setupTokenAge } = {}) {
  const token = randomBytes(24).toString('base64url');
  const expires = now + age;
  const file = join(directory, setupTokenFile);
  const temp = `${file}.${randomBytes(6).toString('hex')}.tmp`;
  try {
    writeFileSync(temp, JSON.stringify({ hash: digest(token).toString('hex'), expires }), { mode: 0o600, flag: 'wx' });
    renameSync(temp, file);
  } finally { rmSync(temp, { force: true }); }
  return { token, expires, file };
}

/**
 * Jeton renouvelé en vigueur : `undefined` sans fichier (le jeton du démarrage s'applique) ;
 * fichier illisible ou altéré : jeton expiré, jamais de retour silencieux à un jeton précédent.
 */
export function readSetupToken(directory: string): Activation | undefined {
  let raw: string;
  try { raw = readFileSync(join(directory, setupTokenFile), 'utf8'); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    return null;
  }
  try {
    const { hash, expires } = JSON.parse(raw) as { hash?: unknown; expires?: unknown };
    if (typeof hash !== 'string' || !/^[0-9a-f]{64}$/.test(hash) || typeof expires !== 'number' || !Number.isFinite(expires)) return null;
    return { hash: Buffer.from(hash, 'hex'), expires };
  } catch { return null; }
}

export function clearSetupToken(directory: string) {
  rmSync(join(directory, setupTokenFile), { force: true });
}
