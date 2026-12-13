import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Secret, TOTP } from 'otpauth';
import { ServiceError } from './errors.ts';
import type { FabCoreState, StateStore } from './state-store.ts';

type LocalSession = { username: string };
type Challenge = { otp: TOTP; expires: number; attempts: number };

export function createTotpEnrollment(directory: string, store: StateStore, persist: (state: FabCoreState) => Promise<void>, now = Date.now) {
  const path = join(directory, 'totp.key');
  const pending = new WeakMap<LocalSession, Challenge>();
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
  return {
    active: (name: string) => Boolean(find(name)),
    any: () => records().length > 0,
    begin(session: LocalSession) {
      if (find(session.username)) throw new ServiceError(409, 'totp-active');
      const otp = new TOTP({ issuer: 'FabCore', label: session.username, secret: new Secret({ size: 20 }) });
      const expires = now() + 300_000;
      pending.set(session, { otp, expires, attempts: 0 });
      return { uri: otp.toString(), expires };
    },
    cancel(session: LocalSession) { pending.delete(session); },
    async confirm(session: LocalSession, code: unknown) {
      const name = session.username;
      if (find(name)) throw new ServiceError(409, 'totp-active');
      const challenge = pending.get(session);
      if (!challenge || challenge.expires <= now()) {
        pending.delete(session);
        throw new ServiceError(410, 'expired');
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
        await persist({ ...store.state, totpEnrollments: [...records(), { username: name, sealed, counter }] });
      } catch {
        throw new ServiceError(503, 'storage-unavailable');
      }
    },
    verify(name: string, code: unknown) {
      const entry = find(name);
      if (!entry) return false;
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
