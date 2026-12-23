// MVP-13b.7 · placement des pièces sur le plateau, partagé par la vue 3D et le serveur : le serveur écrit le 3MF
// transmis à OrcaSlicer (`--arrange 0`) avec exactement les matrices que la vue affiche.
import type { Matrix, Mesh } from './mesh.ts';

/** Une pièce : un modèle de la bibliothèque, sa rotation, son échelle et le centre de son empreinte sur le plateau. */
export interface PlacementItem {
  file: string;
  /** Centre de l'empreinte au sol, en mm, dans le repère du plateau de l'imprimante. */
  x: number;
  y: number;
  /** Rotation 3 × 3 (vecteurs ligne), orthonormée et directe. */
  rotation: number[];
  /** Échelle uniforme (1 = taille d'origine). */
  scale: number;
}
export const placementLimits = { items: 50, scale: [0.01, 100], position: 5000 } as const;
export const noRotation = [1, 0, 0, 0, 1, 0, 0, 0, 1];

/** Rotation autour d'un axe, en degrés (vecteurs ligne). Composée à droite : `compose(r, axisRotation(...))`. */
export function axisRotation(axis: 'x' | 'y' | 'z', degrees: number): number[] {
  const angle = degrees * Math.PI / 180, c = Math.cos(angle), s = Math.sin(angle);
  const round = (value: number) => Math.abs(value) < 1e-12 ? 0 : value;
  const m = axis === 'x' ? [1, 0, 0, 0, c, s, 0, -s, c] : axis === 'y' ? [c, 0, -s, 0, 1, 0, s, 0, c] : [c, s, 0, -s, c, 0, 0, 0, 1];
  return m.map(round);
}
/** `a` puis `b` (3 × 3, vecteurs ligne). */
export function compose(a: number[], b: number[]): number[] {
  const out: number[] = [];
  for (let row = 0; row < 3; row++) for (let column = 0; column < 3; column++)
    out.push(a[row * 3]! * b[column]! + a[row * 3 + 1]! * b[3 + column]! + a[row * 3 + 2]! * b[6 + column]!);
  return out;
}
/** Rotation qui amène la direction `normal` (déjà tournée) vers le bas (-Z) : « poser sur cette face ». */
export function faceDown(normal: [number, number, number]): number[] {
  const length = Math.hypot(...normal);
  if (!(length > 0)) return noRotation;
  const [x, y, z] = normal.map(value => value / length) as [number, number, number];
  // Axe = n × (-Z) = (-y, x, 0) ; angle = acos(n · -Z).
  const axis = [-y, x, 0], sin = Math.hypot(axis[0]!, axis[1]!), cos = -z;
  if (sin < 1e-9) return cos > 0 ? noRotation : [1, 0, 0, 0, -1, 0, 0, 0, -1];
  const [u, v] = [axis[0]! / sin, axis[1]! / sin], t = 1 - cos;
  // Rodrigues (vecteurs colonne), puis transposée pour la convention ligne.
  const column = [t * u * u + cos, t * u * v, v * sin, t * u * v, t * v * v + cos, -u * sin, -v * sin, u * sin, cos];
  return [column[0]!, column[3]!, column[6]!, column[1]!, column[4]!, column[7]!, column[2]!, column[5]!, column[8]!];
}

/** Rotation valable : orthonormée à 10⁻³ près et directe (pas de miroir). */
export function validRotation(rotation: unknown): rotation is number[] {
  if (!Array.isArray(rotation) || rotation.length !== 9 || rotation.some(value => typeof value !== 'number' || !Number.isFinite(value))) return false;
  const r = rotation as number[];
  for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) {
    const dot = r[a * 3]! * r[b * 3]! + r[a * 3 + 1]! * r[b * 3 + 1]! + r[a * 3 + 2]! * r[b * 3 + 2]!;
    if (Math.abs(dot - (a === b ? 1 : 0)) > 1e-3) return false;
  }
  const det = r[0]! * (r[4]! * r[8]! - r[5]! * r[7]!) - r[1]! * (r[3]! * r[8]! - r[5]! * r[6]!) + r[2]! * (r[3]! * r[7]! - r[4]! * r[6]!);
  return det > 0;
}

