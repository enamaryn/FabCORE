// Vue 3D du plateau (MVP-13b.7) : pièces posées sur le plateau de l'imprimante choisie, déplacées à la souris ou au
// doigt, tournées, posées sur une face, mises à l'échelle, copiées ou retirées. Chargée à la demande (three.js).
// Les matrices affichées sont celles que le serveur écrit dans le 3MF transmis à OrcaSlicer.
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useQueries } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  AmbientLight, BufferAttribute, BufferGeometry, Color, DirectionalLight, GridHelper, Group, Matrix4, Mesh as ThreeMesh,
  MeshStandardMaterial, PerspectiveCamera, Plane, PlaneGeometry, Raycaster, Scene, Vector2, Vector3, WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { Mesh } from '../../../../src/domain/mesh.ts';
import { axisRotation, compose, faceDown, placementMatrix } from '../../../../src/domain/placement.ts';
import type { LibraryFile } from '../../api.ts';
import { canAddPiece, matrix4Elements, newPiece, pieceChecks, placementMesh, round, scaleBounds, type Bed, type PlacementItem } from '../../placement.ts';

type Props = {
  bed: Bed;
  /** Modèles tranchables de la bibliothèque (ajout d'une autre pièce). */
  models: LibraryFile[];
  pieces: PlacementItem[];
  change(pieces: PlacementItem[]): void;
  /** Tous les maillages sont lus et toutes les pièces tiennent sur le plateau. */
  ready(ok: boolean): void;
};

const colors = { piece: 0x8fa3b8, selected: 0x3b82f6, off: 0xdc2626 } as const;

function geometryOf(mesh: Mesh) {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(mesh.vertices, 3));
  geometry.setIndex(new BufferAttribute(mesh.triangles, 1));
  geometry.computeVertexNormals();
  return geometry;
}

