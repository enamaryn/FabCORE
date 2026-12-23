// MVP-13b.4 · travail de tranchage : un modèle de la bibliothèque, des réglages vérifiés, un seul travail à la fois.
// Le travail tourne en arrière-plan (la supervision et les requêtes HTTP continuent) ; son état se relit par l'API.
// Le fichier produit est rangé dans la bibliothèque avec ses estimations. Rien n'est envoyé ni lancé sur une machine :
// le transfert reste l'envoi confirmé de la bibliothèque, le lancement une étape séparée sur la machine.
import { randomUUID } from 'node:crypto';
import { createReadStream, mkdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { placementItems, type PlacementItem } from '../../domain/placement.ts';
import { writePlacement } from './placement-file.ts';
import { ServiceError } from '../errors.ts';
import type { Library, LibraryFile } from '../library.ts';
import type { SlicerCatalog } from './catalog.ts';
import type { SliceStatistics, SlicerRunner } from './runner.ts';
import { sliceArguments, sliceSettings, type SliceSettings } from './settings.ts';

export type SliceJobState = 'running' | 'done' | 'failed' | 'cancelled';
export interface SliceJobView {
  id: string;
  state: SliceJobState;
  source: { id: string; name: string };
  settings: SliceSettings;
  /** Pièces placées à la main (MVP-13b.7) ; absent : disposition automatique d'une seule pièce. */
  placement?: PlacementItem[];
  startedBy: string;
  startedAt: string;
  finishedAt: string | null;
  /** Fichier rangé dans la bibliothèque et estimations d'OrcaSlicer (`done` seulement). */
  result: ({ file: string; name: string; durationMs: number } & SliceStatistics) | null;
  /** Code d'erreur stable (`failed`, `cancelled`). */
  error: string | null;
}

/**
 * Rangement des fichiers (MVP-13b.5) : les seules opérations de la bibliothèque dont le tranchage a besoin. FabCore
 * passe sa bibliothèque ; une autre application (FabCore Cloud, par exemple) peut fournir son propre rangement.
 */
export type SliceStore = Pick<Library, 'get' | 'path' | 'freeName' | 'add'>;

/** Les machines Bambu Lab attendent un projet `.gcode.3mf` ; les autres un G-code texte. */
const projectVendors = new Set(['BBL']);
/** Morceau de nom sûr pour la bibliothèque (ASCII, sans espace ni dossier). */
const namePart = (value: string, limit: number) => value.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[-.]+|[-.]+$/g, '').slice(0, limit).replace(/[-.]+$/, '');

/** Nom proposé : modèle source puis modèle d'imprimante, par exemple `benchy-Centauri-Carbon-2.gcode`. */
export function slicedName(source: string, printerModel: string): string {
  const base = namePart(source.replace(/\.(stl|3mf)$/i, ''), 100) || 'model';
  const printer = namePart(printerModel, 60);
  return printer ? `${base}-${printer}` : base;
}

