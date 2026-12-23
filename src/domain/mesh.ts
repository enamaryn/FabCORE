// MVP-13b.7 · lecture des maillages STL et 3MF, partagée par le serveur (préparation du 3MF transmis à OrcaSlicer) et
// par la vue 3D du plateau. Fonctions pures sur des octets ou des textes déjà extraits : aucun accès disque ni réseau.

export interface Mesh {
  /** Coordonnées x, y, z à la suite, en mm. */
  vertices: Float32Array;
  /** Trois indices de sommet par triangle. */
  triangles: Uint32Array;
}
export class MeshError extends Error {}

/** Au-delà, le placement n'est pas proposé (mémoire du navigateur et du serveur). */
export const meshTriangleLimit = 3_000_000;

/**
 * Sommets identiques fusionnés : un STL répète chaque sommet dans chaque triangle ; sans fusion, le maillage écrit dans
 * un 3MF n'est plus fermé et OrcaSlicer le tranche mal (« première couche vide », constaté avec OrcaSlicer 2.5.4).
 */
export function weld(soup: Float32Array): Mesh {
  const index = new Map<string, number>(), vertices: number[] = [], triangles = new Uint32Array(soup.length / 3);
  for (let at = 0, corner = 0; at < soup.length; at += 3, corner++) {
    const key = soup[at] + ',' + soup[at + 1] + ',' + soup[at + 2];
    let found = index.get(key);
    if (found === undefined) { found = vertices.length / 3; index.set(key, found); vertices.push(soup[at]!, soup[at + 1]!, soup[at + 2]!); }
    triangles[corner] = found;
  }
  return { vertices: Float32Array.from(vertices), triangles };
}

/** STL binaire (taille exacte 84 + 50 × n) ou ASCII, sommets identiques fusionnés. */
export function parseStl(data: Uint8Array): Mesh {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const count = data.byteLength >= 84 ? view.getUint32(80, true) : -1;
  if (count >= 0 && data.byteLength === 84 + count * 50) {
    if (count > meshTriangleLimit) throw new MeshError('mesh-too-large');
    const vertices = new Float32Array(count * 9);
    for (let index = 0; index < count; index++) {
      const at = 84 + index * 50 + 12;
      for (let value = 0; value < 9; value++) vertices[index * 9 + value] = view.getFloat32(at + value * 4, true);
    }
    return weld(vertices);
  }
  const text = new TextDecoder().decode(data);
  const numbers: number[] = [];
  for (const match of text.matchAll(/vertex\s+(\S+)\s+(\S+)\s+(\S+)/g)) {
    numbers.push(Number(match[1]), Number(match[2]), Number(match[3]));
    if (numbers.length > meshTriangleLimit * 9) throw new MeshError('mesh-too-large');
  }
  const usable = numbers.length - numbers.length % 9;
  if (!usable || numbers.slice(0, usable).some(value => !Number.isFinite(value))) throw new MeshError('model-unreadable');
  return weld(Float32Array.from(numbers.slice(0, usable)));
}

const attributes = (tag: string) => {
  const values = new Map<string, string>();
  for (const match of tag.matchAll(/([A-Za-z_][\w.-]*(?::[\w.-]+)?)\s*=\s*"([^"]*)"/g)) values.set(match[1]!, match[2]!);
  return values;
};

/** Matrice 3MF : 12 nombres `m00 m01 m02 m10 m11 m12 m20 m21 m22 m30 m31 m32`, vecteurs ligne (x' = x·m00 + y·m10 + z·m20 + m30). */
export type Matrix = number[];
export const identity: Matrix = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
export function parseMatrix(text: string | undefined): Matrix {
  if (!text) return identity;
  const values = text.trim().split(/\s+/).map(Number);
  if (values.length !== 12 || values.some(value => !Number.isFinite(value))) throw new MeshError('model-unreadable');
  return values;
}
/** `a` puis `b` (vecteurs ligne). */
export function multiply(a: Matrix, b: Matrix): Matrix {
  const out: number[] = [];
  for (let row = 0; row < 4; row++) for (let column = 0; column < 3; column++)
    out.push(a[row * 3]! * b[column]! + a[row * 3 + 1]! * b[3 + column]! + a[row * 3 + 2]! * b[6 + column]! + (row === 3 ? b[9 + column]! : 0));
  return out;
}

