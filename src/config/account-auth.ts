import { readFileSync, statSync } from 'node:fs';
import { timingSafeEqual } from 'node:crypto';
import { TOTP } from 'otpauth';
import { digest } from '../application/accounts.ts';

// Règles réservées à l'exploitant. Aucun secret ni identifiant ne part dans la session publique.
export function loadAccountAuth(file?: string, recoveryCode?: string) {
  const policies = new Map<string, 'oidc' | TOTP>();
  const last = new Map<string, number>();
  if (file !== undefined) {
    try {
      const info = statSync(file);
      if (!info.isFile() || (info.mode & 0o077) || info.size > 65536) throw new Error();
      const entries = JSON.parse(readFileSync(file, 'utf8'));
      if (!entries || typeof entries !== 'object' || Array.isArray(entries)) throw new Error();
      for (const [name, rule] of Object.entries(entries)) {
        if (name.trim() !== name || !name || name.length > 40) throw new Error();
        if (rule === 'oidc') policies.set(name, rule);
        else if (rule && typeof rule === 'object' && Object.keys(rule).length === 1 && 'totp' in rule &&
                 typeof rule.totp === 'string' && /^[A-Z2-7]{32}$/.test(rule.totp)) {
          policies.set(name, new TOTP({ secret: rule.totp, period: 30, digits: 6, algorithm: 'SHA1' }));
        } else throw new Error();
      }
    } catch { throw new Error('FABCORE_ACCOUNT_AUTH_FILE invalide ou non privé'); }
  }
  if (recoveryCode !== undefined && !/^[a-zA-Z0-9_-]{32,128}$/.test(recoveryCode)) throw new Error('FABCORE_RECOVERY_CODE invalide');
  let recovery = recoveryCode && digest(recoveryCode);
  return {
    recovery: Boolean(recovery),
    totp: [...policies.values()].some(rule => rule instanceof TOTP),
    oidc: [...policies.values()].includes('oidc'),
    method(name: string) {
      const rule = policies.get(name);
      return rule instanceof TOTP ? 'totp' : rule ?? 'password';
    },
    verify(name: string, value: unknown, now = Date.now()) {
      const rule = policies.get(name);
      if (rule === 'oidc') return false;
      if (!rule) return true;
      if (typeof value !== 'string' || !/^\d{6}$/.test(value)) return false;
      const delta = rule.validate({ token: value, timestamp: now, window: 1 });
      if (delta === null) return false;
      const counter = rule.counter({ timestamp: now }) + delta;
      if (counter <= (last.get(name) ?? -1)) return false;
      last.set(name, counter);
      return true;
    },
    recover(value: unknown) {
      if (!recovery || typeof value !== 'string' || !timingSafeEqual(digest(value), recovery)) return false;
      recovery = undefined;
      return true;
    },
  };
}
