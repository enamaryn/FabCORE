// MVP-13b.7 · règles de la vue du plateau, sans three.js : lecture des modèles, nouvelles pièces, contrôles avant
// tranchage. Les matrices sont celles du serveur (`src/domain/placement.ts`), pour que l'aperçu et le fichier tranché
// soient identiques.
import { meshTriangleLimit, parse3mf, parseStl, type Mesh } from '../../src/domain/mesh.ts';
import { onBed, noRotation, placementLimits, placementMatrix, type Bed, type Footprint, type PlacementItem } from '../../src/domain/placement.ts';
import { readZipTexts } from './viewer/zip.ts';

export type { Bed, Footprint, PlacementItem };

/** Maillage d'un modèle de la bibliothèque (STL ou 3MF source). */
export async function placementMesh(buffer: ArrayBuffer, format: 'stl' | '3mf'): Promise<Mesh> {
  const mesh = format === 'stl' ? parseStl(new Uint8Array(buffer)) : parse3mf(await readZipTexts(buffer, name => /\.model$/i.test(name)));
  if (mesh.triangles.length / 3 > meshTriangleLimit) throw new Error('mesh-too-large');
  return mesh;
}

/** Nouvelle pièce au centre du plateau, ou décalée à droite de la dernière quand il y en a déjà. */
export function newPiece(file: string, bed: Bed, after?: { item: PlacementItem; footprint: Footprint } | null, mesh?: Mesh, shape?: Pick<PlacementItem, 'rotation' | 'scale'>): PlacementItem {
  const center = { x: (bed.minX + bed.maxX) / 2, y: (bed.minY + bed.maxY) / 2 };
  const item: PlacementItem = { file, ...center, rotation: [...(shape?.rotation ?? noRotation)], scale: shape?.scale ?? 1 };
  if (!after || !mesh) return item;
  const width = placementMatrix(mesh, item).footprint;
  const x = after.footprint.maxX + 5 + (width.maxX - width.minX) / 2;
  return { ...item, x: round(x), y: after.item.y };
}
export const round = (value: number) => Math.round(value * 10) / 10;

export type PieceCheck = 'ok' | 'off-bed' | 'loading';
/** État de chaque pièce : chargée et entièrement sur le plateau. */
export function pieceChecks(pieces: PlacementItem[], meshes: ReadonlyMap<string, Mesh>, bed: Bed): { checks: PieceCheck[]; footprints: (Footprint | null)[] } {
  const footprints = pieces.map(item => { const mesh = meshes.get(item.file); return mesh ? placementMatrix(mesh, item).footprint : null; });
  return { footprints, checks: footprints.map(footprint => footprint === null ? 'loading' : onBed(footprint, bed) ? 'ok' : 'off-bed') };
}
export const canAddPiece = (pieces: PlacementItem[]) => pieces.length < placementLimits.items;
export const scaleBounds = placementLimits.scale;

/** Matrice 3MF (vecteurs ligne, 12 valeurs) vers l'ordre de `Matrix4.set` (ligne par ligne, vecteurs colonne). */
export function matrix4Elements(m: number[]): [number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number] {
  return [m[0]!, m[3]!, m[6]!, m[9]!, m[1]!, m[4]!, m[7]!, m[10]!, m[2]!, m[5]!, m[8]!, m[11]!, 0, 0, 0, 1];
}