type ObjectEntry = { mesh?: { vertices: number[]; triangles: number[] }; components: { object: string; path: string; transform: Matrix }[] };

/**
 * Maillage d'un projet 3MF : tous les objets de la construction (`<build>`), composants compris (y compris dans d'autres
 * fichiers `.model`, comme les projets OrcaSlicer et Bambu Studio), fusionnés avec leurs transformations. Les fichiers
 * sont donnés par leur chemin dans l'archive (`3D/3dmodel.model`).
 */
export function parse3mf(files: Map<string, string>): Mesh {
  const root = [...files.keys()].find(name => /^3D\/3dmodel\.model$/i.test(name)) ?? [...files.keys()].find(name => /^3D\/.+\.model$/i.test(name));
  if (!root) throw new MeshError('model-unreadable');
  const parsed = new Map<string, Map<string, ObjectEntry>>();
  const objectsOf = (path: string) => {
    const known = parsed.get(path);
    if (known) return known;
    const objects = new Map<string, ObjectEntry>();
    for (const match of (files.get(path) ?? '').matchAll(/<object\b([^>]*)>([\s\S]*?)<\/object>/g)) {
      const id = attributes(match[1]!).get('id');
      if (!id) continue;
      const body = match[2]!;
      const entry: ObjectEntry = { components: [] };
      const mesh = /<mesh\b[^>]*>([\s\S]*?)<\/mesh>/.exec(body)?.[1];
      if (mesh) {
        const vertices: number[] = [], triangles: number[] = [];
        for (const vertex of mesh.matchAll(/<vertex\b([^>]*)\/?>/g)) { const a = attributes(vertex[1]!); vertices.push(Number(a.get('x')), Number(a.get('y')), Number(a.get('z'))); }
        for (const triangle of mesh.matchAll(/<triangle\b([^>]*)\/?>/g)) { const a = attributes(triangle[1]!); triangles.push(Number(a.get('v1')), Number(a.get('v2')), Number(a.get('v3'))); }
        entry.mesh = { vertices, triangles };
      }
      for (const component of body.matchAll(/<component\b([^>]*)\/?>/g)) {
        const a = attributes(component[1]!);
        const target = a.get('p:path')?.replace(/^\//, '') ?? path;
        entry.components.push({ object: a.get('objectid') ?? '', path: target, transform: parseMatrix(a.get('transform')) });
      }
      objects.set(id, entry);
    }
    parsed.set(path, objects);
    return objects;
  };
  const vertices: number[] = [], triangles: number[] = [];
  const add = (path: string, id: string, transform: Matrix, depth: number) => {
    const entry = objectsOf(path).get(id);
    if (!entry || depth > 8) throw new MeshError('model-unreadable');
    if (entry.mesh) {
      const base = vertices.length / 3, source = entry.mesh.vertices;
      if (triangles.length / 3 + entry.mesh.triangles.length / 3 > meshTriangleLimit) throw new MeshError('mesh-too-large');
      for (let at = 0; at < source.length; at += 3) {
        const [x, y, z] = [source[at]!, source[at + 1]!, source[at + 2]!];
        vertices.push(x * transform[0]! + y * transform[3]! + z * transform[6]! + transform[9]!, x * transform[1]! + y * transform[4]! + z * transform[7]! + transform[10]!, x * transform[2]! + y * transform[5]! + z * transform[8]! + transform[11]!);
      }
      for (const index of entry.mesh.triangles) {
        if (!Number.isInteger(index) || index < 0 || index >= source.length / 3) throw new MeshError('model-unreadable');
        triangles.push(base + index);
      }
    }
    for (const component of entry.components) add(component.path, component.object, multiply(component.transform, transform), depth + 1);
  };
  const build = /<build\b[^>]*>([\s\S]*?)<\/build>/.exec(files.get(root) ?? '')?.[1] ?? '';
  for (const item of build.matchAll(/<item\b([^>]*)\/?>/g)) {
    const a = attributes(item[1]!);
    if (a.get('printable') === '0') continue;
    add(a.get('p:path')?.replace(/^\//, '') ?? root, a.get('objectid') ?? '', parseMatrix(a.get('transform')), 0);
  }
  if (!triangles.length || vertices.some(value => !Number.isFinite(value))) throw new MeshError('model-unreadable');
  return { vertices: Float32Array.from(vertices), triangles: Uint32Array.from(triangles) };
}
