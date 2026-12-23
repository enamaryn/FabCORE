// MVP-13b.3 · lanceur isolé du slicer local (étude MVP-13b.1). Un seul tranchage à la fois, dans un processus séparé
// de basse priorité, avec un dossier de travail propre, un environnement minimal (aucun secret de FabCore), une limite
// mémoire surveillée, un délai maximal et l'annulation. Rien n'est jamais envoyé ni lancé sur une machine ici.
import { spawn as nodeSpawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync } from 'node:fs';
import { setPriority } from 'node:os';
import { join, resolve } from 'node:path';
import { ServiceError } from '../errors.ts';

export interface SliceStatistics { seconds: number | null; grams: number | null; layers: number | null; /** Changements de matière (plusieurs matières seulement). */ changes?: number }
export interface SliceResult {
  /** Fichier produit dans le dossier du travail : `plate_1.gcode`, ou `plate.gcode.3mf` pour un projet. */
  output: string;
  statistics: SliceStatistics;
  durationMs: number;
  /** Supprime le dossier du travail ; à appeler une fois le fichier copié dans la bibliothèque. */
  cleanup(): void;
}
export interface SliceJob {
  /** Modèle source (fichier de la bibliothèque, sans extension) et son format. */
  model: string;
  format: 'stl' | '3mf';
  /** Arguments issus de `sliceArguments` (profils et réglages vérifiés). */
  settings: string[];
  /** Exporter un projet `.gcode.3mf` (machines Bambu Lab) en plus du G-code. */
  project?: boolean;
  /** Disposition automatique sur le plateau (défaut) ; `false` garde les positions du 3MF de placement (MVP-13b.7). */
  arrange?: boolean;
}

/** Codes de retour documentés d'OrcaSlicer 2.5 (`result.json`) traduits en codes FabCore stables. */
/** Codes de retour d'OrcaSlicer 2.5 (`result.json`) traduits en codes FabCore ; tout autre code : `slicer-failed`. */
export const orcaErrors: ReadonlyMap<number, string> = new Map<number, string>([
  [-5, 'slicer-profile'], [-16, 'slicer-profile'], [-17, 'slicer-profile'], [-18, 'slicer-profile'],
  [-6, 'model-unreadable'], [-19, 'slicer-scripts'], [-50, 'slicer-outside-bed'], [-51, 'slicer-outside-bed'],
  [-52, 'slicer-outside-bed'], [-102, 'slicer-outside-bed'], [-14, 'slicer-memory'],
  // Échec du tranchage lui-même : le plus souvent une pièce qui ne touche pas le plateau (« première couche vide »).
  [-100, 'slicer-unprintable'],
  // Matières aux températures trop éloignées pour une même impression (pièce et supports, MVP-13b.8).
  [-62, 'slicer-mixed-temperature'],
]);

