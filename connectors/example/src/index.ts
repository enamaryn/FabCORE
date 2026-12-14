// Connecteur d'exemple entièrement simulé (MIG-07.1.2).
// Aucune I/O : la « machine » est un banc en mémoire, indexé par adresse. Il sert de modèle
// de structure pour un nouveau fabricant et de cible à la suite de conformité
// (src/application/connector-conformance.ts). Il n'est pas déclaré dans le registre de production.

export type SimulatedStatus = 'ready' | 'printing' | 'paused' | 'done' | 'error' | 'offline';
export type SimulatedAction = 'pause' | 'resume' | 'stop';

/** Rapport brut de la machine simulée, au format attendu par le registre (voir poc/CONNECTORS.md). */
export interface SimulatedReport {
  status: SimulatedStatus;
  issue: string | null;
  nozzle: number | null;
  bed: number | null;
  progress: number;
  file: string;
  serial: string;
}

/** Enregistrement de connexion produit par `configure`, opaque pour le cœur. */
export interface ExampleMachine {
  id: string;
  origin: string;
  accessCode: string;
  serial?: string;
}

interface Printer {
  report: SimulatedReport;
  accessCode: string;
  received: SimulatedAction[];
  reachable: boolean;
  loseNext: boolean;
}

/**
 * Banc d'essai : tient lieu de réseau et de machines. Les tests y pilotent l'état et les pannes ;
 * un vrai connecteur remplace ce banc par son client de protocole.
 */
export interface SimulatedBench {
  /** Ajoute une machine joignable à l'adresse donnée. */
  add(origin: string, accessCode: string, report?: Partial<SimulatedReport>): void;
  /** Coupe ou rétablit la liaison avec la machine. */
  reachable(origin: string, value: boolean): void;
  /** La prochaine commande atteint la machine mais sa réponse est perdue. */
  loseNextResponse(origin: string): void;
  /** Commandes réellement reçues par la machine, dans l'ordre. */
  received(origin: string): readonly SimulatedAction[];
  /** Nombre total de sessions ouvertes depuis la création du banc. */
  connections(): number;
  /** Usage interne du connecteur. */
  connect(origin: string, accessCode: string): Printer | null;
}

export function createSimulatedBench(): SimulatedBench {
  const printers = new Map<string, Printer>();
  let connections = 0;
  const printer = (origin: string): Printer => {
    const found = printers.get(origin);
    if (!found) throw new Error(`simulated-unknown-origin:${origin}`);
    return found;
  };
  return {
    add(origin, accessCode, report = {}) {
      printers.set(origin, {
        accessCode, received: [], reachable: true, loseNext: false,
        report: { status: 'ready', issue: null, nozzle: 24, bed: 23, progress: 0, file: '', serial: `SIM-${printers.size + 1}`, ...report },
      });
    },
    reachable(origin, value) { printer(origin).reachable = value; },
    loseNextResponse(origin) { printer(origin).loseNext = true; },
    received: origin => [...printer(origin).received],
    connections: () => connections,
    connect(origin, accessCode) {
      const found = printers.get(origin);
      if (!found?.reachable || found.accessCode !== accessCode) return null;
      connections++;
      return found;
    },
  };
}

const transitions: Record<SimulatedAction, Partial<Record<SimulatedStatus, SimulatedStatus>>> = {
  pause: { printing: 'paused' },
  resume: { paused: 'printing' },
  stop: { printing: 'ready', paused: 'ready' },
};

const offline = (issue: string): SimulatedReport => ({ status: 'offline', issue, nozzle: null, bed: null, progress: 0, file: '', serial: '' });

/**
 * Services du connecteur : une session par machine, aucune commande à l'ouverture,
 * aucune commande sans rapport frais, aucun rejeu, fermeture définitive.
 */
export function createExampleServices(bench: SimulatedBench) {
  const sessions = new Map<string, { origin: string; printer: Printer; fresh: boolean }>();
  let closed = false;
  const session = (machine: ExampleMachine) => {
    if (closed) return null;
    const current = sessions.get(machine.id);
    if (current?.origin === machine.origin && current.printer.reachable) return current;
    sessions.delete(machine.id);
    const printer = bench.connect(machine.origin, machine.accessCode);
    if (!printer) return null;
    const opened = { origin: machine.origin, printer, fresh: false };
    sessions.set(machine.id, opened);
    return opened;
  };
  return {
    async read(machine: ExampleMachine): Promise<SimulatedReport> {
      if (closed) return offline('connector-closed');
      const current = session(machine);
      if (!current) return offline('connection');
      current.fresh = true;
      return { ...current.printer.report };
    },
    async probe(machine: ExampleMachine) {
      const report = await this.read(machine);
      const ok = !report.issue && Boolean(report.serial);
      return { ok, issue: ok ? null : report.issue, serial: report.serial || undefined };
    },
    /** `true` accepté, `false` refusé ; une exception signifie que l'issue est inconnue. */
    async command(machine: ExampleMachine, action: SimulatedAction): Promise<boolean> {
      const current = sessions.get(machine.id);
      if (closed || !current?.fresh || current.origin !== machine.origin) return false;
      const { printer } = current;
      printer.received.push(action);
      const next = transitions[action][printer.report.status];
      if (next) printer.report = { ...printer.report, status: next, ...(next === 'ready' ? { progress: 0, file: '' } : {}) };
      if (printer.loseNext) {
        printer.loseNext = false;
        throw new Error('timeout');
      }
      return Boolean(next);
    },
    forget(id: string, changed: boolean) { if (changed) sessions.delete(id); },
    close() { closed = true; sessions.clear(); },
  };
}

const privateIPv4 = (host: string): boolean => {
  const parts = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host)?.slice(1).map(Number);
  if (!parts || parts.some(part => part > 255)) return false;
  const [a = 0, b = 0] = parts;
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
};

/**
 * Définition au format du registre (poc/connectors.mjs) : métadonnées lisibles sans charger
 * le client, validation de la saisie, chargement différé et capacités réellement fournies.
 */
export const exampleDefinition = {
  model: 'Exemple · Imprimante simulée',
  form: 'example',
  profile: { manufacturer: 'FabCore', protocol: 'sim', authentication: 'access-code', discovery: 'manual',
    fileStart: false, maturity: 'experimental', validatedFirmware: [], limitations: ['Simulation uniquement.'] } as const,
  required: true,
  interval: 5000,
  commands: true,
  commandActions: ['pause', 'resume', 'stop'] as SimulatedAction[],
  configure(data: Record<string, unknown>, existing?: ExampleMachine): Omit<ExampleMachine, 'id'> | null {
    const host = typeof data.host === 'string' ? data.host.trim() : '';
    const typed = typeof data.accessCode === 'string' ? data.accessCode : '';
    // Un secret vide conserve l'ancien ; il n'est jamais renvoyé au navigateur.
    const accessCode = typed || (data.accessCode === '' ? existing?.accessCode ?? '' : '');
    if (!privateIPv4(host) || !/^[A-Za-z0-9]{8}$/.test(accessCode)) return null;
    return { origin: `sim://${host}`, accessCode, ...(existing?.serial ? { serial: existing.serial } : {}) };
  },
  async load(options: { exampleBench?: SimulatedBench }) {
    return createExampleServices(options.exampleBench ?? createSimulatedBench());
  },
};
