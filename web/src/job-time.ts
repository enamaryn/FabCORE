// MVP-06.1 : durée écoulée et temps restant d'une fabrication. Aucun connecteur ne remonte encore de durée native :
// l'écoulé part du début observé par FabCore (historique) et le restant est une estimation proportionnelle à la
// progression, affichée comme telle. Rien n'est montré quand les données manquent ou paraissent incohérentes.
import type { MachineData } from './types.ts';

export interface JobTime {
  /** Secondes depuis le début observé. */
  elapsed: number;
  /** Début approximatif : la fabrication tournait déjà quand FabCore l'a vue pour la première fois. */
  approximate: boolean;
  /** Estimation du temps restant en secondes, ou `null` si la progression ne permet pas de l'estimer. */
  remaining: number | null;
}

/** Progression minimale pour estimer le restant : en deçà, la chauffe et le départ faussent trop la projection. */
const MIN_PROGRESS = 5;

export function jobTime(machine: Pick<MachineData, 'status' | 'job' | 'progress' | 'progressKnown'>, now = Date.now()): JobTime | null {
  if (!machine.job || !['printing', 'paused'].includes(machine.status)) return null;
  const started = Date.parse(machine.job.startedAt);
  if (!Number.isFinite(started) || started > now + 60_000) return null;
  const elapsed = Math.max(0, Math.floor((now - started) / 1000));
  const progress = machine.progressKnown !== false && typeof machine.progress === 'number' && Number.isFinite(machine.progress) ? machine.progress : null;
  // Un début approximatif fausse la projection : pas d'estimation dans ce cas, ni en pause.
  const remaining = !machine.job.approximate && machine.status === 'printing' && progress !== null && progress >= MIN_PROGRESS && progress < 100
    ? Math.round(elapsed * (100 - progress) / progress) : null;
  return { elapsed, approximate: machine.job.approximate, remaining };
}

/** Durée lisible : « 45 s », « 12 min », « 2 h 05 ». */
export function formatDuration(seconds: number) {
  if (seconds < 60) return Math.max(0, Math.round(seconds)) + ' s';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return minutes + ' min';
  return Math.floor(minutes / 60) + ' h ' + String(minutes % 60).padStart(2, '0');
}