export function createSliceJobs({ runner, catalog, profiles, library, directory, now = () => new Date(), finished }: {
  runner: SlicerRunner; catalog: SlicerCatalog; profiles: string; library: SliceStore; now?: () => Date;
  /** Dossier des travaux du lanceur (fichiers `job-*` retirés au démarrage) : 3MF de placement temporaire. */
  directory: string;
  /** Fin d'un travail (diagnostics), une fois son état final enregistré. */
  finished?: (job: SliceJobView) => void;
}) {
  let job: SliceJobView | null = null;
  let controller: AbortController | null = null, running: Promise<void> = Promise.resolve();

  const view = (): SliceJobView | null => job ? structuredClone(job) : null;
  const finish = (current: SliceJobView, state: SliceJobState, patch: Partial<SliceJobView>) => {
    Object.assign(current, patch, { state, finishedAt: now().toISOString() });
    try { finished?.(structuredClone(current)); } catch { /* diagnostic seulement */ }
  };

  async function run(current: SliceJobView, source: LibraryFile, args: string[], project: boolean, model: string, signal: AbortSignal) {
    const placed = current.placement ? join(directory, `job-place-${current.id}.3mf`) : null;
    try {
      if (placed) {
        mkdirSync(directory, { recursive: true, mode: 0o700 });
        const sources = new Map(current.placement!.map(item => { const file = library.get(item.file); return [item.file, { path: library.path(item.file), format: file.model!.format }] as const; }));
        await writePlacement(placed, current.placement!, sources);
        signal.throwIfAborted();
      }
      const sliced = await runner.slice(placed ? { model: placed, format: '3mf', settings: args, project, arrange: false }
        : { model: library.path(source.id), format: source.model!.format, settings: args, project }, signal);
      try {
        const extension = project ? '.gcode.3mf' : '.gcode';
        const name = library.freeName(slicedName(source.name, model), extension);
        const added = await library.add({
          name, size: statSync(sliced.output).size, family: 'fdm', uploadedBy: current.startedBy,
          slice: { source: { ...current.source }, ...current.settings, ...(current.placement ? { pieces: current.placement.length } : {}), ...sliced.statistics },
        }, createReadStream(sliced.output));
        finish(current, 'done', { result: { file: added.id, name: added.name, durationMs: sliced.durationMs, ...sliced.statistics } });
      } finally {
        sliced.cleanup();
      }
    } catch (failure) {
      const code = signal.aborted ? 'slicer-cancelled' : failure instanceof ServiceError ? failure.message : 'slicer-failed';
      finish(current, code === 'slicer-cancelled' ? 'cancelled' : 'failed', { error: code });
    } finally {
      if (placed) rmSync(placed, { force: true });
      if (controller?.signal === signal) controller = null;
    }
  }

  return {
    /** Dernier travail (en cours ou terminé), ou `null`. */
    current: view,
    /**
     * Démarre le tranchage d'un modèle de la bibliothèque. Lève `missing` (404), `model-not-sliceable` (400),
     * `slicer-settings` (400), `slicer-profile` (409) ou `slicer-busy` (409) ; le travail lui-même ne lève rien.
     */
    start(fileId: string, input: unknown, by: string, placementInput?: unknown): SliceJobView {
      if (controller || runner.busy()) throw new ServiceError(409, 'slicer-busy');
      const source = library.get(fileId);
      if (!source.model?.sliceable) throw new ServiceError(400, 'model-not-sliceable');
      const settings = sliceSettings(input);
      // Placement : pièces valides, toutes des modèles tranchables de la bibliothèque (le modèle choisi compris).
      const placement = placementInput === undefined ? undefined : placementItems(placementInput);
      if (placement === null) throw new ServiceError(400, 'slicer-placement');
      if (placement) for (const item of placement) { if (!library.get(item.file).model?.sliceable) throw new ServiceError(400, 'model-not-sliceable'); library.path(item.file); }
      const args = sliceArguments(catalog, profiles, settings);
      const printer = catalog.options(settings.printer)!.printer;
      library.path(source.id);
      controller = new AbortController();
      const current: SliceJobView = { id: randomUUID(), state: 'running', source: { id: source.id, name: source.name }, settings, ...(placement ? { placement } : {}),
        startedBy: by, startedAt: now().toISOString(), finishedAt: null, result: null, error: null };
      job = current;
      running = run(current, source, args, projectVendors.has(printer.vendor), printer.model, controller.signal);
      return view()!;
    },
    /** Annule le travail en cours : son auteur ou un administrateur. */
    cancel(by: string, admin: boolean): SliceJobView {
      if (!job || job.state !== 'running' || !controller) throw new ServiceError(404, 'missing');
      if (!admin && job.startedBy !== by) throw new ServiceError(403, 'forbidden');
      controller.abort();
      return view()!;
    },
    /** Arrêt de FabCore : le tranchage en cours est annulé. */
    stop() { controller?.abort(); },
    /** Fin du travail en cours (tests). */
    settled: () => running,
  };
}
export type SliceJobs = ReturnType<typeof createSliceJobs>;
