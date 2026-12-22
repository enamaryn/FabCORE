/** Ports de migration internes, sans dépendance au cœur ni au stockage. SDK public stabilisé en MIG-07. */
export interface DiagnosticPort {
  record(category: string, event: string, machineId: string): void;
  report(machineId: string): void;
  trace?(machineId: string, event: string, details: Record<string, unknown>): void;
}

/** Projections partagées injectées par la composition POC pendant la migration. */
export interface ReportPorts<TReport, TControls, TMaterials> {
  readResponse(response: Response): Promise<unknown>;
  reportedControls(kind: string, report: TReport): TControls;
  canvasFilaments(report: TReport): TMaterials | null;
}

/** Support d'un fichier listé (MVP-09.4), parmi les `storages` déclarés par le connecteur. */
export type FileStorage = 'internal' | 'sd' | 'usb' | 'cache' | 'machine' | 'fabcore';

export interface MachineFile {
  path: string;
  size: number | null;
  modified: number | null;
  /** Support lu ; `fabcore` pour une copie gardée par FabCore, jamais pour un fichier natif. */
  storage: FileStorage;
}

/** Utilitaires HTTP/fichiers encore partagés, injectés par les adaptateurs de composition. */
export interface HttpFilePorts {
  readResponse(response: Response): Promise<unknown>;
  validOrigin(origin: string): string | null;
  filePath(path: unknown): string | null;
  encodePath(path: string): string;
  multipart(field: string, name: string, source: AsyncIterable<Uint8Array>, size: number, extra?: Record<string, string>): {
    body: ReadableStream<Uint8Array>;
    headers: Record<string, string>;
  };
}

/**
 * Adresse d'un flux caméra déclaré par la machine (Moonraker, OctoPrint) : acceptée seulement en HTTP,
 * sur le même hôte que la machine, sans identifiants ; l'origine doit rester une adresse privée valide.
 * Le contenu MJPEG est ensuite vérifié par le relais caméra.
 */
export function sameHostStream(candidate: unknown, base: string, machineOrigin: string, validOrigin: (origin: string) => string | null): URL | null {
  if (typeof candidate !== 'string' || !candidate.trim() || candidate.length > 512) return null;
  let url: URL;
  try { url = new URL(candidate.trim(), base); } catch { return null; }
  const host = new URL(machineOrigin).hostname;
  if (url.protocol !== 'http:' || url.hostname !== host || url.username || url.password || validOrigin(url.origin) !== url.origin) return null;
  return url;
}

/** MVP-06.1 : durées d'une fabrication données par la machine, en secondes. */
export interface JobDurations {
  /** Temps écoulé depuis le début de la fabrication, selon la machine. */
  elapsedSeconds?: number;
  /** Temps restant calculé par la machine ou son firmware (souvent d'après l'estimation du trancheur). */
  remainingSeconds?: number;
}

/** Plafond accepté : 30 jours. Au-delà, ou négatif, la valeur est ignorée plutôt que corrigée. */
const maxJobSeconds = 30 * 24 * 3600;
const jobSeconds = (value: unknown, scale: number) => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  const seconds = Math.round(value * scale);
  return seconds >= 0 && seconds <= maxJobSeconds ? seconds : undefined;
};

/**
 * Durées natives d'une fabrication en cours, sans rien inventer : seules les valeurs numériques plausibles sont
 * gardées. `scale` convertit l'unité de la machine en secondes (60 pour des minutes).
 */
export function jobDurations(active: boolean, elapsed: unknown, remaining: unknown, scale = { elapsed: 1, remaining: 1 }): JobDurations {
  if (!active) return {};
  const elapsedSeconds = jobSeconds(elapsed, scale.elapsed), remainingSeconds = jobSeconds(remaining, scale.remaining);
  return { ...(elapsedSeconds !== undefined ? { elapsedSeconds } : {}), ...(remainingSeconds !== undefined ? { remainingSeconds } : {}) };
}
