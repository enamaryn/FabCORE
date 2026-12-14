// Alertes automatiques (MVP-08.1) : une boucle serveur, indépendante des navigateurs ouverts, observe le parc et
// envoie une alerte ntfy et/ou SMTP sur un changement d'état utile. Aucune commande machine, aucun renvoi
// d'une alerte refusée par le fournisseur. Distinct des notifications de test (PRODUCT.md).
import type { MachineRecord } from './state-store.ts';

export type AlertKind = 'job-finished' | 'job-error' | 'machine-offline' | 'machine-online';
export type Alert = { kind: AlertKind; machineId: string; name: string; file: string | null; issue: string | null; at: string };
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
  /** Relevés hors ligne consécutifs avant l'alerte de déconnexion (évite une alerte à chaque micro-coupure). */
  offlineReads?: number;
  now?: () => Date;
};

type Seen = { status: string; offlineReads: number; offlineSent: boolean; online: boolean };

const watched = ['ready', 'printing', 'paused', 'done', 'error', 'offline'];

/** Libellés FR, comme les autres e-mails du serveur ; modèles FR/EN prévus en MVP-08.6. */
export function alertMessage(alert: Alert): { title: string; text: string } {
  const file = alert.file ? ` (${alert.file})` : '';
  const issue = alert.issue ? `\nCode : ${alert.issue}` : '';
  switch (alert.kind) {
    case 'job-finished': return { title: `FabCore - ${alert.name} : fabrication terminée`, text: `${alert.name} signale la fin de sa fabrication${file}.` };
    case 'job-error': return { title: `FabCore - ${alert.name} : erreur`, text: `${alert.name} signale une erreur${file}.${issue}` };
    case 'machine-offline': return { title: `FabCore - ${alert.name} : hors ligne`, text: `${alert.name} ne répond plus à FabCore.${issue}` };
    case 'machine-online': return { title: `FabCore - ${alert.name} : de nouveau en ligne`, text: `${alert.name} répond de nouveau à FabCore.` };
  }
}

/**
 * Transitions retenues :
 * - `printing`/`paused` → `done` : fabrication terminée. Un simple retour à `ready` n'en est pas une (règle produit).
 * - tout état connu → `error` : erreur, une fois par épisode.
 * - en ligne → `offline` pendant `offlineReads` relevés : hors ligne ; puis retour en ligne, seulement après cette alerte.
 * Le premier relevé d'une machine (démarrage, ajout) sert de référence et n'alerte jamais.
 */
export function createAlertMonitor({ machines, read, deliver, record = () => {}, intervalMs = 15_000, offlineReads = 3, now = () => new Date() }: AlertMonitorOptions) {
  const seen = new Map<string, Seen>();
  let running = false;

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
    return { next, alert: null };
  }

  async function tick() {
    if (running) return;
    running = true;
    try {
      const current = machines();
      for (const id of seen.keys()) if (!current.some(machine => machine.id === id)) seen.delete(id);
      await Promise.all(current.map(async machine => {
        let raw: Record<string, unknown>;
        try { raw = await read(machine); } catch { raw = { status: 'offline', issue: 'connection' }; }
        if (!machines().includes(machine)) return;
        const { next, alert } = transition(seen.get(machine.id), raw);
        seen.set(machine.id, next);
        if (!alert) return;
        const file = typeof raw.file === 'string' && raw.file ? raw.file.slice(0, 200) : null;
        const issue = typeof raw.issue === 'string' && /^[a-z][a-z0-9.-]{0,119}$/.test(raw.issue) ? raw.issue : null;
        await send({ kind: alert, machineId: machine.id, name: String(machine.name ?? machine.id), file, issue, at: now().toISOString() });
      }));
    } finally { running = false; }
  }

  const timer = setInterval(() => { void tick(); }, intervalMs);
  timer.unref();
  return { tick, stop: () => clearInterval(timer) };
}
