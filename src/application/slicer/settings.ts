// MVP-13b.3 · réglages d'un tranchage : imprimante (et donc buse), réglage d'impression, matière, puis trois réglages
// simples (qualité = réglage choisi, remplissage, supports). Tout est vérifié contre le catalogue avant de construire
// la ligne de commande ; aucune valeur libre n'atteint OrcaSlicer.
import { join } from 'node:path';
import { ServiceError } from '../errors.ts';
import type { SlicerCatalog } from './catalog.ts';

export type SupportMode = 'profile' | 'off' | 'normal' | 'tree';
export interface SliceSettings {
  printer: string;
  process: string;
  filament: string;
  /** Remplissage en %, de 0 à 100 ; absent = valeur du réglage choisi. */
  infill?: number;
  /** `profile` (défaut) garde le choix du réglage ; `normal` et `tree` activent les supports générés automatiquement. */
  supports?: SupportMode;
  /** Résistance : nombre de parois (1 à 20), couches pleines en haut et en bas (0 à 50), motif de remplissage. */
  walls?: number;
  topLayers?: number;
  bottomLayers?: number;
  infillPattern?: InfillPattern;
  /**
   * Matière des supports (MVP-13b.8) : second profil de matière compatible, chargé comme filament 2. Imprimante
   * multi-matière seulement (AMS, CANVAS, MMU…) ; demande des supports qui ne soient pas désactivés.
   */
  supportFilament?: string;
  /** `all` (défaut) : tout le support dans cette matière ; `interface` : seulement les couches de contact. */
  supportFilamentScope?: SupportFilamentScope;
}
export type SupportFilamentScope = 'all' | 'interface';

const supportModes: readonly SupportMode[] = ['profile', 'off', 'normal', 'tree'];
/** Motifs de remplissage proposés (sous-ensemble courant des valeurs `sparse_infill_pattern` d'OrcaSlicer 2.5). */
export const infillPatterns = ['grid', 'gyroid', 'honeycomb', 'cubic', 'adaptivecubic', 'triangles', 'rectilinear', 'line', 'lightning', 'crosshatch'] as const;
export type InfillPattern = typeof infillPatterns[number];
const fields = ['printer', 'process', 'filament', 'infill', 'supports', 'walls', 'topLayers', 'bottomLayers', 'infillPattern', 'supportFilament', 'supportFilamentScope'];

/** Lit une saisie inconnue (corps JSON) ; lève `slicer-settings` (400) si un champ est absent, en trop ou hors bornes. */
export function sliceSettings(value: unknown): SliceSettings {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new ServiceError(400, 'slicer-settings');
  const input = value as Record<string, unknown>;
  if (Object.keys(input).some(key => !fields.includes(key))) throw new ServiceError(400, 'slicer-settings');
  const name = (field: string) => {
    const text = input[field];
    if (typeof text !== 'string' || text.length < 1 || text.length > 200 || /[;\0\r\n]/.test(text)) throw new ServiceError(400, 'slicer-settings');
    return text;
  };
  const settings: SliceSettings = { printer: name('printer'), process: name('process'), filament: name('filament') };
  const integer = (field: 'infill' | 'walls' | 'topLayers' | 'bottomLayers', min: number, max: number) => {
    const value = input[field];
    if (value === undefined) return;
    if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) throw new ServiceError(400, 'slicer-settings');
    settings[field] = value;
  };
  integer('infill', 0, 100);
  integer('walls', 1, 20);
  integer('topLayers', 0, 50);
  integer('bottomLayers', 0, 50);
  if (input.infillPattern !== undefined) {
    if (!infillPatterns.includes(input.infillPattern as InfillPattern)) throw new ServiceError(400, 'slicer-settings');
    settings.infillPattern = input.infillPattern as InfillPattern;
  }
  if (input.supports !== undefined) {
    if (!supportModes.includes(input.supports as SupportMode)) throw new ServiceError(400, 'slicer-settings');
    settings.supports = input.supports as SupportMode;
  }
  if (input.supportFilamentScope !== undefined && input.supportFilament === undefined) throw new ServiceError(400, 'slicer-settings');
  if (input.supportFilament !== undefined) {
    // Une matière de support distincte n'a de sens qu'avec des supports, et qu'avec une autre matière.
    const support = name('supportFilament');
    if (settings.supports === 'off' || support === settings.filament) throw new ServiceError(400, 'slicer-settings');
    settings.supportFilament = support;
    const scope = input.supportFilamentScope;
    if (scope !== undefined) {
      if (scope !== 'all' && scope !== 'interface') throw new ServiceError(400, 'slicer-settings');
      settings.supportFilamentScope = scope;
    }
  }
  return settings;
}

/**
 * Arguments OrcaSlicer pour ces réglages : profils système par chemin, puis surcharges en ligne de commande (priorité
 * la plus haute). Lève `slicer-profile` (409) si l'imprimante, le réglage ou la matière n'existe pas ou n'est pas compatible.
 */
export function sliceArguments(catalog: SlicerCatalog, profiles: string, settings: SliceSettings): string[] {
  const options = catalog.options(settings.printer);
  const filament = options?.filaments.find(item => item.name === settings.filament);
  if (!options || !options.processes.some(item => item.name === settings.process) || !filament) throw new ServiceError(409, 'slicer-profile');
  const vendor = options.printer.vendor;
  const support = settings.supportFilament === undefined ? null : options.filaments.find(item => item.name === settings.supportFilament);
  if (support === undefined) throw new ServiceError(409, 'slicer-profile');
  const files = [catalog.file(vendor, 'machine', settings.printer), catalog.file(vendor, 'process', settings.process), catalog.file(filament.vendor, 'filament', settings.filament),
    ...(support ? [catalog.file(support.vendor, 'filament', support.name)] : [])];
  if (files.some(file => !file || file.includes(';'))) throw new ServiceError(409, 'slicer-profile');
  const [machine, process, ...materials] = files.map(file => join(profiles, file!));
  // Plusieurs matières : chemins séparés par « ; » (vérifiés sans « ; » ci-dessus), filament 1 = pièce, 2 = supports.
  const args = ['--load-settings', `${machine};${process}`, '--load-filaments', materials.join(';')];
  if (settings.infill !== undefined) args.push(`--sparse-infill-density=${settings.infill}%`);
  if (settings.infillPattern !== undefined) args.push(`--sparse-infill-pattern=${settings.infillPattern}`);
  if (settings.walls !== undefined) args.push(`--wall-loops=${settings.walls}`);
  if (settings.topLayers !== undefined) args.push(`--top-shell-layers=${settings.topLayers}`);
  if (settings.bottomLayers !== undefined) args.push(`--bottom-shell-layers=${settings.bottomLayers}`);
  if (settings.supports === 'off') args.push('--enable-support=0');
  if (settings.supports === 'normal') args.push('--enable-support=1', '--support-type=normal(auto)');
  if (settings.supports === 'tree') args.push('--enable-support=1', '--support-type=tree(auto)');
  if (support) args.push(`--support-filament=${settings.supportFilamentScope === 'interface' ? 0 : 2}`, '--support-interface-filament=2');
  return args;
}
