// MVP-04.5 · journal d'audit des opérations sensibles : chaque écriture de l'API (connexion, comptes, droits,
// réglages, commandes machine, fichiers) avec son auteur, sa cible et son issue. Fichier JSON Lines en ajout seul
// dans `audit/` du dossier de données (inclus dans les sauvegardes), rotation 2 Mio × 4. Jamais de mot de passe,
// de secret ni de corps de requête : seulement des champs choisis et bornés.
import { appendFileSync, mkdirSync, readFileSync, renameSync, statSync } from 'node:fs';
import { join } from 'node:path';

export type AuditOutcome = 'ok' | 'refused' | 'failed';
export interface AuditEntry {
  at: string;
  /** Compte à l'origine ; `null` sans session (connexion, invitation). */
  actor: string | null;
  role: string | null;
  /** Action stable, par exemple `POST /api/machines/:id/command`. */
  action: string;
  status: number;
  outcome: AuditOutcome;
  /** Compte ou identifiant visé (connexion, invitation, droits). */
  subject?: string;
  machine?: string;
  /** Précision bornée : type de commande, nom de fichier, mode… */
  detail?: string;
  requestId?: string;
}
export interface AuditQuery { limit?: number; actor?: string; machine?: string; outcome?: AuditOutcome; text?: string }

const maxBytes = 2 * 1024 * 1024, files = 4, memory = 2000;
const clip = (value: unknown, max: number) => typeof value === 'string' && value.trim() ? value.trim().slice(0, max).replace(/[\r\n\t]+/g, ' ') : undefined;

export const outcomeOf = (status: number): AuditOutcome => status < 400 ? 'ok' : status === 401 || status === 403 || status === 429 ? 'refused' : 'failed';

export function createAuditLog({ directory, now = () => new Date() }: { directory?: string | undefined; now?: () => Date } = {}) {
  const base = directory ? join(directory, 'audit') : null;
  const path = base ? join(base, 'audit.log') : null;
  const recent: AuditEntry[] = [];
  let failed = false;
  function rotate() {
    if (!path) return;
    try { if (statSync(path).size < maxBytes) return; } catch { return; }
    for (let index = files - 1; index >= 1; index--) {
      try { renameSync(index === 1 ? path : `${path}.${index - 1}`, `${path}.${index}`); } catch { /* fichier absent */ }
    }
  }
  return {
    record(input: Omit<AuditEntry, 'at' | 'outcome'> & { outcome?: AuditOutcome }) {
      const entry: AuditEntry = {
        at: now().toISOString(), actor: clip(input.actor, 128) ?? null, role: clip(input.role, 16) ?? null, action: clip(input.action, 120) ?? 'unknown',
        status: input.status, outcome: input.outcome ?? outcomeOf(input.status),
        ...(clip(input.subject, 128) ? { subject: clip(input.subject, 128)! } : {}), ...(clip(input.machine, 64) ? { machine: clip(input.machine, 64)! } : {}),
        ...(clip(input.detail, 160) ? { detail: clip(input.detail, 160)! } : {}), ...(clip(input.requestId, 64) ? { requestId: clip(input.requestId, 64)! } : {}),
      };
      recent.unshift(entry);
      if (recent.length > memory) recent.pop();
      if (!path || !base) return entry;
      try {
        mkdirSync(base, { recursive: true, mode: 0o700 });
        rotate();
        appendFileSync(path, JSON.stringify(entry) + '\n', { mode: 0o600 });
        failed = false;
      } catch { failed = true; }
      return entry;
    },
    /** Entrées les plus récentes d'abord, filtrées ; lit les fichiers tournés si besoin. */
    read(query: AuditQuery = {}): { entries: AuditEntry[]; storage: 'file' | 'memory' | 'unavailable' } {
      const limit = Math.min(Math.max(Math.trunc(query.limit ?? 200), 1), 1000);
      const text = query.text?.toLowerCase();
      const keep = (entry: AuditEntry) => (!query.actor || entry.actor === query.actor || entry.subject === query.actor) &&
        (!query.machine || entry.machine === query.machine) && (!query.outcome || entry.outcome === query.outcome) &&
        (!text || [entry.action, entry.detail, entry.subject, entry.actor].some(value => value?.toLowerCase().includes(text)));
      if (!path) return { entries: recent.filter(keep).slice(0, limit), storage: 'memory' };
      const entries: AuditEntry[] = [];
      for (let index = 0; index < files && entries.length < limit; index++) {
        let content: string;
        try { content = readFileSync(index ? `${path}.${index}` : path, 'utf8'); } catch { continue; }
        const lines = content.split('\n');
        for (let line = lines.length - 1; line >= 0 && entries.length < limit; line--) {
          if (!lines[line]) continue;
          try { const entry = JSON.parse(lines[line]!) as AuditEntry; if (keep(entry)) entries.push(entry); } catch { /* ligne tronquée */ }
        }
      }
      return { entries, storage: failed ? 'unavailable' : 'file' };
    },
  };
}
export type AuditLog = ReturnType<typeof createAuditLog>;
