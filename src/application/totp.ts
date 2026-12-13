import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Secret, TOTP } from 'otpauth';
import { ServiceError } from './errors.ts';
import type { FabCoreState, StateStore } from './state-store.ts';

type LocalSession = { username: string };
type Challenge = { previous: string | undefined; otp: TOTP; expires: number; attempts: number };
type Enrollment = NonNullable<FabCoreState['totpEnrollments']>[number];

/** Nombre de codes de récupération émis à l'activation, au remplacement ou à la régénération. */
export const RECOVERY_CODE_COUNT = 10;
// Base32 de Crockford : sans I, L, O ni U, lecture tolérante (o→0, i/l→1). 12 caractères ≈ 60 bits.
const ALPHABET = '0123456789abcdefghjkmnpqrstvwxyz';
const normalize = (code: unknown) => typeof code === 'string'
  ? code.toLowerCase().replace(/[\s-]/g, '').replace(/o/g, '0').replace(/[il]/g, '1')
  : '';
function recoveryCode() {
  const raw = [...randomBytes(12)].map(byte => ALPHABET[byte & 31]).join('');
  return raw.match(/.{4}/g)!.join('-');
}

export function createTotpEnrollment(directory: string, store: StateStore, persist: (state: FabCoreState) => Promise<void>, now = Date.now) {
  const path = join(directory, 'totp.key');
  const pending = new WeakMap<LocalSession, Challenge>();
  // Le magasin PostgreSQL peut exposer un instantané avant la fin de la transaction.
  const changing = new Set<string>();
  const last = new Map<string, number>();
  const records = () => store.state.totpEnrollments ?? [];
  const find = (name: string) => records().find(entry => entry.username === name);
  function key(create: boolean) {
    try {
      const bytes = readFileSync(path);
      if (bytes.length !== 32) throw new Error();
      return bytes;
    } catch (error) {
      if (!create || records().length || (error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      const bytes = randomBytes(32);
      writeFileSync(path, bytes, { mode: 0o600, flag: 'wx', flush: true });
      return bytes;
    }
  }
  function validate(otp: TOTP, token: unknown) {
    if (typeof token !== 'string' || !/^\d{6}$/.test(token)) return null;
    const timestamp = now();
    const delta = otp.validate({ token, timestamp, window: 1 });
    return delta === null ? null : otp.counter({ timestamp }) + delta;
  }
  // Empreinte HMAC liée au compte et à totp.key : une copie de la base seule ne permet pas de tester les codes hors ligne.
  const fingerprint = (name: string, code: string, secret = key(false)) =>
    createHmac('sha256', secret).update(name + '\0' + code).digest('base64url');
  function issue(name: string) {
    const secret = key(true);
    const codes = Array.from({ length: RECOVERY_CODE_COUNT }, recoveryCode);
    return { codes, hashes: codes.map(code => fingerprint(name, normalize(code), secret)) };
  }
  function matching(entry: Enrollment, code: string) {
    const expected = Buffer.from(fingerprint(entry.username, code));
    return (entry.recovery ?? []).findIndex(hash => {
      const candidate = Buffer.from(hash);
      return candidate.length === expected.length && timingSafeEqual(candidate, expected);
    });
  }
  // Remplace l'entrée du compte en conservant le dernier compteur TOTP utilisé (anti-rejeu).
  const update = (name: string, change: Partial<Enrollment>) => save(name, records().map(entry =>
    entry.username === name ? { ...entry, counter: Math.max(entry.counter, last.get(name) ?? entry.counter), ...change } : entry));
  async function save(name: string, next: NonNullable<FabCoreState['totpEnrollments']>) {
    if (changing.has(name)) throw new ServiceError(409, 'totp-changed');
    changing.add(name);
    try {
      await persist({ ...store.state, totpEnrollments: next });
      last.delete(name);
    } catch {
      throw new ServiceError(503, 'storage-unavailable');
    } finally { changing.delete(name); }
  }
  return {
    active: (name: string) => changing.has(name) || Boolean(find(name)),
    /** Codes de récupération restants, ou null sans 2FA personnel actif. */
    remaining(name: string) {
      const entry = find(name);
      return entry ? entry.recovery?.length ?? 0 : null;
    },
    any: () => records().length > 0,
    async begin(session: LocalSession, replaceCode?: string) {
      if (changing.has(session.username)) throw new ServiceError(409, 'totp-changed');
      if (replaceCode !== undefined) {
        if (!await this.verify(session.username, replaceCode)) throw new ServiceError(400, 'totp-code');
      } else if (find(session.username)) throw new ServiceError(409, 'totp-active');
      const previous = find(session.username)?.sealed;
      const otp = new TOTP({ issuer: 'FabCore', label: session.username, secret: new Secret({ size: 20 }) });
      const expires = now() + 300_000;
      pending.set(session, { previous, otp, expires, attempts: 0 });
      return { uri: otp.toString(), expires };
    },
    cancel(session: LocalSession) { pending.delete(session); },
    async disable(session: LocalSession, code: unknown) {
      if (!await this.verify(session.username, code)) throw new ServiceError(400, 'totp-code');
      pending.delete(session);
      await save(session.username, records().filter(entry => entry.username !== session.username));
    },
    /** Remplace tous les codes de récupération ; les nouveaux codes ne sont renvoyés qu'une fois. */
    async regenerate(session: LocalSession, code: unknown) {
      const name = session.username;
      if (!await this.verify(name, code)) throw new ServiceError(400, 'totp-code');
      if (!find(name)) throw new ServiceError(409, 'totp-changed');
      let issued;
      try { issued = issue(name); } catch { throw new ServiceError(503, 'storage-unavailable'); }
      await update(name, { recovery: issued.hashes });
      return issued.codes;
    },
    async confirm(session: LocalSession, code: unknown) {
      const name = session.username;
      const challenge = pending.get(session);
      if (!challenge || challenge.expires <= now()) {
        pending.delete(session);
        throw new ServiceError(410, 'expired');
      }
      if (changing.has(name) || challenge.previous !== find(name)?.sealed) {
        pending.delete(session);
        throw new ServiceError(409, 'totp-changed');
      }
      const counter = validate(challenge.otp, code);
      if (counter === null) {
        if (++challenge.attempts >= 5) {
          pending.delete(session);
          throw new ServiceError(410, 'expired');
        }
        throw new ServiceError(400, 'totp-code');
      }
      pending.delete(session);
      try {
        const iv = randomBytes(12);
        const cipher = createCipheriv('aes-256-gcm', key(true), iv);
        cipher.setAAD(Buffer.from(name));
        const sealed = Buffer.concat([iv, cipher.update(challenge.otp.secret.base32), cipher.final(), cipher.getAuthTag()]).toString('base64');
        const { codes, hashes } = issue(name);
        await save(name, [...records().filter(entry => entry.username !== name), { username: name, sealed, counter, recovery: hashes }]);
        return codes;
      } catch {
        throw new ServiceError(503, 'storage-unavailable');
      }
    },
    /**
     * Code TOTP à six chiffres, ou code de récupération consommé durablement avant de répondre.
     * Un code de récupération dont l'effacement échoue n'ouvre rien (409 ou 503).
     */
    async verify(name: string, code: unknown) {
      const entry = find(name);
      if (!entry || changing.has(name)) return false;
      if (typeof code === 'string' && !/^\d{6}$/.test(code)) {
        const value = normalize(code);
        if (value.length !== 12 || [...value].some(char => !ALPHABET.includes(char))) return false;
        let index;
        try { index = matching(entry, value); } catch { return false; }
        if (index < 0) return false;
        await update(name, { recovery: entry.recovery!.filter((_, position) => position !== index) });
        return true;
      }
      try {
        const bytes = Buffer.from(entry.sealed, 'base64');
        const cipher = createDecipheriv('aes-256-gcm', key(false), bytes.subarray(0, 12));
        cipher.setAAD(Buffer.from(name));
        cipher.setAuthTag(bytes.subarray(-16));
        const secret = Buffer.concat([cipher.update(bytes.subarray(12, -16)), cipher.final()]).toString();
        const counter = validate(new TOTP({ secret }), code);
        if (counter === null || counter <= (last.get(name) ?? entry.counter)) return false;
        last.set(name, counter);
        return true;
      } catch { return false; }
    },
  };
}