export function createSlicerRunner({ command, directory, memoryLimitMb = 1024, timeoutMs = 600_000, graceMs = 2_000, pollMs = 500, spawn = nodeSpawn }: {
  /** Exécutable OrcaSlicer (`AppRun` de l'application extraite). */
  command: string;
  /** Dossier des travaux en cours (vidé au démarrage). */
  directory: string;
  memoryLimitMb?: number; timeoutMs?: number; graceMs?: number; pollMs?: number;
  spawn?: typeof nodeSpawn;
}) {
  const root = resolve(directory);
  // Restes d'un arrêt brutal de FabCore : jamais repris. Seuls les dossiers `job-*` du lanceur sont retirés.
  try { for (const name of readdirSync(root)) if (name.startsWith('job-')) rmSync(join(root, name), { recursive: true, force: true }); } catch { /* dossier absent */ }
  let running: ChildProcess | null = null;

  function rss(pid: number): number {
    try { return Number(/VmRSS:\s+(\d+)\s+kB/.exec(readFileSync(`/proc/${pid}/status`, 'utf8'))?.[1] ?? 0) / 1024; } catch { return 0; }
  }
  function statistics(out: string): SliceStatistics {
    try {
      const summary = (JSON.parse(readFileSync(join(out, 'plate_1.statistics.json'), 'utf8')) as { summary?: Record<string, unknown> }).summary ?? {};
      const number = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
      const changes = number(summary.filament_changes);
      return { seconds: number(summary.time), grams: number(summary.weight), layers: number(summary.layer_count), ...(changes ? { changes } : {}) };
    } catch { return { seconds: null, grams: null, layers: null }; }
  }
  function failure(out: string): string {
    try {
      const code = (JSON.parse(readFileSync(join(out, 'result.json'), 'utf8')) as { return_code?: unknown }).return_code;
      return typeof code === 'number' ? orcaErrors.get(code) ?? 'slicer-failed' : 'slicer-failed';
    } catch { return 'slicer-failed'; }
  }

  return {
    busy: () => running !== null,
    async slice(job: SliceJob, signal?: AbortSignal): Promise<SliceResult> {
      if (running) throw new ServiceError(409, 'slicer-busy');
      signal?.throwIfAborted();
      mkdirSync(root, { recursive: true, mode: 0o700 });
      const work = mkdtempSync(join(root, 'job-'));
      const [tmp, data, out] = ['tmp', 'data', 'out'].map(name => join(work, name));
      for (const folder of [tmp!, data!, out!]) mkdirSync(folder, { mode: 0o700 });
      // OrcaSlicer reconnaît le format à l'extension : lien vers le fichier de la bibliothèque, jamais de copie modifiable.
      const input = join(work, 'model.' + job.format);
      symlinkSync(resolve(job.model), input);
      const args = ['--datadir', data!, ...job.settings, '--slice', '0', '--arrange', job.arrange === false ? '0' : '1', '--orient', '0', '--export-statistics',
        '--outputdir', out!, ...(job.project ? ['--export-3mf', 'plate.gcode.3mf'] : []), input];
      const started = Date.now();
      let reason: string | null = null;
      const child = spawn(command, args, {
        cwd: work, detached: true, stdio: ['ignore', 'ignore', 'ignore'],
        // Environnement minimal : ni base de données, ni jetons, ni réglages de FabCore.
        env: { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: work, TMPDIR: tmp!, LC_ALL: 'C' },
      });
      running = child;
      const stop = (why: string) => {
        if (reason || child.exitCode !== null || child.signalCode !== null || !child.pid) return;
        reason = why;
        try { process.kill(-child.pid, why === 'slicer-memory' ? 'SIGKILL' : 'SIGTERM'); } catch { /* déjà terminé */ }
        setTimeout(() => { try { process.kill(-child.pid!, 'SIGKILL'); } catch { /* terminé */ } }, graceMs).unref();
      };
      try {
        if (child.pid) { try { setPriority(child.pid, 19); } catch { /* priorité inchangée : sans effet sur le résultat */ } }
        const timer = setTimeout(() => stop('slicer-timeout'), timeoutMs);
        const watch = setInterval(() => { if (child.pid && rss(child.pid) > memoryLimitMb) stop('slicer-memory'); }, pollMs);
        const abort = () => stop('slicer-cancelled');
        signal?.addEventListener('abort', abort, { once: true });
        const [code, killed] = await new Promise<[number | null, NodeJS.Signals | null]>((done, fail) => {
          child.once('error', fail);
          child.once('exit', (exitCode, exitSignal) => done([exitCode, exitSignal]));
        }).finally(() => { clearTimeout(timer); clearInterval(watch); signal?.removeEventListener('abort', abort); });
        // Tué par le noyau (limite mémoire du service ou de l'hôte) sans demande de FabCore : mémoire insuffisante.
        if (!reason && killed === 'SIGKILL') reason = 'slicer-memory';
        if (reason) throw new ServiceError(reason === 'slicer-cancelled' ? 409 : 422, reason);
        if (code !== 0) throw new ServiceError(422, failure(out!));
        const output = job.project ? join(out!, 'plate.gcode.3mf') : join(out!, 'plate_1.gcode');
        if (!existsSync(output)) throw new ServiceError(422, 'slicer-failed');
        return { output, statistics: statistics(out!), durationMs: Date.now() - started, cleanup: () => rmSync(work, { recursive: true, force: true }) };
      } catch (error) {
        rmSync(work, { recursive: true, force: true });
        if (error instanceof ServiceError) throw error;
        throw new ServiceError(503, 'slicer-unavailable');
      } finally {
        running = null;
      }
    },
    /** Dossiers de travaux restants (tests, diagnostic). */
    leftovers: () => { try { return readdirSync(root); } catch { return []; } },
  };
}
export type SlicerRunner = ReturnType<typeof createSlicerRunner>;
