// MVP-08.2 · centre de notifications : historique des alertes automatiques (MVP-08.1) et marque « lu » par compte.
// Fichiers JSON Lines dans `alerts/` du dossier de données (sauvegardés), comme le journal d'audit : pas de schéma
// SQL pour un historique borné (décision MIG-04.1.3). Jamais de destinataire ni de secret, seulement l'issue.
import { appendFileSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import type { Alert, AlertKind } from './alerts.ts';

/** Issue de l'envoi : accepté par au moins un canal, refusé par tous, aucun canal configuré, exclu par les réglages d'envoi. */
export type AlertDeliveryOutcome = 'sent' | 'failed' | 'unrouted' | 'muted';
/** MVP-08.3 : types retenus et machines coupées, pour un compte (affichage) ou un canal (envoi). */
export interface AlertFilter { kinds: AlertKind[]; muted: string[] }
export type AlertRouting = { ntfy: AlertFilter; smtp: AlertFilter };
export const alertKinds: AlertKind[] = ['job-finished', 'job-error', 'machine-offline', 'machine-online', 'temperature-abnormal', 'intervention-required'];
/** Types ajoutés après MVP-08.3 : retenus d'office dans les réglages enregistrés avant eux (fichiers sans `v: 2`). */
const addedKinds: AlertKind[] = ['temperature-abnormal', 'intervention-required'];
const upgraded = (filter: AlertFilter | null, raw: unknown): AlertFilter | null => !filter || (raw as { v?: unknown })?.v === 2 ? filter
  : { ...filter, kinds: alertKinds.filter(kind => filter.kinds.includes(kind) || addedKinds.includes(kind)) };
export interface AlertEntry {
  id: string;
  at: string;
  kind: AlertKind;
  machineId: string;
  name: string;
  file: string | null;
  issue: string | null;
  delivery: AlertDeliveryOutcome;
  /** Canaux ayant accepté l'alerte. */
  channels: Array<'ntfy' | 'smtp' | 'push'>;
}

const maxBytes = 1024 * 1024, memory = 500, kinds = new Set<AlertKind>(alertKinds);
const everything = (): AlertFilter => ({ kinds: [...alertKinds], muted: [] });
/** Filtre relu ou reçu : types connus seulement, identifiants bornés et uniques ; `null` si la forme est invalide. */
export function alertFilter(input: unknown): AlertFilter | null {
  if (typeof input !== 'object' || input === null) return null;
  const { kinds: wanted, muted } = input as Record<string, unknown>;
  if (!Array.isArray(wanted) || !Array.isArray(muted) || muted.length > 500) return null;
  if (!wanted.every(kind => kinds.has(kind as AlertKind)) || !muted.every(id => typeof id === 'string' && /^[\w-]{1,64}$/.test(id))) return null;
  return { kinds: alertKinds.filter(kind => wanted.includes(kind)), muted: [...new Set(muted as string[])] };
}
const wants = (filter: AlertFilter, entry: { kind: AlertKind; machineId: string }) => filter.kinds.includes(entry.kind) && !filter.muted.includes(entry.machineId);
const valid = (entry: AlertEntry) => typeof entry?.id === 'string' && typeof entry.at === 'string' && kinds.has(entry.kind) && typeof entry.machineId === 'string';

export function createAlertFeed({ directory, now = () => new Date() }: { directory?: string | undefined; now?: () => Date } = {}) {
  const base = directory ? join(directory, 'alerts') : null;
  const path = base ? join(base, 'alerts.log') : null;
  const readPath = base ? join(base, 'read.json') : null;
  const preferencePath = base ? join(base, 'preferences.json') : null;
  const routingPath = base ? join(base, 'routing.json') : null;
  const recent: AlertEntry[] = [];
  let readMarks: Record<string, string> = {};
  // Reprise après redémarrage : fichier courant puis précédent, plus récent d'abord.
  if (path) for (const file of [path, path + '.1']) {
    let content: string;
    try { content = readFileSync(file, 'utf8'); } catch { continue; }
    const lines = content.split('\n');
    for (let index = lines.length - 1; index >= 0 && recent.length < memory; index--) {
      try { const entry = JSON.parse(lines[index]!) as AlertEntry; if (valid(entry)) recent.push(entry); } catch { /* ligne vide ou tronquée */ }
    }
  }
  if (readPath) {
    try {
      const data = JSON.parse(readFileSync(readPath, 'utf8')) as Record<string, unknown>;
      for (const [account, at] of Object.entries(data)) if (typeof at === 'string' && !Number.isNaN(Date.parse(at))) readMarks[account] = at;
    } catch { readMarks = {}; }
  }
  // Préférences d'affichage par compte et réglages d'envoi par canal : absents = tout recevoir.
  const preferences: Record<string, AlertFilter> = {};
  let routing: AlertRouting = { ntfy: everything(), smtp: everything() };
  const readJson = (file: string | null) => { if (!file) return null; try { return JSON.parse(readFileSync(file, 'utf8')) as unknown; } catch { return null; } };
  const stored = readJson(preferencePath);
  if (stored && typeof stored === 'object') for (const [account, value] of Object.entries(stored)) { const filter = upgraded(alertFilter(value), value); if (filter) preferences[account] = filter; }
  const storedRouting = readJson(routingPath) as Record<string, unknown> | null;
  if (storedRouting) routing = { ntfy: upgraded(alertFilter(storedRouting.ntfy), storedRouting.ntfy) ?? everything(), smtp: upgraded(alertFilter(storedRouting.smtp), storedRouting.smtp) ?? everything() };
  // Version 2 enregistrée avec chaque filtre : un type décoché après MVP-08.1 reste décoché.
  const versioned = (filter: AlertFilter) => ({ ...filter, v: 2 });
  const writeJson = (file: string | null, value: unknown) => {
    if (!file || !base) return;
    mkdirSync(base, { recursive: true, mode: 0o700 });
    writeFileSync(file, JSON.stringify(value), { mode: 0o600 });
  };
  function save(entry: AlertEntry) {
    if (!path || !base) return;
    try {
      mkdirSync(base, { recursive: true, mode: 0o700 });
      try { if (statSync(path).size >= maxBytes) renameSync(path, path + '.1'); } catch { /* fichier absent */ }
      appendFileSync(path, JSON.stringify(entry) + '\n', { mode: 0o600 });
    } catch { /* L'historique en mémoire reste servi ; l'envoi de l'alerte ne dépend pas du disque. */ }
  }
  return {
    record(alert: Alert, delivery: AlertDeliveryOutcome, channels: Array<'ntfy' | 'smtp' | 'push'> = []): AlertEntry {
      const entry: AlertEntry = { id: randomUUID(), at: alert.at || now().toISOString(), kind: alert.kind, machineId: alert.machineId, name: alert.name.slice(0, 120),
        file: alert.file, issue: alert.issue, delivery, channels };
      recent.unshift(entry);
      if (recent.length > memory) recent.pop();
      save(entry);
      return entry;
    },
    /** Alertes visibles par le compte (plus récentes d'abord) et nombre de non lues. */
    list(account: string, visible: (machineId: string) => boolean, limit = 100) {
      const mark = readMarks[account] ?? '';
      const filter = preferences[account] ?? everything();
      const mine = recent.filter(entry => visible(entry.machineId) && wants(filter, entry));
      return {
        alerts: mine.slice(0, Math.min(Math.max(Math.trunc(limit), 1), memory)).map(entry => ({ ...entry, read: entry.at <= mark })),
        unread: mine.filter(entry => entry.at > mark).length,
        preferences: filter,
      };
    },
    preferences: (account: string): AlertFilter => preferences[account] ?? everything(),
    /** Préférences d'affichage du compte ; l'appelant a déjà vérifié que les machines coupées lui sont visibles. */
    setPreferences(account: string, filter: AlertFilter) {
      writeJson(preferencePath, Object.fromEntries(Object.entries({ ...preferences, [account]: filter }).map(([name, value]) => [name, versioned(value)])));
      preferences[account] = filter;
    },
    routing: (): AlertRouting => routing,
    setRouting(next: AlertRouting) {
      writeJson(routingPath, { ntfy: versioned(next.ntfy), smtp: versioned(next.smtp) });
      routing = next;
    },
    /** Le canal doit-il recevoir cette alerte (type retenu, machine non coupée) ? */
    routes: (channel: 'ntfy' | 'smtp', alert: { kind: AlertKind; machineId: string }) => wants(routing[channel], alert),
    /** MVP-08.4 : alerte retenue par les préférences de ce compte (notifications push personnelles). */
    shows: (account: string, alert: { kind: AlertKind; machineId: string }) => wants(preferences[account] ?? everything(), alert),
    /** Tout marquer comme lu jusqu'à maintenant (ou jusqu'à `upTo`), pour ce compte seulement. */
    markRead(account: string, upTo?: string) {
      const at = upTo && !Number.isNaN(Date.parse(upTo)) ? new Date(upTo).toISOString() : now().toISOString();
      if ((readMarks[account] ?? '') >= at) return;
      readMarks = { ...readMarks, [account]: at };
      if (!readPath || !base) return;
      try { mkdirSync(base, { recursive: true, mode: 0o700 }); writeFileSync(readPath, JSON.stringify(readMarks), { mode: 0o600 }); } catch { /* marque gardée en mémoire */ }
    },
  };
}
