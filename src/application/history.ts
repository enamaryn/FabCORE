// MVP-09.1 · historique persistant des fabrications et des événements, filtrable.
// Alimenté par la boucle serveur des alertes (relevé toutes les 15 s, sans navigateur ouvert) et par les commandes
// acceptées du journal d'audit. Fichier JSON Lines en ajout seul dans `history/` du dossier de données (inclus dans
// les sauvegardes), rotation 4 Mio × 5 ; fabrications en cours dans `history/running.json` pour survivre à un
// redémarrage. Lecture seule : aucune commande machine, aucun secret, noms de fichiers bornés.
import { randomUUID } from 'node:crypto';
import { appendFileSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AlertKind } from './alerts.ts';

/**
 * Issue d'une fabrication :
 * - `finished` : la machine a signalé la fin ;
 * - `failed` : passage en erreur ;
 * - `cancelled` : retour à « disponible » depuis l'impression ou la pause, sans fin signalée (arrêt) ;
 * - `interrupted` : retrouvée disponible après une coupure ou un redémarrage de FabCore, issue réelle inconnue ;
 * - `running` : en cours (lecture seulement, jamais écrite dans le journal).
 */
export type JobOutcome = 'running' | 'finished' | 'failed' | 'cancelled' | 'interrupted';
export interface HistoryJob {
  type: 'job';
  id: string;
  /** Fin pour une fabrication terminée, début pour une fabrication en cours : clé de tri. */
  at: string;
  machineId: string;
  /** Nom de la machine au moment de la fabrication. */
  name: string;
  file: string | null;
  startedAt: string;
  endedAt: string | null;
  /** Durée en secondes, pauses comprises ; `null` en cours. */
  durationS: number | null;
  outcome: JobOutcome;
  /** Dernière progression connue (0–100). */
  progress: number | null;
  /** Fabrication déjà en cours quand FabCore l'a vue pour la première fois : début approximatif. */
  approximate?: boolean;
}
export type EventKind = 'status' | 'alert' | 'command';
export interface HistoryEvent {
  type: 'event';
  id: string;
  at: string;
  machineId: string;
  name: string;
  kind: EventKind;
  /** `status` : nouvel état et état précédent. */
  status?: string;
  from?: string;
  /** `alert` : type d'alerte automatique. */
  alert?: AlertKind;
  /** `command` : action acceptée (pause, reprise, arrêt, lancement, urgence…) et son auteur. */
  command?: string;
  actor?: string;
  file?: string | null;
}
export type HistoryEntry = HistoryJob | HistoryEvent;
export interface HistoryQuery {
  type?: 'job' | 'event';
  machine?: string;
  /** Machines visibles du compte ; `null` : tout le parc. */
  scope?: ReadonlySet<string> | null;
  from?: string;
  to?: string;
  outcome?: JobOutcome;
  kind?: EventKind;
  /** Recherche dans le nom de fichier, de machine, l'auteur. */
  text?: string;
  /** Entrées strictement antérieures (pagination). */
  before?: string;
  limit?: number;
}
export type HistoryStorage = 'file' | 'memory' | 'unavailable';

const maxBytes = 4 * 1024 * 1024, files = 5, memory = 2000;
const shown = ['ready', 'printing', 'paused', 'done', 'error'];
const clip = (value: unknown, max: number) => typeof value === 'string' && value.trim() ? value.trim().slice(0, max).replace(/[\r\n\t]+/g, ' ') : null;
const progressOf = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? Math.min(100, Math.max(0, Math.round(value))) : null;
type Machine = { id: string; name?: unknown };

