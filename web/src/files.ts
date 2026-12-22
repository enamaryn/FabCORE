import type { MachineData } from './types.ts';
/** Support d'un fichier (MVP-09.4) ; `fabcore` = copie gardée par FabCore, distincte de l'inventaire natif. */
export const fileStorageIds = ['internal', 'sd', 'usb', 'cache', 'machine', 'fabcore'] as const;
export type FileStorage = typeof fileStorageIds[number];
export const isFileStorage = (value: unknown): value is FileStorage => fileStorageIds.includes(value as FileStorage);
export interface MachineFile { path: string; size: number | null; modified: number | null; storage: FileStorage }
export interface FileInventory { files: MachineFile[]; truncated: boolean; limit: number }
export type FileSort = 'newest' | 'oldest' | 'name';
export const fileBaseName = (path: string) => path.split('/').at(-1)!;
export const binaryGcode = (path: string) => /\.(bgcode|bgc)$/i.test(path);
export function safeFilePath(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 255 && /^[\x20-\x7e]+$/.test(value) && !value.includes('\\') && !value.split('/').some(p => !p || p === '.' || p === '..' || p.trim() !== p) && /\.(gcode|gco|g|gc|nc|3mf|bgcode|bgc)$/i.test(value);
}
/** Supports présents dans une liste, dans l'ordre de première apparition (filtre « Support »). */
export const listedStorages = (files: MachineFile[]) => [...new Set(files.map(file => file.storage))];
/**
 * MVP-09.5 : le visualiseur n'ouvre que les formats dont FabCore connaît le parseur (G-code texte ou binaire Prusa,
 * projets 3MF de la P2S), pour les familles FDM et laser. Une future famille (résine, CNC…) ou un format natif
 * n'en hérite pas du seul fait que la machine accepte du G-code.
 */
export function viewableFile(machine: MachineData, path: string) {
  const family = machine.capabilities?.fileFamily ?? 'fdm';
  if (family !== 'fdm' && family !== 'laser') return false;
  return /\.(gcode|gco|g|gc|nc|bgcode|bgc)$/i.test(path) || (/\.3mf$/i.test(path) && machine.capabilities?.projects === true);
}
export function filePage(files: MachineFile[], query: string, sort: FileSort, page: number, size: number, locale: string, storage: FileStorage | '' = '') {
  const needle = query.trim().toLocaleLowerCase(locale);
  const byName = (a: MachineFile, b: MachineFile) => a.path.localeCompare(b.path, locale, { numeric: true, sensitivity: 'base' });
  const rows = files.filter(f => (!storage || f.storage === storage) && f.path.toLocaleLowerCase(locale).includes(needle)).sort((a, b) => {
    if (sort === 'name') return byName(a, b);
    if (a.modified === null || b.modified === null) return a.modified === b.modified ? byName(a, b) : a.modified === null ? 1 : -1;
    return (sort === 'oldest' ? a.modified - b.modified : b.modified - a.modified) || byName(a, b);
  });
  const pageSize = size === 20 ? 20 : 5, pages = Math.max(1, Math.ceil(rows.length / pageSize));
  const current = Math.max(0, Math.min(Number.isInteger(page) ? page : 0, pages - 1)), start = current * pageSize;
  return { rows: rows.slice(start, start + pageSize), count: rows.length, pages, start, page: current };
}
export const downloadHref = (id: string, path: string) => '/api/machines/' + encodeURIComponent(id) + '/file?download=1&path=' + encodeURIComponent(path);
// Visualiseur React (MIG-06.2.2) : chemin encodé dans le fragment, validé par parseRoute.
export const viewerHref = (id: string, path: string, follow = false) => '#machine/' + id + '/view/' + encodeURIComponent(path) + (follow ? '/follow' : '');
export const localViewerHref = (id: string) => '#machine/' + id + '/view-local';
export function uploadProblem(machine: MachineData, file: { name: string; size: number }): string | null {
  const name = file.name;
  const allowed = machine.kind === 'longer-ray5' ? /^[A-Za-z0-9 _.()-]+\.(gcode|gco|g|gc|nc)$/i
    : machine.kind === 'prusalink' ? /\.(gcode|gco|g|bgcode|bgc)$/i
    : machine.capabilities?.projects ? /\.(gcode|gco|g|3mf)$/i : /\.(gcode|gco|g)$/i;
  if (name.length > 200 || !safeFilePath(name) || name.includes('/') || !allowed.test(name)) return 'invalid-name';
  return !Number.isSafeInteger(file.size) || file.size < 1 || file.size > (machine.kind === 'longer-ray5' ? 16 : 512) * 1024 * 1024 ? 'file-too-large' : null;
}
export function fileError(error: unknown): string {
  const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
  return ['canvas-invalid', 'ams-invalid', 'files-unavailable', 'file-too-large', 'file-exists', 'file-quota', 'upload-busy', 'upload-rejected', 'upload-failed', 'upload-unknown', 'upload-proxy-limit', 'command-state', 'command-busy', 'command-rejected', 'command-unconfirmed', 'bambu-authorization', 'forbidden', 'sign-in', 'project-format', 'project-multiple-plates', 'project-no-gcode', 'missing', 'invalid', 'invalid-name'].includes(code) ? code : 'command-unconfirmed';
}
