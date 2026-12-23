// MVP-09.2 · bibliothèque de fichiers FabCore : fichiers déposés dans FabCore (pas sur une machine), envoyés ensuite
// vers UNE machine à la fois, sans lancement. Stockage dans `library/` du dossier de données (inclus dans les
// sauvegardes) : un fichier par entrée, nommé par son identifiant, et `index.json` pour les métadonnées.
import { randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Transform, type Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { ServiceError } from './errors.ts';
import { inspectModel, modelExtension, type ModelSummary } from './model-inspect.ts';

export type LibraryFamily = 'fdm' | 'laser';
export interface LibraryFile {
  id: string;
  /** Nom du fichier, sans dossier, ASCII. */
  name: string;
  size: number;
  family: LibraryFamily;
  uploadedBy: string;
  uploadedAt: string;
  /** Modèle 3D source (STL, 3MF) : résumé lu au dépôt (MVP-13b.2). Absent pour un G-code ou un 3MF déposé avant. */
  model?: ModelSummary;
  /** Fichier produit par le slicer local (MVP-13b.4) : modèle source, profils et estimations d'OrcaSlicer. */
  slice?: SliceOrigin;
}
export interface SliceOrigin {
  /** Fichier source de la bibliothèque, tel qu'il était au tranchage (il peut avoir été retiré depuis). */
  source: { id: string; name: string };
  printer: string;
  process: string;
  filament: string;
  infill?: number;
  supports?: 'profile' | 'off' | 'normal' | 'tree';
  walls?: number;
  topLayers?: number;
  bottomLayers?: number;
  infillPattern?: string;
  /** Nombre de pièces placées à la main sur le plateau (MVP-13b.7). */
  pieces?: number;
  /** Matière des supports et sa portée (MVP-13b.8). */
  supportFilament?: string;
  supportFilamentScope?: 'all' | 'interface';
  /** Changements de matière annoncés par OrcaSlicer. */
  changes?: number;
  /** Estimations d'OrcaSlicer : durée d'impression (s), matière (g), couches. `null` si non fournies. */
  seconds: number | null;
  grams: number | null;
  layers: number | null;
}

/** Extensions acceptées : G-code (FDM ou laser), G-code binaire Prusa, projet 3MF, fichiers GRBL, modèle STL. */
const extension = /\.(gcode|gco|g|gc|nc|bgcode|bgc|3mf|stl)$/i;
export const laserExtension = /\.(gc|nc)$/i;
/** Nom sûr : ASCII imprimable sans dossier, sans espace en bord, 200 caractères au plus. */
export function libraryName(value: unknown): string | null {
  if (typeof value !== 'string' || value.length < 1 || value.length > 200 || !/^[\x20-\x7E]+$/.test(value)) return null;
  if (/[/\\]/.test(value) || value.trim() !== value || value === '.' || value === '..' || value.startsWith('.')) return null;
  return extension.test(value) ? value : null;
}
export const defaultFamily = (name: string): LibraryFamily => laserExtension.test(name) ? 'laser' : 'fdm';

export function createLibrary({ directory, fileLimit = 512 * 1024 * 1024, quota = 10 * 1024 * 1024 * 1024, now = () => new Date() }: { directory?: string | undefined; fileLimit?: number; quota?: number; now?: () => Date } = {}) {
  const base = directory ? join(directory, 'library') : null;
  const indexPath = base ? join(base, 'index.json') : null;
  let files: LibraryFile[] = [];
  if (indexPath) {
    try {
      const saved = JSON.parse(readFileSync(indexPath, 'utf8')) as { files?: LibraryFile[] };
      files = (saved.files ?? []).filter(file => file && typeof file.id === 'string' && /^[a-f0-9-]{36}$/.test(file.id) && libraryName(file.name));
    } catch { files = []; }
  }
  const pathOf = (id: string) => { if (!base || !/^[a-f0-9-]{36}$/.test(id)) throw new ServiceError(404, 'missing'); return join(base, id + '.bin'); };
  function save() {
    if (!indexPath || !base) return;
    const temporary = indexPath + '.tmp';
    writeFileSync(temporary, JSON.stringify({ v: 1, files }), { mode: 0o600 });
    renameSync(temporary, indexPath);
  }
  const used = () => files.reduce((total, file) => total + file.size, 0);

  return {
    limits: () => ({ fileLimit, quota, used: used() }),
    list: (): LibraryFile[] => [...files].sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt)),
    get(id: string): LibraryFile {
      const file = files.find(entry => entry.id === id);
      if (!file) throw new ServiceError(404, 'missing');
      return file;
    },
    /**
     * Enregistre un fichier reçu en flux. Taille annoncée obligatoire et vérifiée ; un nom déjà présent est refusé
     * (pas de remplacement silencieux). Rien n'est gardé en cas d'échec.
     */
    async add(input: { name: string; size: number; family?: LibraryFamily; uploadedBy: string; slice?: SliceOrigin }, body: Readable, signal?: AbortSignal): Promise<LibraryFile> {
      if (!base) throw new ServiceError(503, 'storage-unavailable');
      const name = libraryName(input.name);
      if (!name || (modelExtension.test(name) && input.family === 'laser')) throw new ServiceError(400, 'invalid');
      if (!Number.isSafeInteger(input.size) || input.size < 1) throw new ServiceError(411, 'invalid');
      if (input.size > fileLimit) throw new ServiceError(413, 'file-too-large');
      if (used() + input.size > quota) throw new ServiceError(413, 'file-quota');
      if (files.some(file => file.name.toLowerCase() === name.toLowerCase())) throw new ServiceError(409, 'file-exists');
      mkdirSync(base, { recursive: true, mode: 0o700 });
      const id = randomUUID(), target = pathOf(id), partial = target + '.part';
      let size = 0;
      try {
        await pipeline(body, new Transform({ transform(chunk: Buffer, _encoding, done) {
          size += chunk.length;
          done(size > input.size ? new ServiceError(413, 'file-too-large') : null, chunk);
        } }), createWriteStream(partial, { flags: 'wx', mode: 0o600 }), ...(signal ? [{ signal }] : []));
        if (size !== input.size) throw new ServiceError(400, 'file-truncated');
        // Deux dépôts simultanés du même nom : le second est refusé.
        // Modèle 3D : lu sans rien extraire ni exécuter ; un STL illisible est refusé.
        const model = modelExtension.test(name) ? await inspectModel(partial, name) : undefined;
        if (files.some(file => file.name.toLowerCase() === name.toLowerCase())) throw new ServiceError(409, 'file-exists');
        renameSync(partial, target);
        const file: LibraryFile = { id, name, size, family: input.family ?? defaultFamily(name), uploadedBy: input.uploadedBy, uploadedAt: now().toISOString(), ...(model ? { model } : {}), ...(input.slice ? { slice: input.slice } : {}) };
        files.push(file);
        try { save(); } catch (failure) { files = files.filter(entry => entry.id !== id); rmSync(target, { force: true }); throw failure; }
        return file;
      } catch (failure) {
        rmSync(partial, { force: true });
        throw failure instanceof ServiceError ? failure : new ServiceError(502, 'upload-failed');
      }
    },
    remove(id: string) {
      const file = files.find(entry => entry.id === id);
      if (!file) throw new ServiceError(404, 'missing');
      files = files.filter(entry => entry.id !== id);
      save();
      rmSync(pathOf(id), { force: true });
    },
    /** Nom libre (insensible à la casse) : le nom proposé, sinon suivi de `-2`, `-3`… avant l'extension. */
    freeName(name: string, extension: string): string {
      const taken = new Set(files.map(file => file.name.toLowerCase()));
      for (let index = 1; index < 1000; index++) {
        const candidate = (index === 1 ? name : `${name}-${index}`) + extension;
        if (!taken.has(candidate.toLowerCase())) return candidate;
      }
      throw new ServiceError(409, 'file-exists');
    },
    /** Chemin du fichier sur le disque, lu sans copie par le slicer local (jamais modifié). */
    path(id: string): string {
      const file = files.find(entry => entry.id === id);
      if (!file) throw new ServiceError(404, 'missing');
      const path = pathOf(id);
      try { if (statSync(path).size !== file.size) throw new Error('size'); } catch { throw new ServiceError(404, 'missing'); }
      return path;
    },
    /** Lecture du fichier (téléchargement, envoi vers une machine). */
    open(id: string): { file: LibraryFile; stream: () => Readable } {
      const file = files.find(entry => entry.id === id);
      if (!file) throw new ServiceError(404, 'missing');
      const path = pathOf(id);
      try { if (statSync(path).size !== file.size) throw new Error('size'); } catch { throw new ServiceError(404, 'missing'); }
      return { file, stream: () => createReadStream(path) };
    },
  };
}
export type Library = ReturnType<typeof createLibrary>;