export default function PlacementEditor({ bed, models, pieces, change, ready }: Props) {
  const { t } = useTranslation('library');
  const canvas = useRef<HTMLCanvasElement>(null), help = useId();
  const [selected, setSelected] = useState(0), [faceMode, setFaceMode] = useState(false), [failed, setFailed] = useState(false);
  const [addFile, setAddFile] = useState('');
  const names = useMemo(() => new Map(models.map(file => [file.id, file.name])), [models]);
  const files = [...new Set(pieces.map(item => item.file))];
  const loaded = useQueries({ queries: files.map(file => ({
    queryKey: ['placement-mesh', file], staleTime: Infinity, gcTime: 120_000, retry: false,
    queryFn: async ({ signal }: { signal: AbortSignal }) => {
      const model = models.find(entry => entry.id === file)?.model;
      const response = await fetch('/api/library/' + encodeURIComponent(file), { signal, credentials: 'same-origin' });
      if (!response.ok) throw new Error('model-unreadable');
      return placementMesh(await response.arrayBuffer(), model?.format === '3mf' ? '3mf' : 'stl');
    },
  })) });
  const meshes = new Map<string, Mesh>();
  files.forEach((file, position) => { const data = loaded[position]?.data; if (data) meshes.set(file, data); });
  const meshKey = files.filter(file => meshes.has(file)).join();
  const loadError = loaded.some(entry => entry.isError);
  const { checks, footprints } = pieceChecks(pieces, meshes, bed);
  const allOk = !loadError && checks.every(check => check === 'ok');
  useEffect(() => { ready(allOk); }, [allOk, ready]);
  const current = pieces[Math.min(selected, pieces.length - 1)];
  const index = Math.min(selected, pieces.length - 1);

  // Scène three.js : créée une fois, rendue à la demande (pas de boucle continue).
  const scene = useRef<{ render(): void; group: Group; camera: PerspectiveCamera; renderer: WebGLRenderer; controls: OrbitControls; geometries: Map<string, BufferGeometry> } | null>(null);
  const state = useRef({ pieces, change, faceMode, setFaceMode, setSelected, meshes });
  state.current = { pieces, change, faceMode, setFaceMode, setSelected, meshes };

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    let renderer: WebGLRenderer;
    try { renderer = new WebGLRenderer({ canvas: element, antialias: true, alpha: true }); } catch { setFailed(true); return; }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    const world = new Scene();
    const width = bed.maxX - bed.minX, depth = bed.maxY - bed.minY, center = new Vector3((bed.minX + bed.maxX) / 2, (bed.minY + bed.maxY) / 2, 0);
    const size = Math.max(width, depth);
    const camera = new PerspectiveCamera(40, 1, 1, size * 20);
    camera.up.set(0, 0, 1);
    // Cadrage initial : tout le plateau visible, plus de recul sur un écran étroit (tant que la vue n'a pas été tournée).
    let framed = true;
    const frame = (aspect: number) => { const away = Math.max(1, 1.1 / aspect); camera.position.set(center.x, center.y - size * 1.25 * away, size * 1.05 * away); };
    frame(1.6);
    const controls = new OrbitControls(camera, element);
    controls.target.copy(center);
    controls.maxPolarAngle = Math.PI / 2 - 0.05;
    controls.update();
    controls.addEventListener('start', () => { framed = false; });
    const plate = new ThreeMesh(new PlaneGeometry(width, depth), new MeshStandardMaterial({ color: 0x2a3441, roughness: 0.9 }));
    plate.position.set(center.x, center.y, -0.05);
    const grid = new GridHelper(size, Math.max(1, Math.round(size / 10)), 0x5b6b7d, 0x3a4654);
    grid.rotation.x = Math.PI / 2;
    grid.position.copy(center);
    world.add(plate, grid, new AmbientLight(0xffffff, 0.55));
    const sun = new DirectionalLight(0xffffff, 1.6); sun.position.set(center.x - size, center.y - size, size * 2); world.add(sun);
    const group = new Group(); world.add(group);
    const render = () => renderer.render(world, camera);
    const resize = () => {
      const { clientWidth, clientHeight } = element;
      renderer.setSize(clientWidth, clientHeight, false);
      camera.aspect = clientWidth / Math.max(1, clientHeight); camera.updateProjectionMatrix();
      if (framed) { frame(camera.aspect); controls.update(); }
      render();
    };
    const observer = new ResizeObserver(resize); observer.observe(element);
    controls.addEventListener('change', render);

    // Pointeur : clic sur une pièce = sélection ; glisser = déplacer sur le plateau ; mode « face » = poser sur la face touchée.
    const ray = new Raycaster(), pointer = new Vector2();
    let drag: { index: number; plane: Plane; start: Vector3; from: { x: number; y: number } } | null = null;
    const hit = (event: PointerEvent) => {
      const box = element.getBoundingClientRect();
      pointer.set(((event.clientX - box.left) / box.width) * 2 - 1, -((event.clientY - box.top) / box.height) * 2 + 1);
      ray.setFromCamera(pointer, camera);
      return ray.intersectObjects(group.children, false)[0] ?? null;
    };
    const down = (event: PointerEvent) => {
      const found = hit(event);
      if (!found) return;
      const at = group.children.indexOf(found.object);
      const { pieces: list, change: update, faceMode: face } = state.current;
      state.current.setSelected(at);
      if (face && found.face) {
        const item = list[at]!;
        const normal = found.face.normal.clone().transformDirection(found.object.matrixWorld);
        update(list.map((piece, position) => position === at ? { ...piece, rotation: compose(item.rotation, faceDown([normal.x, normal.y, normal.z])) } : piece));
        state.current.setFaceMode(false);
        return;
      }
      controls.enabled = false;
      element.setPointerCapture(event.pointerId);
      const plane = new Plane(new Vector3(0, 0, 1), -found.point.z);
      drag = { index: at, plane, start: found.point.clone(), from: { x: list[at]!.x, y: list[at]!.y } };
    };
    const move = (event: PointerEvent) => {
      if (!drag) return;
      const box = element.getBoundingClientRect();
      pointer.set(((event.clientX - box.left) / box.width) * 2 - 1, -((event.clientY - box.top) / box.height) * 2 + 1);
      ray.setFromCamera(pointer, camera);
      const point = ray.ray.intersectPlane(drag.plane, new Vector3());
      if (!point) return;
      const { pieces: list, change: update } = state.current, d = drag;
      update(list.map((piece, position) => position === d.index ? { ...piece, x: round(d.from.x + point.x - d.start.x), y: round(d.from.y + point.y - d.start.y) } : piece));
    };
    const up = () => { drag = null; controls.enabled = true; };
    element.addEventListener('pointerdown', down);
    element.addEventListener('pointermove', move);
    element.addEventListener('pointerup', up);
    element.addEventListener('pointercancel', up);
    scene.current = { render, group, camera, renderer, controls, geometries: new Map() };
    resize();
    return () => {
      observer.disconnect();
      element.removeEventListener('pointerdown', down); element.removeEventListener('pointermove', move);
      element.removeEventListener('pointerup', up); element.removeEventListener('pointercancel', up);
      controls.dispose();
      for (const geometry of scene.current?.geometries.values() ?? []) geometry.dispose();
      renderer.dispose();
      scene.current = null;
    };
  }, [bed]);

  // Pièces : une géométrie par modèle, une matrice par pièce.
  useEffect(() => {
    const view = scene.current;
    if (!view) return;
    for (const child of [...view.group.children]) { view.group.remove(child); ((child as ThreeMesh).material as MeshStandardMaterial).dispose(); }
    pieces.forEach((item, position) => {
      const mesh = meshes.get(item.file);
      if (!mesh) return;
      let geometry = view.geometries.get(item.file);
      if (!geometry) { geometry = geometryOf(mesh); view.geometries.set(item.file, geometry); }
      const color = checks[position] === 'off-bed' ? colors.off : position === index ? colors.selected : colors.piece;
      const object = new ThreeMesh(geometry, new MeshStandardMaterial({ color: new Color(color), roughness: 0.6, metalness: 0.05 }));
      object.matrixAutoUpdate = false;
      object.matrix.copy(new Matrix4().set(...matrix4Elements(placementMatrix(mesh, item).matrix)));
      object.matrixWorldNeedsUpdate = true;
      view.group.add(object);
    });
    view.render();
  // `meshes` est recalculé à chaque rendu ; `meshKey` dit quand il change.
  }, [pieces, meshKey, checks.join(), index]);

  const update = (patch: Partial<PlacementItem>) => change(pieces.map((item, position) => position === index ? { ...item, ...patch } : item));
  const turn = (axis: 'x' | 'y' | 'z', degrees: number) => current && update({ rotation: compose(current.rotation, axisRotation(axis, degrees)) });
  const footprint = footprints[index];
  // `step="any"` : une position au dixième de millimètre ne doit pas bloquer l'envoi du formulaire.
  const numberInput = (value: number, set: (value: number) => void, label: string, min?: number, max?: number) => <label className="stack">{label}
    <input type="number" step="any" min={min} max={max} value={Number.isFinite(value) ? value : ''} onChange={event => { const next = Number(event.target.value); if (event.target.value !== '' && Number.isFinite(next)) set(next); }} />
  </label>;

  return <fieldset className="stack placement-editor"><legend>{t('slice.place.title')}</legend>
    {failed ? <p role="alert" className="error">{t('slice.place.noWebgl')}</p>
      : <canvas ref={canvas} className="placement-canvas" aria-describedby={help} data-testid="placement-canvas" />}
    <small id={help}>{t(faceMode ? 'slice.place.faceHelp' : 'slice.place.help')}</small>
    {loadError && <p role="alert" className="error">{t('slice.place.unreadable')}</p>}
    {!loadError && checks.includes('loading') && <p role="status">{t('loading')}</p>}
    {checks.includes('off-bed') && <p role="alert" className="error">{t('slice.place.offBed', { count: checks.filter(check => check === 'off-bed').length })}</p>}
    <label className="stack">{t('slice.place.piece')}<select value={index} onChange={event => setSelected(Number(event.target.value))}>
      {pieces.map((item, position) => <option key={position} value={position}>{t('slice.place.pieceName', { index: position + 1, name: names.get(item.file) ?? '' })}{checks[position] === 'off-bed' ? ' · ' + t('slice.place.outside') : ''}</option>)}
    </select></label>
    {current && <>
      <div className="row wrap">
        {numberInput(current.x, x => update({ x }), t('slice.place.x'))}
        {numberInput(current.y, y => update({ y }), t('slice.place.y'))}
        {numberInput(round(current.scale * 100), percent => update({ scale: Math.min(scaleBounds[1], Math.max(scaleBounds[0], percent / 100)) }), t('slice.place.scale'), scaleBounds[0] * 100, scaleBounds[1] * 100)}
      </div>
      {footprint && <small>{t('slice.place.size', { x: round(footprint.maxX - footprint.minX), y: round(footprint.maxY - footprint.minY), z: round(footprint.height) })}</small>}
      <div className="row wrap" role="group" aria-label={t('slice.place.rotate')}>
        <button type="button" onClick={() => turn('z', -15)}>{t('slice.place.turnLeft')}</button>
        <button type="button" onClick={() => turn('z', 15)}>{t('slice.place.turnRight')}</button>
        <button type="button" onClick={() => turn('x', 90)}>{t('slice.place.tiltX')}</button>
        <button type="button" onClick={() => turn('y', 90)}>{t('slice.place.tiltY')}</button>
        <button type="button" aria-pressed={faceMode} onClick={() => setFaceMode(value => !value)}>{t('slice.place.face')}</button>
        <button type="button" onClick={() => update({ rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], scale: 1 })}>{t('slice.place.reset')}</button>
      </div>
      <div className="row wrap">
        <button type="button" disabled={!canAddPiece(pieces) || !meshes.get(current.file)} onClick={() => {
          const mesh = meshes.get(current.file);
          change([...pieces, newPiece(current.file, bed, footprint ? { item: current, footprint } : null, mesh, current)]);
          setSelected(pieces.length);
        }}>{t('slice.place.copy')}</button>
        <button type="button" disabled={pieces.length < 2} onClick={() => { change(pieces.filter((_, position) => position !== index)); setSelected(Math.max(0, index - 1)); }}>{t('slice.place.remove')}</button>
      </div>
    </>}
    <div className="row wrap">
      <label className="stack">{t('slice.place.other')}<select value={addFile} onChange={event => setAddFile(event.target.value)}>
        <option value="">{t('slice.place.chooseModel')}</option>
        {models.map(file => <option key={file.id} value={file.id}>{file.name}</option>)}
      </select></label>
      <button type="button" disabled={!addFile || !canAddPiece(pieces)} onClick={() => { change([...pieces, newPiece(addFile, bed)]); setSelected(pieces.length); setAddFile(''); }}>{t('slice.place.add')}</button>
    </div>
  </fieldset>;
}
