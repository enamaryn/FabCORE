// MVP-06.1 : durée écoulée et temps restant d'une fabrication. Les durées données par la machine (Klipper, OctoPrint,
// PrusaLink, Bambu) passent en premier ; à défaut, l'écoulé part du début observé par FabCore (historique) et le restant
// est une estimation proportionnelle à la progression, affichée comme telle. Rien n'est montré quand les données
// manquent ou paraissent incohérentes.
import type { MachineData } from './types.ts';

export interface JobTime {
  /** Secondes écoulées, ou `null` si ni la machine ni FabCore ne connaissent le début. */
  elapsed: number | null;
  /** Début approximatif : la fabrication tournait déjà quand FabCore l'a vue pour la première fois. */
  approximate: boolean;
  /** Temps restant en secondes, ou `null` s'il n'est ni donné par la machine ni estimable. */
  remaining: number | null;
  /** `true` quand le restant est une projection de FabCore, `false` quand la machine le donne. */
  estimated: boolean;
}

/** Progression minimale pour estimer le restant : en deçà, la chauffe et le départ faussent trop la projection. */
const MIN_PROGRESS = 5;
const seconds = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;

type JobMachine = Pick<MachineData, 'status' | 'job' | 'progress' | 'progressKnown' | 'elapsedSeconds' | 'remainingSeconds' | 'checkedAt'>;

export function jobTime(machine: JobMachine, now = Date.now()): JobTime | null {
  if (!['printing', 'paused'].includes(machine.status)) return null;
  const running = machine.status === 'printing';
  // Durées natives : relevées à `checkedAt`, prolongées jusqu'à maintenant tant que la machine imprime.
  const checked = machine.checkedAt ? Date.parse(machine.checkedAt) : NaN;
  const age = running && Number.isFinite(checked) && checked <= now + 60_000 ? Math.max(0, Math.floor((now - checked) / 1000)) : 0;
  const nativeElapsed = seconds(machine.elapsedSeconds) ? Math.round(machine.elapsedSeconds) + age : null;
  const nativeRemaining = seconds(machine.remainingSeconds) ? Math.max(0, Math.round(machine.remainingSeconds) - age) : null;

  const started = machine.job ? Date.parse(machine.job.startedAt) : NaN;
  const observed = Number.isFinite(started) && started <= now + 60_000 ? Math.max(0, Math.floor((now - started) / 1000)) : null;
  const elapsed = nativeElapsed ?? observed;
  const approximate = nativeElapsed === null && observed !== null && machine.job!.approximate;
  if (elapsed === null && nativeRemaining === null) return null;
  if (nativeRemaining !== null) return { elapsed, approximate, remaining: nativeRemaining, estimated: false };

  const progress = machine.progressKnown !== false && typeof machine.progress === 'number' && Number.isFinite(machine.progress) ? machine.progress : null;
  // Un début approximatif fausse la projection : pas d'estimation dans ce cas, ni en pause.
  const remaining = elapsed !== null && !approximate && running && progress !== null && progress >= MIN_PROGRESS && progress < 100
    ? Math.round(elapsed * (100 - progress) / progress) : null;
  return { elapsed, approximate, remaining, estimated: remaining !== null };
}

/** Durée lisible : « 45 s », « 12 min », « 2 h 05 ». */
export function formatDuration(seconds: number) {
  if (seconds < 60) return Math.max(0, Math.round(seconds)) + ' s';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return minutes + ' min';
  return Math.floor(minutes / 60) + ' h ' + String(minutes % 60).padStart(2, '0');
}