export function createHistory({ directory, now = () => new Date() }: { directory?: string | undefined; now?: () => Date } = {}) {
  const base = directory ? join(directory, 'history') : null;
  const path = base ? join(base, 'history.log') : null;
  const runningPath = base ? join(base, 'running.json') : null;
  const recent: HistoryEntry[] = [];
  let failed = false;
  const running = new Map<string, HistoryJob>();
  if (runningPath) {
    try {
      const saved = JSON.parse(readFileSync(runningPath, 'utf8')) as { jobs?: HistoryJob[] };
      for (const job of saved.jobs ?? []) if (job?.type === 'job' && typeof job.machineId === 'string') running.set(job.machineId, job);
    } catch { /* aucun fichier : rien en cours */ }
  }

  function ensure() { if (base) mkdirSync(base, { recursive: true, mode: 0o700 }); }
  function saveRunning() {
    if (!runningPath) return;
    try { ensure(); writeFileSync(runningPath, JSON.stringify({ v: 1, jobs: [...running.values()] }), { mode: 0o600 }); } catch { failed = true; }
  }
  function rotate() {
    if (!path) return;
    try { if (statSync(path).size < maxBytes) return; } catch { return; }
    for (let index = files - 1; index >= 1; index--) {
      try { renameSync(index === 1 ? path : `${path}.${index - 1}`, `${path}.${index}`); } catch { /* fichier absent */ }
    }
  }
  function append(entry: HistoryEntry) {
    recent.unshift(entry);
    if (recent.length > memory) recent.pop();
    if (!path) return entry;
    try { ensure(); rotate(); appendFileSync(path, JSON.stringify(entry) + '\n', { mode: 0o600 }); failed = false; } catch { failed = true; }
    return entry;
  }
  const nameOf = (machine: Machine) => clip(machine.name, 120) ?? machine.id;
  function event(machine: Machine, fields: Omit<HistoryEvent, 'type' | 'id' | 'at' | 'machineId' | 'name'>, at = now()) {
    return append({ type: 'event', id: randomUUID(), at: at.toISOString(), machineId: machine.id, name: nameOf(machine), ...fields });
  }
  function close(machineId: string, outcome: Exclude<JobOutcome, 'running'>) {
    const job = running.get(machineId);
    if (!job) return null;
    running.delete(machineId);
    saveRunning();
    const end = now();
    const started = Date.parse(job.startedAt);
    return append({ ...job, at: end.toISOString(), endedAt: end.toISOString(), outcome,
      durationS: Number.isFinite(started) ? Math.max(0, Math.round((end.getTime() - started) / 1000)) : null });
  }

  return {
    /**
     * Relevé de la boucle d'alertes. `previous` : état au relevé précédent (`undefined` au premier, après un démarrage
     * ou un ajout). Les coupures sont tracées par les alertes hors ligne / retour, pas à chaque relevé manqué.
     */
    observe(machine: Machine, previous: string | undefined, status: string, raw: Record<string, unknown> = {}) {
      const file = clip(raw.file, 200);
      const progress = progressOf(raw.progress);
      const open = running.get(machine.id);
      if (status === 'printing' || status === 'paused') {
        if (!open && status === 'printing') {
          const at = now().toISOString();
          running.set(machine.id, { type: 'job', id: randomUUID(), at, machineId: machine.id, name: nameOf(machine), file, startedAt: at, endedAt: null, durationS: null, outcome: 'running', progress, ...(previous === undefined ? { approximate: true } : {}) });
          saveRunning();
        } else if (open) {
          if (progress !== null) open.progress = progress;
          if (!open.file && file) { open.file = file; saveRunning(); }
        }
      } else if (open) {
        if (status === 'done') { if (progress !== null) open.progress = progress; close(machine.id, 'finished'); }
        else if (status === 'error') close(machine.id, 'failed');
        else if (status === 'ready') close(machine.id, previous === 'printing' || previous === 'paused' ? 'cancelled' : 'interrupted');
        // `offline` / inconnu : la fabrication reste ouverte jusqu'au retour de la machine.
      }
      if (previous !== undefined && previous !== status && shown.includes(previous) && shown.includes(status)) {
        event(machine, { kind: 'status', status, from: previous, ...(file ? { file } : {}) });
      }
    },
    /** Alerte automatique détectée (envoyée ou non), y compris hors ligne et retour en ligne. */
    alert(alert: { kind: AlertKind; machineId: string; name: string; file: string | null; at: string }) {
      const at = new Date(alert.at);
      return event({ id: alert.machineId, name: alert.name }, { kind: 'alert', alert: alert.kind, ...(alert.file ? { file: clip(alert.file, 200) } : {}) }, Number.isFinite(at.getTime()) ? at : now());
    },
    /** Commande acceptée sur une machine (déduite du journal d'audit). */
    command(machine: Machine, command: string, actor: string | null, file?: string | null) {
      return event(machine, { kind: 'command', command: clip(command, 40) ?? 'command', ...(actor ? { actor: clip(actor, 128)! } : {}), ...(file ? { file: clip(file, 200) } : {}) });
    },
    /** Fabrication en cours d'une machine (MVP-06.1) : début observé par FabCore, approximatif si déjà lancée à la première lecture. */
    current(machineId: string): { startedAt: string; approximate: boolean } | null {
      const job = running.get(machineId);
      return job ? { startedAt: job.startedAt, approximate: job.approximate === true } : null;
    },
    /** Machine retirée : sa fabrication ouverte est close, son historique conservé. */
    forget(machineId: string) { if (running.has(machineId)) close(machineId, 'interrupted'); },
    /** Plus récentes d'abord ; fabrications en cours en tête (sans `before`). */
    read(query: HistoryQuery = {}): { entries: HistoryEntry[]; storage: HistoryStorage } {
      const limit = Math.min(Math.max(Math.trunc(query.limit ?? 100), 1), 500);
      const text = query.text?.trim().toLowerCase();
      const from = query.from ? Date.parse(query.from) : NaN, to = query.to ? Date.parse(query.to) : NaN, before = query.before ? Date.parse(query.before) : NaN;
      const keep = (entry: HistoryEntry) => {
        if (!entry || (entry.type !== 'job' && entry.type !== 'event')) return false;
        if (query.type && entry.type !== query.type) return false;
        if (query.scope && !query.scope.has(entry.machineId)) return false;
        if (query.machine && entry.machineId !== query.machine) return false;
        const time = Date.parse(entry.at);
        if (Number.isFinite(from) && !(time >= from)) return false;
        if (Number.isFinite(to) && !(time <= to)) return false;
        if (Number.isFinite(before) && !(time < before)) return false;
        if (query.outcome && (entry.type !== 'job' || entry.outcome !== query.outcome)) return false;
        if (query.kind && (entry.type !== 'event' || entry.kind !== query.kind)) return false;
        return !text || [entry.name, entry.file, entry.type === 'event' ? entry.actor : null].some(value => value?.toLowerCase().includes(text));
      };
      const entries: HistoryEntry[] = Number.isFinite(before) ? [] : [...running.values()].filter(keep).sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit);
      if (!path) return { entries: [...entries, ...recent.filter(keep)].slice(0, limit), storage: 'memory' };
      for (let index = 0; index < files && entries.length < limit; index++) {
        let content: string;
        try { content = readFileSync(index ? `${path}.${index}` : path, 'utf8'); } catch { continue; }
        const lines = content.split('\n');
        for (let line = lines.length - 1; line >= 0 && entries.length < limit; line--) {
          if (!lines[line]) continue;
          try { const entry = JSON.parse(lines[line]!) as HistoryEntry; if (keep(entry)) entries.push(entry); } catch { /* ligne tronquée */ }
        }
      }
      return { entries, storage: failed ? 'unavailable' : 'file' };
    },
  };
}
export type History = ReturnType<typeof createHistory>;
