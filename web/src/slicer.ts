// Slicer local facultatif (MVP-13b.4) : choix proposés par défaut et dernier choix mémorisé par imprimante, dans ce
// navigateur. Le serveur revérifie chaque réglage contre les profils installés.
import type { SliceSettings, SlicerOptions, SlicerPrinter } from './api.ts';

/** Motifs proposés : mêmes valeurs que le serveur (`src/application/slicer/settings.ts`). */
export const infillPatterns = ['grid', 'gyroid', 'honeycomb', 'cubic', 'adaptivecubic', 'triangles', 'rectilinear', 'line', 'lightning', 'crosshatch'] as const;
export const supportModes = ['profile', 'off', 'normal', 'tree'] as const;

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem'>;
type Memory = { printer?: string; byPrinter?: Record<string, Omit<SliceSettings, 'printer'>> };
const KEY = 'fabcore.slicer.v1';
const read = (storage: Storage | null): Memory => {
  try { const value = JSON.parse(storage?.getItem(KEY) ?? '{}') as unknown; return value && typeof value === 'object' ? value as Memory : {}; } catch { return {}; }
};

/** Dernière imprimante choisie, si elle est toujours proposée. */
export function lastPrinter(storage: Storage | null, printers: SlicerPrinter[]): string {
  const printer = read(storage).printer;
  return printer && printers.some(item => item.name === printer) ? printer : '';
}

/** Réglages de départ pour une imprimante : dernier choix encore compatible, sinon 0,20 mm et PLA générique. */
export function initialSettings(storage: Storage | null, options: SlicerOptions): SliceSettings {
  const saved = read(storage).byPrinter?.[options.printer.name];
  const process = saved && options.processes.some(item => item.name === saved.process) ? saved.process
    : (options.processes.find(item => item.layerHeight === 0.2) ?? options.processes[0])?.name ?? '';
  const filament = saved && options.filaments.some(item => item.name === saved.filament) ? saved.filament
    : (options.filaments.find(item => item.generic && item.type === 'PLA') ?? options.filaments.find(item => item.type === 'PLA') ?? options.filaments[0])?.name ?? '';
  const settings: SliceSettings = { printer: options.printer.name, process, filament };
  if (saved) {
    for (const key of ['infill', 'walls', 'topLayers', 'bottomLayers'] as const) if (typeof saved[key] === 'number') settings[key] = saved[key];
    if (saved.supports && (supportModes as readonly string[]).includes(saved.supports)) settings.supports = saved.supports;
    if (saved.infillPattern && (infillPatterns as readonly string[]).includes(saved.infillPattern)) settings.infillPattern = saved.infillPattern;
    // Matière des supports : gardée seulement si elle est encore proposée, différente de la matière choisie et avec des supports.
    if (saved.supportFilament && saved.supportFilament !== settings.filament && settings.supports !== 'off' && options.filaments.some(item => item.name === saved.supportFilament)) {
      settings.supportFilament = saved.supportFilament;
      if (saved.supportFilamentScope === 'interface') settings.supportFilamentScope = 'interface';
    }
  }
  return settings;
}

/** Mémorise le choix (imprimante et réglages) pour le prochain tranchage. */
export function remember(storage: Storage | null, settings: SliceSettings) {
  const memory = read(storage);
  const { printer, ...rest } = settings;
  try { storage?.setItem(KEY, JSON.stringify({ printer, byPrinter: { ...memory.byPrinter, [printer]: rest } })); } catch { /* stockage plein ou refusé */ }
}

/** Champ numérique facultatif : vide = valeur du réglage choisi ; hors bornes = invalide. */
export function optionalInteger(text: string, min: number, max: number): number | undefined | null {
  if (text.trim() === '') return undefined;
  const value = Number(text);
  return Number.isInteger(value) && value >= min && value <= max ? value : null;
}

/** Imprimantes groupées par constructeur, filtrées par une recherche libre. */
export function printerGroups(printers: SlicerPrinter[], query: string, locale: string): [string, SlicerPrinter[]][] {
  const needle = query.trim().toLocaleLowerCase(locale);
  const groups = new Map<string, SlicerPrinter[]>();
  for (const printer of printers) {
    if (needle && !printer.name.toLocaleLowerCase(locale).includes(needle)) continue;
    groups.set(printer.vendor, [...groups.get(printer.vendor) ?? [], printer]);
  }
  return [...groups].sort(([a], [b]) => a.localeCompare(b, locale));
}

/** Durée estimée lisible : « 2 h 05 min », « 12 min ». */
export function estimatedDuration(seconds: number | null): { hours: number; minutes: number } | null {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return null;
  const minutes = Math.round(seconds / 60);
  return { hours: Math.floor(minutes / 60), minutes: minutes % 60 };
}
