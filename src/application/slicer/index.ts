// MVP-13b.5 · interface publique et versionnée du slicer local. Tout code hors de `src/application/slicer/` (serveur,
// routes HTTP, commande `fabcore slicer`, et demain FabCore Cloud) passe par ce module. Contrat documenté dans
// docs/protocols/SLICER-INTERFACE.md. Aucune dépendance réseau ni service distant : Community reste autonome.

/**
 * Version de l'interface (semver). Majeure : un appelant existant doit changer (champ retiré ou renommé, code d'erreur
 * changé de sens). Mineure : ajout compatible (champ facultatif, nouveau code d'erreur). Corrective : sans effet visible.
 */
export const slicerInterfaceVersion = '1.0.0';

export { createSlicerCatalog } from './catalog.ts';
export type { PrinterOptions, SlicerBed, SlicerCatalog, SlicerFilament, SlicerPrinter, SlicerProcess } from './catalog.ts';
export { infillPatterns, sliceArguments, sliceSettings } from './settings.ts';
export type { InfillPattern, SliceSettings, SupportFilamentScope, SupportMode } from './settings.ts';
export { createSlicerRunner, orcaErrors } from './runner.ts';
export type { SliceJob, SliceResult, SliceStatistics, SlicerRunner } from './runner.ts';
export { createSliceJobs, slicedName } from './jobs.ts';
export type { SliceJobs, SliceJobState, SliceJobView, SliceStore } from './jobs.ts';
export { readMesh, writePlacement } from './placement-file.ts';
export { placementItems, placementLimits, placementMatrix } from '../../domain/placement.ts';
export type { Bed, Footprint, PlacementItem } from '../../domain/placement.ts';

/**
 * Codes d'erreur stables de l'interface, avec leur statut HTTP. Un travail en échec porte le code dans `error` ; une
 * requête refusée le renvoie dans `{ error }`. Les textes affichés sont dans `web/locales/<langue>/library.json`.
 */
export const slicerErrors = {
  'slicer-unavailable': 503,
  'slicer-settings': 400,
  'slicer-placement': 400,
  'slicer-profile': 409,
  'slicer-busy': 409,
  'slicer-cancelled': 409,
  'slicer-failed': 422,
  'slicer-outside-bed': 422,
  'slicer-unprintable': 422,
  'slicer-memory': 422,
  'slicer-timeout': 422,
  'slicer-scripts': 422,
  'slicer-mixed-temperature': 422,
  // Erreurs d'un travail déjà lancé : portées par `error`, avec ce statut quand elles remontent d'un appel direct.
  'model-unreadable': 422,
  'model-not-sliceable': 400,
  'mesh-too-large': 413,
} as const satisfies Record<string, number>;
export type SlicerErrorCode = keyof typeof slicerErrors;
