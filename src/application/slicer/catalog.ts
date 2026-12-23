// MVP-13b.3 · catalogue des profils du slicer local (OrcaSlicer). Lit les profils système JSON livrés avec la version
// installée (`resources/profiles` de la même étiquette) : imprimantes, réglages d'impression et matières compatibles.
// Lecture seule et paresseuse : l'index des constructeurs au premier appel, le détail d'un constructeur à la demande.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';

export interface SlicerPrinter {
  /** Nom exact du profil machine OrcaSlicer, par exemple « Elegoo Centauri Carbon 2 0.4 nozzle ». */
  name: string;
  vendor: string;
  /** Modèle commercial (`printer_model`). */
  model: string;
  /** Diamètre de buse en mm (`printer_variant` ou `nozzle_diameter`). */
  nozzle: string;
}
export interface SlicerProcess { name: string; layerHeight: number | null }
export interface SlicerFilament { name: string; type: string; vendor: string; generic: boolean }
/** Zone imprimable (profil `printable_area`, rectangle englobant) et hauteur, en mm ; `null` si le profil ne la donne pas. */
export interface SlicerBed { minX: number; minY: number; maxX: number; maxY: number; height: number }
export interface PrinterOptions { printer: SlicerPrinter; processes: SlicerProcess[]; filaments: SlicerFilament[]; bed: SlicerBed | null }

type Preset = Record<string, unknown> & { name?: string; inherits?: string; instantiation?: string; compatible_printers?: unknown };
type Kind = 'machine' | 'process' | 'filament';
const LIBRARY = 'OrcaFilamentLibrary';
const text = (value: unknown) => Array.isArray(value) ? String(value[0] ?? '') : typeof value === 'string' ? value : '';

