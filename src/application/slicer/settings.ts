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
}

const supportModes: readonly SupportMode[] = ['profile', 'off', 'normal', 'tree'];

/** Lit une saisie inconnue (corps JSON) ; lève `slicer-settings` (400) si un champ est absent, en trop ou hors bornes. */
export function sliceSettings(value: unknown): SliceSettings {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new ServiceError(400, 'slicer-settings');
  const input = value as Record<string, unknown>;
  if (Object.keys(input).some(key => !['printer', 'process', 'filament', 'infill', 'supports'].includes(key))) throw new ServiceError(400, 'slicer-settings');
  const name = (field: string) => {
    const text = input[field];
    if (typeof text !== 'string' || text.length < 1 || text.length > 200 || /[;\0\r\n]/.test(text)) throw new ServiceError(400, 'slicer-settings');
    return text;
  };
  const settings: SliceSettings = { printer: name('printer'), process: name('process'), filament: name('filament') };
  if (input.infill !== undefined) {
    if (typeof input.infill !== 'number' || !Number.isInteger(input.infill) || input.infill < 0 || input.infill > 100) throw new ServiceError(400, 'slicer-settings');
    settings.infill = input.infill;
  }
  if (input.supports !== undefined) {
    if (!supportModes.includes(input.supports as SupportMode)) throw new ServiceError(400, 'slicer-settings');
    settings.supports = input.supports as SupportMode;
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
  const files = [catalog.file(vendor, 'machine', settings.printer), catalog.file(vendor, 'process', settings.process), catalog.file(filament.vendor, 'filament', settings.filament)];
  if (files.some(file => !file || file.includes(';'))) throw new ServiceError(409, 'slicer-profile');
  const [machine, process, material] = files.map(file => join(profiles, file!));
  const args = ['--load-settings', `${machine};${process}`, '--load-filaments', material!];
  if (settings.infill !== undefined) args.push(`--sparse-infill-density=${settings.infill}%`);
  if (settings.supports === 'off') args.push('--enable-support=0');
  if (settings.supports === 'normal') args.push('--enable-support=1', '--support-type=normal(auto)');
  if (settings.supports === 'tree') args.push('--enable-support=1', '--support-type=tree(auto)');
  return args;
}
