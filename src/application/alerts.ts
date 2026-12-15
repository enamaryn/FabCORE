// Alertes automatiques (MVP-08.1) : une boucle serveur, indépendante des navigateurs ouverts, observe le parc et
// envoie une alerte ntfy et/ou SMTP sur un changement d'état utile. Aucune commande machine, aucun renvoi
// d'une alerte refusée par le fournisseur. Distinct des notifications de test (PRODUCT.md).
import type { MachineRecord } from './state-store.ts';
import { renderMessage, type MessageLanguage } from './mail-templates.ts';

export type AlertKind = 'job-finished' | 'job-error' | 'machine-offline' | 'machine-online' | 'temperature-abnormal' | 'intervention-required';
/** Chauffe relevée (MVP-08.1) : valeur et consigne en °C. */
export type HeaterReading = { id: string; current: number | null; target: number | null };
export type Alert = { kind: AlertKind; machineId: string; name: string; file: string | null; issue: string | null; at: string;
  /** Température anormale : chauffe en cause (texte du message seulement, non conservé dans l'historique). */
  heater?: { id: string; current: number; target: number } };
export type AlertDelivery = { ntfy: boolean; smtp: boolean; push?: boolean };

export type AlertMonitorOptions = {
  machines: () => MachineRecord[];
  /** Même lecture que GET /api/machines : télémétrie normalisée ou `offline`. */
  read: (machine: MachineRecord) => Promise<Record<string, unknown>>;
  /**
   * Envoi sur chaque canal configuré ; `true` par canal seulement si le fournisseur a accepté ; `null` sans canal configuré ;
   * `'muted'` quand les canaux configurés excluent ce type ou cette machine (MVP-08.3).
   */
  deliver: (alert: Alert, message: { title: string; text: string }) => Promise<AlertDelivery | null | 'muted'>;
  /** Trace sans secret (diagnostics) : envoyée, refusée, aucun canal. */
  record?: (code: 'alert-sent' | 'alert-failed' | 'alert-unrouted' | 'alert-muted', alert: Alert, delivery: AlertDelivery | null) => void;
  intervalMs?: number;
  /**
   * Chauffes et consignes d'une machine en impression (même lecture que l'écran Contrôles), `null` si indisponible.
   * Lues un relevé sur `heaterEvery` seulement, pour ne pas charger les machines.
   */
  heaters?: (machine: MachineRecord) => Promise<HeaterReading[] | null>;
  heaterEvery?: number;
  /** Écarts successifs à la consigne, après l'avoir atteinte, avant l'alerte de température. */
  heaterReads?: number;
  /** Pause demandée récemment par FabCore : la pause qui suit n'est pas une intervention requise. */
  pausedByFabCore?: (machineId: string) => boolean;
  /**
   * Chaque relevé interprété (MVP-09.1, historique) : état précédent (`undefined` au premier relevé) et nouvel état.
   * Un état non reconnu garde l'état précédent.
   */
  observe?: (machine: MachineRecord, previous: string | undefined, status: string, raw: Record<string, unknown>) => void;
  /** Relevés hors ligne consécutifs avant l'alerte de déconnexion (évite une alerte à chaque micro-coupure). */
  offlineReads?: number;
  now?: () => Date;
};

type Seen = { status: string; offlineReads: number; offlineSent: boolean; online: boolean };
type HeaterWatch = { target: number; reached: boolean; drift: number; sent: boolean };
/** Écart toléré à la consigne (°C) : plateau plus inerte, tolérance plus faible car sa consigne est basse. */
const tolerance = (id: string) => id === 'bed' ? 10 : 15;

const watched = ['ready', 'printing', 'paused', 'done', 'error', 'offline'];

/** Texte court de l'alerte (ntfy, push) ; modèles FR/EN dans `mail-templates.ts` (MVP-08.6). */
export function alertMessage(alert: Alert, language: MessageLanguage = 'fr'): { title: string; text: string } {
  return renderMessage({ kind: 'alert', alert }, language);
}

/**
 * Transitions retenues :
 * - `printing`/`paused` → `done` : fabrication terminée. Un simple retour à `ready` n'en est pas une (règle produit).
 * - tout état connu → `error` : erreur, une fois par épisode.
 * - en ligne → `offline` pendant `offlineReads` relevés : hors ligne ; puis retour en ligne, seulement après cette alerte.
 * Le premier relevé d'une machine (démarrage, ajout) sert de référence et n'alerte jamais.
 */