export function createSlicerCatalog(directory: string) {
  const root = resolve(directory);
  /** Constructeur → (type:nom → fichier). Les noms de base (`fdm_process_common`…) se répètent d'un constructeur à l'autre. */
  let index: Map<string, Map<string, string>> | null = null, printers: SlicerPrinter[] | null = null;
  const presets = new Map<string, Preset | null>();

  /** Fichier du catalogue : toujours sous le dossier des profils, jamais ailleurs. */
  function read(path: string): Preset | null {
    const full = resolve(root, path);
    if (full !== root && !full.startsWith(root + sep)) return null;
    try {
      if (statSync(full).size > 2 * 1024 * 1024) return null;
      const value = JSON.parse(readFileSync(full, 'utf8')) as unknown;
      return value && typeof value === 'object' && !Array.isArray(value) ? value as Preset : null;
    } catch { return null; }
  }
  function load(): Map<string, Map<string, string>> {
    if (index) return index;
    index = new Map();
    let vendors: string[];
    try { vendors = readdirSync(root).filter(name => name.endsWith('.json')).map(name => name.slice(0, -5)).sort(); } catch { vendors = []; }
    for (const vendor of vendors) {
      const manifest = read(vendor + '.json');
      if (!manifest) continue;
      const files = new Map<string, string>();
      for (const [list, kind] of [['machine_list', 'machine'], ['process_list', 'process'], ['filament_list', 'filament']] as const) {
        const entries = manifest[list];
        if (!Array.isArray(entries)) continue;
        for (const entry of entries as Array<{ name?: unknown; sub_path?: unknown }>) {
          if (typeof entry?.name === 'string' && typeof entry.sub_path === 'string' && !files.has(kind + ':' + entry.name)) files.set(kind + ':' + entry.name, join(vendor, entry.sub_path));
        }
      }
      index.set(vendor, files);
    }
    return index;
  }
  /** Profil d'un constructeur ; un parent absent est cherché dans la bibliothèque de matières OrcaSlicer. */
  function preset(vendor: string, kind: Kind, name: string): Preset | null {
    for (const owner of vendor === LIBRARY ? [vendor] : [vendor, LIBRARY]) {
      const key = owner + '/' + kind + ':' + name;
      if (!presets.has(key)) { const path = load().get(owner)?.get(kind + ':' + name); presets.set(key, path ? read(path) : null); }
      const value = presets.get(key);
      if (value) return value;
    }
    return null;
  }
  /** Valeur d'une clé, héritage compris (profondeur bornée). */
  function inherited(vendor: string, kind: Kind, name: string, key: string): unknown {
    let current = preset(vendor, kind, name);
    for (let depth = 0; current && depth < 12; depth++) {
      if (key in current) return current[key];
      current = typeof current.inherits === 'string' && current.inherits ? preset(vendor, kind, current.inherits) : null;
    }
    return undefined;
  }
  const names = (vendor: string, kind: Kind) => [...(load().get(vendor)?.keys() ?? [])].filter(key => key.startsWith(kind + ':')).map(key => key.slice(kind.length + 1));
  const selectable = (vendor: string, kind: Kind, name: string) => preset(vendor, kind, name)?.instantiation === 'true';
  /**
   * Compatibilité d'un réglage ou d'une matière avec une imprimante, comme OrcaSlicer : liste explicite, sinon condition
   * (`printer_notes=~/…/`, `printer_notes!~/…/`, `nozzle_diameter[0]==0.4`, option booléenne, reliés par `and`), sinon
   * compatible avec tout. Une condition hors de cette grammaire est jugée incompatible plutôt que devinée.
   */
  function fits(vendor: string, kind: Kind, name: string, printer: SlicerPrinter): boolean {
    const list = inherited(vendor, kind, name, 'compatible_printers');
    if (Array.isArray(list) && list.length) return list.includes(printer.name);
    const condition = text(inherited(vendor, kind, name, 'compatible_printers_condition')).trim();
    return !condition || matches(condition, printer);
  }
  function matches(condition: string, printer: SlicerPrinter): boolean {
    const notes = text(inherited(printer.vendor, 'machine', printer.name, 'printer_notes'));
    const nozzle = Number(text(inherited(printer.vendor, 'machine', printer.name, 'nozzle_diameter')));
    return condition.split(/\s+and\s+/).every(term => {
      const pattern = /^printer_notes\s*(=~|!~)\s*\/(.*)\/$/.exec(term);
      if (pattern) {
        try { return new RegExp(pattern[2]!, 's').test(notes) === (pattern[1] === '=~'); } catch { return false; }
      }
      const diameter = /^nozzle_diameter\[0\]\s*==\s*([0-9.]+)$/.exec(term);
      if (diameter) return Math.abs(nozzle - Number(diameter[1])) < 1e-6;
      if (/^[a-z_]+$/.test(term)) return ['1', 'true'].includes(text(inherited(printer.vendor, 'machine', printer.name, term)));
      return false;
    });
  }

  function listPrinters(): SlicerPrinter[] {
    if (printers) return printers;
    printers = [];
    for (const vendor of load().keys()) {
      for (const name of names(vendor, 'machine')) {
        const value = preset(vendor, 'machine', name);
        if (value?.instantiation !== 'true') continue;
        const model = text(inherited(vendor, 'machine', name, 'printer_model')) || name;
        const nozzle = text(value.printer_variant) || text(inherited(vendor, 'machine', name, 'nozzle_diameter'));
        printers.push({ name, vendor, model, nozzle });
      }
    }
    printers.sort((a, b) => a.vendor.localeCompare(b.vendor) || a.model.localeCompare(b.model) || Number(a.nozzle) - Number(b.nozzle));
    return printers;
  }

  function bedOf(printer: SlicerPrinter): SlicerBed | null {
    const area = inherited(printer.vendor, 'machine', printer.name, 'printable_area');
    const points = (Array.isArray(area) ? area : []).map(point => /^\s*(-?[\d.]+)\s*x\s*(-?[\d.]+)\s*$/.exec(String(point))).filter(match => match).map(match => [Number(match![1]), Number(match![2])] as const);
    const height = Number(text(inherited(printer.vendor, 'machine', printer.name, 'printable_height')));
    if (points.length < 3 || points.some(([x, y]) => !Number.isFinite(x) || !Number.isFinite(y)) || !(height > 0)) return null;
    const xs = points.map(point => point[0]), ys = points.map(point => point[1]);
    return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys), height };
  }

  return {
    /** Le dossier contient au moins un profil machine sélectionnable. */
    available: () => listPrinters().length > 0,
    printers: () => listPrinters(),
    /** Réglages et matières proposés pour une imprimante ; `null` si l'imprimante n'est pas un profil sélectionnable. */
    options(printerName: string): PrinterOptions | null {
      const printer = listPrinters().find(item => item.name === printerName);
      if (!printer) return null;
      const processes: SlicerProcess[] = [], filaments: SlicerFilament[] = [];
      for (const name of names(printer.vendor, 'process')) {
        if (!selectable(printer.vendor, 'process', name) || !fits(printer.vendor, 'process', name, printer)) continue;
        const height = Number(text(inherited(printer.vendor, 'process', name, 'layer_height')));
        processes.push({ name, layerHeight: Number.isFinite(height) && height > 0 ? height : null });
      }
      for (const vendor of printer.vendor === LIBRARY ? [LIBRARY] : [printer.vendor, LIBRARY]) {
        for (const name of names(vendor, 'filament')) {
          // Bibliothèque OrcaSlicer : seules les matières « Generic » sont proposées, pas les centaines de marques.
          const generic = vendor === LIBRARY;
          if (!selectable(vendor, 'filament', name) || (generic && !name.startsWith('Generic ')) || !fits(vendor, 'filament', name, printer)) continue;
          filaments.push({ name, type: text(inherited(vendor, 'filament', name, 'filament_type')) || '?', vendor, generic });
        }
      }
      processes.sort((a, b) => (a.layerHeight ?? 0) - (b.layerHeight ?? 0) || a.name.localeCompare(b.name));
      filaments.sort((a, b) => Number(a.generic) - Number(b.generic) || a.type.localeCompare(b.type) || a.name.localeCompare(b.name));
      return { printer, processes, filaments, bed: bedOf(printer) };
    },
    /** Fichier JSON d'un profil sélectionnable, relatif au dossier des profils, pour la ligne de commande. */
    file(vendor: string, kind: Kind, name: string): string | null {
      const path = load().get(vendor)?.get(kind + ':' + name) ?? (vendor !== LIBRARY ? load().get(LIBRARY)?.get(kind + ':' + name) : undefined);
      return path && selectable(vendor, kind, name) ? relative(root, resolve(root, path)) : null;
    },
  };
}
export type SlicerCatalog = ReturnType<typeof createSlicerCatalog>;