/** Lit une saisie inconnue ; `null` si elle est invalide (nombre de pièces, identifiants, bornes, rotation). */
export function placementItems(value: unknown): PlacementItem[] | null {
  if (!Array.isArray(value) || value.length < 1 || value.length > placementLimits.items) return null;
  const items: PlacementItem[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const item = raw as Record<string, unknown>;
    if (Object.keys(item).some(key => !['file', 'x', 'y', 'rotation', 'scale'].includes(key))) return null;
    const { file, x, y, rotation, scale } = item;
    if (typeof file !== 'string' || !/^[a-f0-9-]{36}$/.test(file)) return null;
    if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) > placementLimits.position || Math.abs(y) > placementLimits.position) return null;
    if (typeof scale !== 'number' || !(scale >= placementLimits.scale[0] && scale <= placementLimits.scale[1])) return null;
    if (!validRotation(rotation)) return null;
    items.push({ file, x, y, rotation: [...rotation], scale });
  }
  return items;
}

export interface Footprint { minX: number; maxX: number; minY: number; maxY: number; height: number }

/**
 * Matrice 3MF d'une pièce : rotation et échelle autour du centre du maillage, puis pose au sol (z min = 0) et centre de
 * l'empreinte en (`x`, `y`). Renvoie aussi l'empreinte au sol, pour l'affichage et les contrôles.
 */
export function placementMatrix(mesh: Mesh, item: Pick<PlacementItem, 'x' | 'y' | 'rotation' | 'scale'>): { matrix: Matrix; footprint: Footprint } {
  const shape = orientedBounds(mesh, item.rotation, item.scale);
  const r = item.rotation.map(value => value * item.scale);
  const offset = [item.x - (shape.minX + shape.maxX) / 2, item.y - (shape.minY + shape.maxY) / 2, -shape.minZ];
  return {
    matrix: [...r, offset[0]!, offset[1]!, offset[2]!],
    footprint: { minX: shape.minX + offset[0]!, maxX: shape.maxX + offset[0]!, minY: shape.minY + offset[1]!, maxY: shape.maxY + offset[1]!, height: shape.maxZ - shape.minZ },
  };
}
/** Boîte du maillage tourné et mis à l'échelle (avant placement). */
export function orientedBounds(mesh: Mesh, rotation: number[], scale: number) {
  const r = rotation.map(value => value * scale), v = mesh.vertices;
  let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let at = 0; at < v.length; at += 3) {
    const x = v[at]!, y = v[at + 1]!, z = v[at + 2]!;
    const px = x * r[0]! + y * r[3]! + z * r[6]!, py = x * r[1]! + y * r[4]! + z * r[7]!, pz = x * r[2]! + y * r[5]! + z * r[8]!;
    if (px < minX) minX = px; if (px > maxX) maxX = px;
    if (py < minY) minY = py; if (py > maxY) maxY = py;
    if (pz < minZ) minZ = pz; if (pz > maxZ) maxZ = pz;
  }
  return { minX, minY, minZ, maxX, maxY, maxZ };
}

/** Rectangle imprimable d'une imprimante (profil `printable_area`) et hauteur. */
export interface Bed { minX: number; minY: number; maxX: number; maxY: number; height: number }
/** Empreinte entièrement sur le plateau (tolérance 0,01 mm). */
export const onBed = (footprint: Footprint, bed: Bed) => footprint.minX >= bed.minX - 0.01 && footprint.maxX <= bed.maxX + 0.01 &&
  footprint.minY >= bed.minY - 0.01 && footprint.maxY <= bed.maxY + 0.01 && footprint.height <= bed.height + 0.01;