export function createAlertMonitor({ machines, read, deliver, record = () => {}, intervalMs = 15_000, offlineReads = 3, heaters, heaterEvery = 4, heaterReads = 3, pausedByFabCore = () => false, observe, now = () => new Date() }: AlertMonitorOptions) {
  const seen = new Map<string, Seen>();
  const heat = new Map<string, Map<string, HeaterWatch>>();
  let ticks = 0;
  /**
   * Température anormale : pendant une impression, une chauffe qui a atteint sa consigne s'en écarte au-delà de la
   * tolérance sur `heaterReads` lectures de suite. Une alerte par épisode ; une nouvelle consigne repart de zéro.
   */
  function checkHeaters(machineId: string, readings: HeaterReading[]) {
    const watches = heat.get(machineId) ?? new Map<string, HeaterWatch>();
    heat.set(machineId, watches);
    let due: { id: string; current: number; target: number } | null = null;
    for (const { id, current, target } of readings) {
      if (typeof current !== 'number' || typeof target !== 'number' || target < 40) { watches.delete(id); continue; }
      let watch = watches.get(id);
      if (!watch || watch.target !== target) { watch = { target, reached: false, drift: 0, sent: false }; watches.set(id, watch); }
      if (Math.abs(current - target) <= tolerance(id)) { watch.reached = true; watch.drift = 0; watch.sent = false; continue; }
      if (!watch.reached) continue;
      watch.drift++;
      if (watch.drift >= heaterReads && !watch.sent && !due) { watch.sent = true; due = { id, current: Math.round(current), target: Math.round(target) }; }
    }
    return due;
  }
  let running = false;
  const heating = new Map<string, Promise<void>>();

  async function send(alert: Alert) {
    let delivery: AlertDelivery | null | 'muted' = { ntfy: false, smtp: false };
    try { delivery = await deliver(alert, alertMessage(alert)); } catch { /* Réponse du fournisseur jamais journalisée. */ }
    if (delivery === 'muted') { record('alert-muted', alert, null); return null; }
    record(!delivery ? 'alert-unrouted' : delivery.ntfy || delivery.smtp || delivery.push ? 'alert-sent' : 'alert-failed', alert, delivery);
    return delivery;
  }

  function transition(previous: Seen | undefined, raw: Record<string, unknown>): { next: Seen; alert: AlertKind | null } {
    const status = watched.includes(raw.status as string) ? raw.status as string : 'unknown';
    if (status === 'unknown') return { next: previous ?? { status, offlineReads: 0, offlineSent: false, online: false }, alert: null };
    if (status === 'offline') {
      const count = (previous?.status === 'offline' ? previous.offlineReads : 0) + 1;
      // Jamais vue en ligne (démarrage hors ligne) : aucune déconnexion à annoncer.
      const due = !!previous?.online && !previous.offlineSent && count >= offlineReads;
      return { next: { status, offlineReads: count, offlineSent: !!previous?.offlineSent || due, online: !!previous?.online }, alert: due ? 'machine-offline' : null };
    }
    const next: Seen = { status, offlineReads: 0, offlineSent: false, online: true };
    if (!previous) return { next, alert: null };
    if (previous.offlineSent) return { next, alert: 'machine-online' };
    if (status === 'done' && (previous.status === 'printing' || previous.status === 'paused')) return { next, alert: 'job-finished' };
    if (status === 'error' && previous.status !== 'error' && previous.status !== 'offline') return { next, alert: 'job-error' };
    // Pause non demandée par FabCore (fin de filament, porte, pause à l'écran) : quelqu'un doit intervenir.
    if (status === 'paused' && previous.status === 'printing') return { next, alert: 'intervention-required' };
    return { next, alert: null };
  }

  async function tick() {
    if (running) return;
    running = true;
    const heaterTick = ticks++ % heaterEvery === 0;
    try {
      const current = machines();
      for (const id of seen.keys()) if (!current.some(machine => machine.id === id)) { seen.delete(id); heat.delete(id); }
      await Promise.all(current.map(async machine => {
        let raw: Record<string, unknown>;
        try { raw = await read(machine); } catch { raw = { status: 'offline', issue: 'connection' }; }
        if (!machines().includes(machine)) return;
        const previous = seen.get(machine.id);
        const result = transition(previous, raw), next = result.next;
        seen.set(machine.id, next);
        if (observe) { try { observe(machine, previous?.status, next.status, raw); } catch { /* l'historique ne bloque jamais les alertes */ } }
        const alert = result.alert === 'intervention-required' && pausedByFabCore(machine.id) ? null : result.alert;
        const file = typeof raw.file === 'string' && raw.file ? raw.file.slice(0, 200) : null;
        const base = { machineId: machine.id, name: String(machine.name ?? machine.id), file, at: now().toISOString() };
        if (next.status !== 'printing') heat.delete(machine.id);
        else if (heaters && heaterTick && previous && !heating.has(machine.id)) {
          // Lecture des chauffes détachée de la boucle : une machine lente ne retarde ni les autres alertes ni le relevé suivant.
          const pending = (async () => {
            let readings: HeaterReading[] | null;
            try { readings = await heaters(machine); } catch { readings = null; }
            const due = readings && machines().includes(machine) && seen.get(machine.id)?.status === 'printing' ? checkHeaters(machine.id, readings) : null;
            if (due) await send({ ...base, kind: 'temperature-abnormal', issue: 'temperature-' + (/^[a-z][a-z0-9-]{0,30}$/.test(due.id) ? due.id : 'heater'), heater: due });
          })().catch(() => {}).finally(() => { heating.delete(machine.id); });
          heating.set(machine.id, pending);
        }
        if (!alert) return;
        const issue = typeof raw.issue === 'string' && /^[a-z][a-z0-9.-]{0,119}$/.test(raw.issue) ? raw.issue : null;
        await send({ ...base, kind: alert, issue });
      }));
    } finally { running = false; }
  }

  const timer = setInterval(() => { void tick(); }, intervalMs);
  timer.unref();
  /** Attend les lectures de chauffe en cours (tests, arrêt propre). */
  const settled = async () => { await Promise.all(heating.values()); };
  return { tick, settled, stop: () => clearInterval(timer) };
}
