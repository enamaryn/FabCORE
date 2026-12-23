import type { canvasPlan } from '../../connectors/elegoo/src/canvas.ts';
import type { p2sPlan } from '../../connectors/bambu/src/ams.ts';
import { commandKinds, type CommandKind } from './roles.ts';
import type { ReplanPreview } from './production-actuals.ts';
import type { ProjectBoard, Project, ProductionWork } from '../../src/domain/projects.ts';
import type { SessionState } from '../../src/http/routes/session.ts';
import type { CatalogConnector } from '../../src/http/routes/machines.ts';
import type { ControlState } from '../../src/domain/control.ts';
import { isFileStorage, safeFilePath } from './files.ts';
import type { FileInventory } from './files.ts';
import type { MachineData } from './types.js';

/** Réglages publics des notifications : jamais de secret. */
export type NotificationView = {
  ntfy: { mode: 'off' | 'internal' | 'external'; url?: string; topic?: string; auth?: 'none' | 'basic' | 'bearer'; username?: string };
  smtp: { enabled: boolean; host?: string; port?: number; tls?: 'tls' | 'starttls'; from?: string; to?: string; auth?: boolean; username?: string };
  internal: { url: string; topic: string } | null;
  /** MVP-08.6 : langue des messages envoyés (français par défaut). */
  language?: 'fr' | 'en';
  /** MVP-08.5 : surveillance de ntfy. */
  status?: { ntfy: { state: 'off' | 'unknown' | 'ok' | 'failing'; checkedAt: string | null; lastSuccess: string | null; lastFailure: string | null; issue: 'unreachable' | 'unhealthy' | 'rejected' | null } };
};
export type AlertKind = 'job-finished' | 'job-error' | 'machine-offline' | 'machine-online' | 'temperature-abnormal' | 'intervention-required';
export interface AlertEntry { id: string; at: string; kind: AlertKind; machineId: string; name: string; file: string | null; issue: string | null; delivery: 'sent' | 'failed' | 'unrouted' | 'muted'; channels: Array<'ntfy' | 'smtp' | 'push'>; read: boolean }
export interface PushDevice { id: string; service: string; createdAt: string }
export interface PushStatus { publicKey: string; devices: PushDevice[] }
export interface PushSubscriptionData { endpoint: string; keys: { p256dh: string; auth: string } }
/** MVP-08.3 : types retenus et machines coupées (compte ou canal). */
export interface AlertFilter { kinds: AlertKind[]; muted: string[] }
export interface AlertRouting { ntfy: AlertFilter; smtp: AlertFilter }
export interface AlertList { alerts: AlertEntry[]; unread: number; preferences: AlertFilter }
export type Diagnostics = {
  fleet: { id: string; name: string }[];
  events: { at: string; area: string; code: string; id: string | null }[];
  machines?: Record<string, { reportAt?: string | null; frameAt?: string | null }>;
};
export type LibraryFamily = 'fdm' | 'laser';
/** Modèle 3D source lu au dépôt (MVP-13b.2). */
export interface LibraryModel { format: 'stl' | '3mf'; triangles: number; objects: number; slicedPlates: number; sliceable: boolean; embeddedScripts: boolean }
export type SupportMode = 'profile' | 'off' | 'normal' | 'tree';
/** Réglages d'un tranchage (MVP-13b.4) : profils OrcaSlicer et surcharges simples ; absent = valeur du réglage. */
export interface SliceSettings { printer: string; process: string; filament: string; infill?: number; supports?: SupportMode; walls?: number; topLayers?: number; bottomLayers?: number; infillPattern?: string; supportFilament?: string; supportFilamentScope?: 'all' | 'interface' }
export interface SliceOrigin extends SliceSettings { source: { id: string; name: string }; pieces?: number; changes?: number; seconds: number | null; grams: number | null; layers: number | null }
export interface LibraryFile { id: string; name: string; size: number; family: LibraryFamily; uploadedBy: string; uploadedAt: string; model?: LibraryModel; slice?: SliceOrigin }
export interface SlicerPrinter { name: string; vendor: string; model: string; nozzle: string }
export interface SlicerStatus { installed: boolean; canSlice: boolean; printers: SlicerPrinter[] }
export interface SlicerOptions { printer: SlicerPrinter; processes: { name: string; layerHeight: number | null }[]; filaments: { name: string; type: string; vendor: string; generic: boolean }[]; bed: SlicerBed | null }
export interface SlicerBed { minX: number; minY: number; maxX: number; maxY: number; height: number }
/** Pièce placée à la main sur le plateau (MVP-13b.7). */
export interface PlacedPiece { file: string; x: number; y: number; rotation: number[]; scale: number }
export interface SliceJob {
  id: string; state: 'running' | 'done' | 'failed' | 'cancelled'; source: { id: string; name: string }; settings: SliceSettings; placement?: PlacedPiece[];
  startedBy: string; startedAt: string; finishedAt: string | null;
  result: { file: string; name: string; durationMs: number; seconds: number | null; grams: number | null; layers: number | null; changes?: number } | null;
  error: string | null;
}
export interface LibraryList { files: LibraryFile[]; limits: { fileLimit: number; quota: number; used: number }; canUpload: boolean }
export type JobOutcome = 'running' | 'finished' | 'failed' | 'cancelled' | 'interrupted';
export type HistoryEventKind = 'status' | 'alert' | 'command';
export interface HistoryJob { type: 'job'; id: string; at: string; machineId: string; name: string; file: string | null; startedAt: string; endedAt: string | null; durationS: number | null; outcome: JobOutcome; progress: number | null; approximate?: boolean }
export interface HistoryEvent { type: 'event'; id: string; at: string; machineId: string; name: string; kind: HistoryEventKind; status?: string; from?: string; alert?: AlertKind; command?: string; actor?: string; file?: string | null }
export type HistoryEntry = HistoryJob | HistoryEvent;
export type HistoryFilter = { type: 'job' | 'event'; limit?: number; machine?: string; from?: string; outcome?: JobOutcome; kind?: HistoryEventKind; text?: string; before?: string };
export type HistoryPage = { entries: HistoryEntry[]; storage: 'file' | 'memory' | 'unavailable' };
export type AuditOutcome = 'ok' | 'refused' | 'failed';
export type AuditEntry = { at: string; actor: string | null; role: string | null; action: string; status: number; outcome: AuditOutcome; subject?: string; machine?: string; detail?: string; requestId?: string };
export type AuditFilter = { actor?: string; machine?: string; outcome?: AuditOutcome; text?: string };
export type MachineLog = { machine: { id: string; name: string; kind?: string; mode?: string }; lines: { at?: string; event?: string; level?: string; requestId?: string; details?: Record<string, unknown> }[] };
export type VersionStatus = { current: string | null; latest: string | null; updateAvailable: boolean; checkedAt: string | null };
export class ApiError extends Error {
  readonly code: string;
  readonly status: number;
  /** Message natif de la machine joint à l'erreur (texte brut), s'il existe. */
  readonly detail: string | undefined;
  constructor(code: string, status: number, detail?: string) { super(code); this.code = code; this.status = status; this.detail = detail; }
}
export type TrammingCorner = 'front-left' | 'front-right' | 'back-right' | 'back-left';
export type TrammingMeasure = { corner: TrammingCorner; x: number; y: number; z: number };
export type TrammingResult = { at: string; points: TrammingMeasure[]; range: number; deviations: { corner: TrammingCorner; delta: number }[] };
export type TrammingGeometry = { available: boolean; reason?: string; offset?: { x: number; y: number }; points?: { corner: TrammingCorner; x: number; y: number }[]; last: TrammingResult | null };
/** Connecteur du catalogue (MVP-02.16) : formulaire d'ajout, protocole LAN, maturité et capacités déclarées. */
export type ConnectorKind = CatalogConnector;
export type DiscoveredDevice = { kind: string; host: string; origin?: string; serial?: string; name?: string; transport?: string; httpPort?: number; wsPort?: number; registered?: boolean; candidate?: boolean; detected?: boolean };
export type MachineWrite = 'add' | 'edit' | 'test' | 'pair' | 'delete';
export type CanvasPlan = ReturnType<typeof canvasPlan>;
export type AmsPlan = ReturnType<typeof p2sPlan>;
export interface KlipperConfigFile { path: string; content: string; revision: string | null }
export function createApi(fetcher: typeof fetch = fetch, signedOut: () => void = () => {}, makeXhr: () => XMLHttpRequest = () => new XMLHttpRequest()) {
  async function request(path: string, data?: Record<string, unknown>, signal?: AbortSignal, timeoutMs?: number): Promise<unknown> {
    const timeout = AbortSignal.timeout(timeoutMs ?? (path.endsWith('/controls') ? 30000 : path.startsWith('machines') ? 18000 : 5000));
    const response = await fetcher('/api/' + path, { credentials: 'same-origin', redirect: 'error',
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      ...(data ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) } : {}),
    });
    if (response.status === 401) signedOut();
    const payload: unknown = await response.json();
    if (!response.ok) throw new ApiError(typeof payload === 'object' && payload !== null && 'error' in payload && typeof payload.error === 'string' ? payload.error : 'internal', response.status,
      typeof payload === 'object' && payload !== null && 'nativeMessage' in payload && typeof payload.nativeMessage === 'string' ? payload.nativeMessage.slice(0, 300) : undefined);
    return payload;
  }
  return {
    async connectors(signal?: AbortSignal): Promise<ConnectorKind[]> { return ((await request('connectors', undefined, signal)) as { connectors: ConnectorKind[] }).connectors; },
    async networks(signal?: AbortSignal): Promise<string[]> { return ((await request('discovery', undefined, signal)) as { networks: string[] }).networks; },
    /** Scan d'un réseau local : jusqu'à deux minutes. */
    async discover(network: string, signal?: AbortSignal): Promise<DiscoveredDevice[]> { return ((await request('discovery', { network }, signal, 120000)) as { devices: DiscoveredDevice[] }).devices; },
    /** Ajout, test, appairage (45 s côté M2), modification ou suppression ; aucune nouvelle tentative automatique. */
    async machineWrite(action: MachineWrite, data: Record<string, unknown>, signal?: AbortSignal): Promise<{ id?: string; ok?: boolean; issue?: string | null; serial?: string }> {
      const path = { add: 'machines', edit: 'machines/edit', test: 'machines/test', pair: 'machines/pair', delete: 'machines/delete' }[action];
      return await request(path, data, signal, action === 'pair' ? 90000 : 60000) as { id?: string; ok?: boolean; issue?: string | null; serial?: string };
    },
    /** Une ligne de G-code ; résultat inconnu jamais renvoyé automatiquement (attente côté machine jusqu'à 60 s). */
    async gcode(id: string, command: string, confirm = false, signal?: AbortSignal): Promise<{ outcome: 'executed' | 'accepted' | 'rejected'; responses?: string[] | null; message?: string }> {
      return await request('machines/' + encodeURIComponent(id) + '/gcode', { command, ...(confirm ? { confirm: true } : {}) }, signal, 70000) as { outcome: 'executed' | 'accepted' | 'rejected'; responses?: string[] | null; message?: string };
    },
    /** Import des PEM, URL de renouvellement ou renouvellement immédiat ; jamais de commande machine. */
    async machineDelete(id: string): Promise<{ id: string }> { return await request('machines/delete', { id }, undefined, 30000) as { id: string }; },
    async tramming(id: string, signal?: AbortSignal): Promise<TrammingGeometry> { return await request('machines/' + encodeURIComponent(id) + '/tramming', undefined, signal, 15000) as TrammingGeometry; },
    /** Un point de palpage (origine éventuelle comprise) : jusqu'à 3 minutes, jamais renvoyé automatiquement. */
    async trammingPoint(id: string, point: number, signal?: AbortSignal): Promise<{ measure: TrammingMeasure; result?: TrammingResult | null }> { return await request('machines/' + encodeURIComponent(id) + '/tramming', { point, confirm: true }, signal, 200000) as { measure: TrammingMeasure; result?: TrammingResult | null }; },
    klipperConfigDownload(id: string, path: string) { return '/api/machines/' + encodeURIComponent(id) + '/klipper-config?path=' + encodeURIComponent(path) + '&download=1'; },
    async klipperConfigList(id: string): Promise<{ files: { path: string; writable: boolean }[] }> { return await request('machines/' + encodeURIComponent(id) + '/klipper-config') as { files: { path: string; writable: boolean }[] }; },
    async klipperConfigRead(id: string, path: string): Promise<KlipperConfigFile> { return await request('machines/' + encodeURIComponent(id) + '/klipper-config?path=' + encodeURIComponent(path)) as KlipperConfigFile; },
    async klipperConfigSave(id: string, data: Record<string, unknown>): Promise<KlipperConfigFile & { backupPath: string | null }> { return await request('machines/' + encodeURIComponent(id) + '/klipper-config', data) as KlipperConfigFile & { backupPath: string | null }; },
    async klipperFirmwareRestart(id: string): Promise<{ outcome: string }> { return await request('machines/' + encodeURIComponent(id) + '/klipper-firmware-restart', { confirm: true }) as { outcome: string }; },
    async moonrakerRestart(id: string): Promise<{ outcome: string }> { return await request('machines/' + encodeURIComponent(id) + '/moonraker-restart', { confirm: true }) as { outcome: string }; },
    async klipperRestart(id: string): Promise<{ outcome: string }> { return await request('machines/' + encodeURIComponent(id) + '/klipper-restart', { confirm: true }) as { outcome: string }; },
    async production(signal?: AbortSignal): Promise<ProjectBoard> {
      const value = await request('production', undefined, signal);
      if (!value || typeof value !== 'object' || !('version' in value) || value.version !== 1 || !('projects' in value) || !Array.isArray(value.projects) || value.projects.length > 250 || !('work' in value) || !Array.isArray(value.work) || value.work.length > 1000) throw new ApiError('response', 502);
      return value as ProjectBoard;
    },
    async linkProductionExecution(workId: string, data: Record<string, unknown>): Promise<ProductionWork> { return await request('production/work/' + encodeURIComponent(workId) + '/execution', data) as ProductionWork; },
    async finishProductionExecution(workId: string, executionId: string, data: Record<string, unknown>): Promise<ProductionWork> { return await request('production/work/' + encodeURIComponent(workId) + '/execution/' + encodeURIComponent(executionId) + '/finish', data) as ProductionWork; },
    async previewProductionReplan(workId: string, data: Record<string, unknown>): Promise<ReplanPreview> { return await request('production/work/' + encodeURIComponent(workId) + '/replan-preview', data) as ReplanPreview; },
    async applyProductionReplan(data: Record<string, unknown>): Promise<ProjectBoard> { return await request('production/replan-apply', data) as ProjectBoard; },
    async saveProductionWork(workId: string | undefined, data: Record<string, unknown>): Promise<ProductionWork> { return await request('production/work' + (workId ? '/' + encodeURIComponent(workId) : ''), data) as ProductionWork; },
    async projects(signal?: AbortSignal): Promise<ProjectBoard> {
      const value = await request('projects', undefined, signal);
      if (!value || typeof value !== 'object' || !('version' in value) || value.version !== 1 || !('projects' in value) || !Array.isArray(value.projects) || value.projects.length > 250 || !('work' in value) || !Array.isArray(value.work) || value.work.length > 1000) throw new ApiError('response', 502);
      return value as ProjectBoard;
    },
    async createProject(data: Record<string, unknown>): Promise<Project> { return await request('projects', data) as Project; },
    async updateProject(id: string, data: Record<string, unknown>): Promise<Project> { return await request('projects/' + encodeURIComponent(id), data) as Project; },
    async saveProjectWork(id: string, workId: string | undefined, data: Record<string, unknown>): Promise<ProductionWork> { return await request('projects/' + encodeURIComponent(id) + '/work' + (workId ? '/' + encodeURIComponent(workId) : ''), data) as ProductionWork; },
    async session(signal?: AbortSignal): Promise<SessionState> {
      const value = await request('session', undefined, signal);
      if (!value || typeof value !== 'object' || !('installed' in value) || typeof value.installed !== 'boolean' || !('authenticated' in value) || typeof value.authenticated !== 'boolean') throw new ApiError('response', 502);
      const data = value as SessionState;
      if (data.authenticated && (typeof data.username !== 'string' || !['admin', 'operator', 'observer'].includes(data.role ?? ''))) throw new ApiError('response', 502);
      return data;
    },
    /** MVP-01.7 : thème du compte, retrouvé sur ses autres appareils. */
    async savePreferences(theme: 'dark' | 'light' | 'system'): Promise<void> { await request('account/preferences', { theme }); },
    async fleet(signal?: AbortSignal): Promise<MachineData[]> {
      const value = await request('machines', undefined, signal);
      if (!value || typeof value !== 'object' || !('machines' in value) || !Array.isArray(value.machines)) throw new ApiError('response', 502);
      const statuses = ['connecting', 'ready', 'printing', 'paused', 'done', 'offline', 'error'];
      if (value.machines.some((m: unknown) => !m || typeof m !== 'object' || !('id' in m) || typeof m.id !== 'string' || !('name' in m) || typeof m.name !== 'string' || !('kind' in m) || typeof m.kind !== 'string' || !('status' in m) || !statuses.includes(String(m.status)))) throw new ApiError('response', 502);
      return value.machines as MachineData[];
    },
    async files(id: string, signal?: AbortSignal): Promise<FileInventory> {
      const value = await request('machines/' + encodeURIComponent(id) + '/files', undefined, signal, 30000);
      if (!value || typeof value !== 'object' || !('files' in value) || !Array.isArray(value.files) || value.files.length > 300) throw new ApiError('files-unavailable', 502);
      const files = value.files.map((file: unknown) => {
        if (!file || typeof file !== 'object' || !('path' in file) || !safeFilePath(file.path)) throw new ApiError('files-unavailable', 502);
        const numeric = (key: string) => key in file && typeof file[key as keyof typeof file] === 'number' && Number.isFinite(file[key as keyof typeof file]) && Number(file[key as keyof typeof file]) >= 0 ? Number(file[key as keyof typeof file]) : null;
        // MVP-09.4 : support inconnu ou absent → « stockage de la machine », jamais une copie FabCore supposée.
        const storage = 'storage' in file && isFileStorage(file.storage) ? file.storage : 'machine';
        return { path: file.path, size: numeric('size'), modified: numeric('modified'), storage };
      });
      const limit = 'limit' in value && Number.isSafeInteger(value.limit) && Number(value.limit) > 0 ? Number(value.limit) : 300;
      return { files, truncated: 'truncated' in value && value.truncated === true, limit };
    },
    async transfer(id: string, path: string, destination: string, name: string, signal?: AbortSignal): Promise<{ path: string; destination: string }> {
      const value = await request('machines/' + encodeURIComponent(id) + '/transfer', { path, destination, name, confirm: true }, signal, 900000);
      if (!value || typeof value !== 'object' || !('path' in value) || !safeFilePath(value.path) || !('destination' in value) || value.destination !== destination) throw new ApiError('upload-unknown', 504);
      return { path: value.path, destination };
    },
    async canvasPlan(id: string, path: string, signal?: AbortSignal): Promise<CanvasPlan> {
      return await request('machines/' + encodeURIComponent(id) + '/file?canvas=1&path=' + encodeURIComponent(path), undefined, signal, 20000) as CanvasPlan;
    },
    async amsPlan(id: string, path: string, signal?: AbortSignal): Promise<AmsPlan> {
      return await request('machines/' + encodeURIComponent(id) + '/file?ams=1&path=' + encodeURIComponent(path), undefined, signal, 180000) as AmsPlan;
    },
    async print(id: string, path: string, options: { operatorPresent?: boolean; filamentMode?: 'external' } | { filamentMode: 'ams' | 'canvas'; revision: string; slots: number[] }, signal?: AbortSignal): Promise<{ status: 'printing' }> {
      const value = await request('machines/' + encodeURIComponent(id) + '/print', { path, confirm: true, ...options }, signal, /\.3mf$/i.test(path) ? 180000 : 30000);
      if (!value || typeof value !== 'object' || !('status' in value) || value.status !== 'printing') throw new ApiError('command-unconfirmed', 504);
      return { status: 'printing' };
    },
    upload(id: string, file: Blob & { name: string }, progress: (percent: number) => void, signal?: AbortSignal): Promise<{ path: string }> {
      return new Promise((resolve, reject) => {
        if (signal?.aborted) { reject(new ApiError('upload-unknown', 0)); return; }
        const xhr = makeXhr(); let finished = false;
        const abort = () => xhr.abort();
        const finish = (error?: ApiError, path?: string) => {
          if (finished) return; finished = true; signal?.removeEventListener('abort', abort);
          xhr.upload.onprogress = null; xhr.onload = null; xhr.onerror = null; xhr.onabort = null; xhr.ontimeout = null;
          if (error) reject(error); else resolve({ path: path! });
        };
        xhr.open('POST', '/api/machines/' + encodeURIComponent(id) + '/files?name=' + encodeURIComponent(file.name));
        xhr.timeout = 900000; xhr.setRequestHeader('Content-Type', 'application/octet-stream');
        xhr.upload.onprogress = event => { if (!finished && event.lengthComputable && event.total > 0) progress(Math.max(0, Math.min(100, Math.floor(event.loaded / event.total * 100)))); };
        xhr.onload = () => {
          if (xhr.status === 401) signedOut();
          let payload: { path?: unknown; error?: unknown } = {};
          try { payload = JSON.parse(xhr.responseText) ?? {}; } catch { /* A malformed success cannot prove that the upload failed. */ }
          if (xhr.status === 201 && safeFilePath(payload.path)) finish(undefined, payload.path);
          else finish(new ApiError(typeof payload.error === 'string' ? payload.error : xhr.status === 413 ? 'upload-proxy-limit' : 'upload-unknown', xhr.status));
        };
        xhr.onerror = xhr.onabort = xhr.ontimeout = () => finish(new ApiError('upload-unknown', xhr.status));
        signal?.addEventListener('abort', abort, { once: true });
        try { xhr.send(file); } catch { finish(new ApiError('upload-unknown', 0)); }
      });
    },
    /** Bibliothèque de fichiers FabCore (MVP-09.2). */
    async library(signal?: AbortSignal): Promise<LibraryList> {
      const value = await request('library', undefined, signal);
      if (!value || typeof value !== 'object' || !('files' in value) || !Array.isArray(value.files) || !('limits' in value)) throw new ApiError('response', 502);
      return value as LibraryList;
    },
    async libraryDelete(id: string, signal?: AbortSignal): Promise<LibraryList> {
      const value = await request('library/' + encodeURIComponent(id) + '/delete', {}, signal);
      if (!value || typeof value !== 'object' || !('files' in value) || !Array.isArray(value.files)) throw new ApiError('response', 502);
      return value as LibraryList;
    },
    /** Slicer local facultatif (MVP-13b) : état, profils compatibles, travail de tranchage. */
    async slicer(signal?: AbortSignal): Promise<SlicerStatus> {
      const value = await request('slicer', undefined, signal);
      if (!value || typeof value !== 'object' || !('printers' in value) || !Array.isArray(value.printers)) throw new ApiError('response', 502);
      return value as SlicerStatus;
    },
    async slicerOptions(printer: string, signal?: AbortSignal): Promise<SlicerOptions> {
      const value = await request('slicer/options?printer=' + encodeURIComponent(printer), undefined, signal, 15000);
      if (!value || typeof value !== 'object' || !('processes' in value) || !Array.isArray(value.processes) || !('filaments' in value) || !Array.isArray(value.filaments)) throw new ApiError('response', 502);
      return value as SlicerOptions;
    },
    async slicerJob(signal?: AbortSignal): Promise<SliceJob | null> {
      const value = await request('slicer/job', undefined, signal);
      if (!value || typeof value !== 'object' || !('job' in value)) throw new ApiError('response', 502);
      return value.job as SliceJob | null;
    },
    /** Démarre le tranchage ; le fichier produit est rangé dans la bibliothèque, jamais envoyé ni lancé. */
    async slicerStart(file: string, settings: SliceSettings, placement?: PlacedPiece[], signal?: AbortSignal): Promise<SliceJob> {
      const value = await request('slicer/job', { file, ...settings, ...(placement ? { placement } : {}) }, signal, 15000);
      if (!value || typeof value !== 'object' || !('state' in value)) throw new ApiError('response', 502);
      return value as SliceJob;
    },
    async slicerCancel(signal?: AbortSignal): Promise<SliceJob> {
      return await request('slicer/job/cancel', {}, signal) as SliceJob;
    },
    /** Envoi vers UNE machine, sans lancement ; une seule demande, jamais renvoyée. */
    async librarySend(id: string, machine: string, name: string, signal?: AbortSignal): Promise<{ path: string; destination: string }> {
      const value = await request('library/' + encodeURIComponent(id) + '/send', { machine, name, confirm: true }, signal, 900000);
      if (!value || typeof value !== 'object' || !('path' in value) || !safeFilePath(value.path) || !('destination' in value) || value.destination !== machine) throw new ApiError('upload-unknown', 504);
      return { path: value.path, destination: machine };
    },
    libraryUpload(file: Blob & { name: string }, family: LibraryFamily, progress: (percent: number) => void, signal?: AbortSignal): Promise<LibraryFile> {
      return new Promise((resolve, reject) => {
        if (signal?.aborted) { reject(new ApiError('upload-unknown', 0)); return; }
        const xhr = makeXhr(); let finished = false;
        const abort = () => xhr.abort();
        const finish = (error?: ApiError, value?: LibraryFile) => {
          if (finished) return; finished = true; signal?.removeEventListener('abort', abort);
          xhr.upload.onprogress = null; xhr.onload = null; xhr.onerror = null; xhr.onabort = null; xhr.ontimeout = null;
          if (error) reject(error); else resolve(value!);
        };
        xhr.open('POST', '/api/library?name=' + encodeURIComponent(file.name) + '&family=' + family);
        xhr.timeout = 900000; xhr.setRequestHeader('Content-Type', 'application/octet-stream');
        xhr.upload.onprogress = event => { if (!finished && event.lengthComputable && event.total > 0) progress(Math.max(0, Math.min(100, Math.floor(event.loaded / event.total * 100)))); };
        xhr.onload = () => {
          if (xhr.status === 401) signedOut();
          let payload: Partial<LibraryFile> & { error?: unknown } = {};
          try { payload = JSON.parse(xhr.responseText) ?? {}; } catch { /* réponse illisible : issue inconnue */ }
          if (xhr.status === 201 && typeof payload.id === 'string' && typeof payload.name === 'string') finish(undefined, payload as LibraryFile);
          else finish(new ApiError(typeof payload.error === 'string' ? payload.error : xhr.status === 413 ? 'upload-proxy-limit' : 'upload-unknown', xhr.status));
        };
        xhr.onerror = xhr.onabort = xhr.ontimeout = () => finish(new ApiError('upload-unknown', xhr.status));
        signal?.addEventListener('abort', abort, { once: true });
        try { xhr.send(file); } catch { finish(new ApiError('upload-unknown', 0)); }
      });
    },
    async controls(id: string, signal?: AbortSignal): Promise<ControlState> {
      const value = await request('machines/' + encodeURIComponent(id) + '/controls', undefined, signal);
      if (!value || typeof value !== 'object' || !('heaters' in value) || !Array.isArray(value.heaters) || !('lights' in value) || !Array.isArray(value.lights) || !('fans' in value) || !Array.isArray(value.fans)) throw new ApiError('response', 502);
      return value as ControlState;
    },
    async control(id: string, command: Record<string, unknown>, signal?: AbortSignal): Promise<{ outcome: string }> {
      const value = await request('machines/' + encodeURIComponent(id) + '/controls', command, signal);
      if (!value || typeof value !== 'object' || !('outcome' in value) || !['accepted', 'executed', 'confirmed'].includes(String(value.outcome))) throw new ApiError('command-unconfirmed', 504);
      return value as { outcome: string };
    },
    async emergencyStop(id: string, signal?: AbortSignal): Promise<{ outcome: string; nativeCode?: number }> {
      const value = await request('machines/' + encodeURIComponent(id) + '/command', { action: 'emergencyStop', confirm: true }, signal);
      if (!value || typeof value !== 'object' || !('outcome' in value) || !['accepted', 'confirmed', 'rejected', 'unknown'].includes(String(value.outcome))) throw new ApiError('command-unconfirmed', 504);
      return value as { outcome: string; nativeCode?: number };
    },
    async command(id: string, action: string, confirm: boolean, signal?: AbortSignal): Promise<{ status: string }> {
      const value = await request('machines/' + encodeURIComponent(id) + '/command', { action, confirm }, signal);
      if (!value || typeof value !== 'object' || !('status' in value) || !['ready', 'done', 'printing', 'paused', 'error'].includes(String(value.status))) throw new ApiError('command-unconfirmed', 504);
      return value as { status: string };
    },
    spool(id: string, spool: Record<string, unknown> | null, signal?: AbortSignal) { return request('machines/' + encodeURIComponent(id) + '/spool', { spool }, signal); },
    async preview(id: string, view: string, signal?: AbortSignal): Promise<Blob> {
      const response = await fetcher('/api/machines/' + encodeURIComponent(id) + '/camera/preview' + (view ? '/' + view : ''), {
        credentials: 'same-origin', redirect: 'error', signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(20000)]) : AbortSignal.timeout(20000),
      });
      if (response.status === 401) signedOut();
      if (!response.ok || !response.headers.get('Content-Type')?.startsWith('image/jpeg')) throw new ApiError('camera-unavailable', response.status);
      return response.blob();
    },
    /** MVP-07.2 · flux MJPEG brut, lu par `useLiveCamera` ; `round` (`?r=`) force une nouvelle requête à chaque essai. */
    async cameraStream(id: string, view: string, round: number, signal: AbortSignal): Promise<Response> {
      const response = await fetcher('/api/machines/' + encodeURIComponent(id) + '/camera' + (view ? '/' + view : '') + '?r=' + round, {
        credentials: 'same-origin', redirect: 'error', cache: 'no-store', signal,
      });
      if (response.status === 401) signedOut();
      return response;
    },
    async notifications(signal?: AbortSignal): Promise<NotificationView> {
      const value = await request('notifications', undefined, signal);
      if (!value || typeof value !== 'object' || !('ntfy' in value) || !('smtp' in value) || !('internal' in value)) throw new ApiError('response', 502);
      return value as NotificationView;
    },
    /** Un seul canal à la fois : `{ ntfy }` ou `{ smtp }` ; l'autre garde sa configuration (#121). */
    async saveNotifications(channel: Partial<Record<'ntfy' | 'smtp', Record<string, unknown>>> | { language: 'fr' | 'en' }, signal?: AbortSignal): Promise<NotificationView> {
      const value = await request('notifications', channel, signal, 15000);
      if (!value || typeof value !== 'object' || !('ntfy' in value) || !('smtp' in value)) throw new ApiError('response', 502);
      return value as NotificationView;
    },
    testNotification(channel: 'ntfy' | 'smtp', signal?: AbortSignal) { return request('notifications/test', { channel }, signal, 20000); },
    async checkNotifications(signal?: AbortSignal): Promise<NotificationView> {
      const value = await request('notifications/check', {}, signal, 15000);
      if (!value || typeof value !== 'object' || !('ntfy' in value) || !('smtp' in value)) throw new ApiError('response', 502);
      return value as NotificationView;
    },
    async diagnostics(signal?: AbortSignal): Promise<Diagnostics> {
      const value = await request('diagnostics', undefined, signal);
      if (!value || typeof value !== 'object' || !('fleet' in value) || !Array.isArray(value.fleet) || !('events' in value) || !Array.isArray(value.events)) throw new ApiError('response', 502);
      return value as Diagnostics;
    },
    /** Centre de notifications (MVP-08.2) : alertes des machines visibles et nombre de non lues. */
    async alerts(signal?: AbortSignal): Promise<AlertList> {
      const value = await request('alerts', undefined, signal);
      if (!value || typeof value !== 'object' || !('alerts' in value) || !Array.isArray(value.alerts) || !('unread' in value)) throw new ApiError('response', 502);
      return value as AlertList;
    },
    async setAlertPreferences(filter: AlertFilter, signal?: AbortSignal): Promise<AlertList> {
      const value = await request('alerts/preferences', { kinds: filter.kinds, muted: filter.muted }, signal);
      if (!value || typeof value !== 'object' || !('alerts' in value) || !('preferences' in value)) throw new ApiError('response', 502);
      return value as AlertList;
    },
    async alertRouting(signal?: AbortSignal): Promise<AlertRouting> {
      const value = await request('alerts/routing', undefined, signal);
      if (!value || typeof value !== 'object' || !('ntfy' in value) || !('smtp' in value)) throw new ApiError('response', 502);
      return value as AlertRouting;
    },
    async setAlertRouting(routing: AlertRouting, signal?: AbortSignal): Promise<AlertRouting> {
      const value = await request('alerts/routing', { ntfy: routing.ntfy, smtp: routing.smtp }, signal);
      if (!value || typeof value !== 'object' || !('ntfy' in value) || !('smtp' in value)) throw new ApiError('response', 502);
      return value as AlertRouting;
    },
    /** Notifications push (MVP-08.4) : clé VAPID et appareils de ce compte. */
    async pushStatus(signal?: AbortSignal): Promise<PushStatus> {
      return pushStatus(await request('push', undefined, signal));
    },
    async pushSubscribe(subscription: PushSubscriptionData, signal?: AbortSignal): Promise<PushStatus> {
      return pushStatus(await request('push/subscribe', { endpoint: subscription.endpoint, keys: { p256dh: subscription.keys.p256dh, auth: subscription.keys.auth } }, signal));
    },
    async pushUnsubscribe(removal: { endpoint?: string; id?: string }, signal?: AbortSignal): Promise<PushStatus> {
      return pushStatus(await request('push/unsubscribe', removal, signal));
    },
    async pushTest(signal?: AbortSignal): Promise<{ sent: number; failed: number }> {
      const value = await request('push/test', {}, signal, 20000);
      if (!value || typeof value !== 'object' || typeof (value as { sent?: unknown }).sent !== 'number') throw new ApiError('response', 502);
      return value as { sent: number; failed: number };
    },
    async markAlertsRead(signal?: AbortSignal): Promise<AlertList> {
      const value = await request('alerts/read', {}, signal);
      if (!value || typeof value !== 'object' || !('alerts' in value) || !Array.isArray(value.alerts)) throw new ApiError('response', 502);
      return value as AlertList;
    },
    /** Historique des fabrications et événements (MVP-09.1), 100 entrées par page, plus récentes d'abord. */
    async history(filter: HistoryFilter, signal?: AbortSignal): Promise<HistoryPage> {
      const query = new URLSearchParams({ type: filter.type, limit: String(filter.limit ?? 100) });
      for (const key of ['machine', 'from', 'outcome', 'kind', 'text', 'before'] as const) { const value = filter[key]?.trim(); if (value) query.set(key, value); }
      const value = await request('history?' + query.toString(), undefined, signal);
      if (!value || typeof value !== 'object' || !('entries' in value) || !Array.isArray(value.entries)) throw new ApiError('response', 502);
      return value as HistoryPage;
    },
    /** Journal d'audit (MVP-04.5), administrateur ; 300 entrées au plus, plus récentes d'abord. */
    async audit(filter: AuditFilter = {}, signal?: AbortSignal): Promise<{ entries: AuditEntry[]; storage: 'file' | 'memory' | 'unavailable' }> {
      const query = new URLSearchParams({ limit: '300' });
      for (const key of ['actor', 'machine', 'outcome', 'text'] as const) { const value = filter[key]?.trim(); if (value) query.set(key, value); }
      const value = await request('audit?' + query.toString(), undefined, signal);
      if (!value || typeof value !== 'object' || !('entries' in value) || !Array.isArray(value.entries)) throw new ApiError('response', 502);
      return value as { entries: AuditEntry[]; storage: 'file' | 'memory' | 'unavailable' };
    },
    async machineLog(id: string, signal?: AbortSignal): Promise<MachineLog> {
      const value = await request('machines/' + encodeURIComponent(id) + '/logs', undefined, signal, 15000);
      if (!value || typeof value !== 'object' || !('lines' in value) || !Array.isArray(value.lines)) throw new ApiError('logs-unavailable', 503);
      return value as MachineLog;
    },
    async addObserver(username: string, password: string, role: 'observer' | 'operator' = 'observer', grants: Grants = { machines: [], groups: [], commands: [...commandKinds] }): Promise<{ username: string }> {
      const value = await request('observers', role === 'operator' ? { username, password, role, ...grants } : { username, password });
      if (!value || typeof value !== 'object' || !('username' in value) || typeof value.username !== 'string') throw new ApiError('response', 502);
      return { username: value.username };
    },
    async users(signal?: AbortSignal): Promise<{ users: UserAccess[]; invitations: PendingInvitation[] }> {
      const value = await request('users', undefined, signal);
      if (!value || typeof value !== 'object' || !('users' in value) || !Array.isArray(value.users) || !value.users.every(userAccess)) throw new ApiError('response', 502);
      const invitations = 'invitations' in value && Array.isArray(value.invitations) ? value.invitations.filter(pendingInvitation) : [];
      return { users: value.users as UserAccess[], invitations };
    },
    // MVP-04.4 · invitations, réinitialisation, désactivation.
    async invite(data: { username: string; email: string; role: 'observer' | 'operator' } & Partial<Grants>): Promise<IssuedLink> {
      const value = await request('invitations', { ...data });
      if (!issuedLink(value)) throw new ApiError('response', 502);
      return value;
    },
    async resetLink(username: string): Promise<IssuedLink> {
      const value = await request('invitations/reset', { username });
      if (!issuedLink(value)) throw new ApiError('response', 502);
      return value;
    },
    async cancelInvitation(username: string): Promise<void> { await request('invitations/cancel', { username }); },
    async setDisabled(username: string, disabled: boolean): Promise<void> { await request('users/disabled', { username, disabled }); },
    async removeTotp(username: string): Promise<void> { await request('users/totp-reset', { username }); },
    async checkInvitation(token: string): Promise<{ username: string; kind: 'invite' | 'reset' }> {
      const value = await request('invitations/check', { token });
      if (!ticket(value)) throw new ApiError('response', 502);
      return value;
    },
    async acceptInvitation(token: string, password: string): Promise<{ username: string; kind: 'invite' | 'reset' }> {
      const value = await request('invitations/accept', { token, password });
      if (!ticket(value)) throw new ApiError('response', 502);
      return value;
    },
    /** `cameras` (MVP-07.3) : liste des caméras permises, `null` toutes celles du compte, absent inchangé. */
    async setAccess(username: string, role: 'observer' | 'operator', grants: Grants, cameras?: string[] | null): Promise<UserAccess> {
      const value = await request('users/access', { username, role, ...grants, ...(cameras !== undefined ? { cameras } : {}) });
      if (!userAccess(value)) throw new ApiError('response', 502);
      return value;
    },
    async machineGroups(signal?: AbortSignal): Promise<MachineGroup[]> {
      const value = await request('machine-groups', undefined, signal);
      if (!value || typeof value !== 'object' || !('groups' in value) || !Array.isArray(value.groups) || !value.groups.every(machineGroup)) throw new ApiError('response', 502);
      return value.groups as MachineGroup[];
    },
    async saveMachineGroup(group: { id?: string; name: string; machines: string[] }): Promise<MachineGroup> {
      const value = await request('machine-groups', group);
      if (!machineGroup(value)) throw new ApiError('response', 502);
      return value;
    },
    async deleteMachineGroup(id: string): Promise<void> { await request('machine-groups/delete', { id }); },
    async oidcSettings(signal?: AbortSignal): Promise<OidcSettingsView> {
      const value = await request('oidc/settings', undefined, signal);
      if (!oidcView(value)) throw new ApiError('response', 502);
      return value;
    },
    async checkOidc(settings: OidcSettingsInput): Promise<'ready' | 'unavailable'> {
      const value = await request('oidc/settings/check', { ...settings });
      if (!value || typeof value !== 'object' || !('status' in value) || (value.status !== 'ready' && value.status !== 'unavailable')) throw new ApiError('response', 502);
      return value.status;
    },
    async saveOidc(settings: OidcSettingsInput): Promise<OidcSettingsView> {
      const value = await request('oidc/settings', { ...settings });
      if (!oidcView(value)) throw new ApiError('response', 502);
      return value;
    },
    async oidcMode(mode: 'local' | 'hybrid' | 'oidc'): Promise<OidcSettingsView> {
      const value = await request('oidc/mode', { mode });
      if (!oidcView(value)) throw new ApiError('response', 502);
      return value;
    },
    async linkOidcAdmin(link: boolean): Promise<OidcSettingsView> {
      const value = await request('oidc/admin-link', { link });
      if (!oidcView(value)) throw new ApiError('response', 502);
      return value;
    },
    async enrollment(action: 'status' | 'begin' | 'confirm' | 'cancel' | 'replace' | 'disable' | 'codes', fields: { password?: string; code?: string } = {}) {
      const result = await request('account/totp', { action, ...fields });
      if (result && typeof result === 'object') {
        if ('active' in result && typeof result.active === 'boolean') {
          const remaining = 'remaining' in result && typeof result.remaining === 'number' ? result.remaining : undefined;
          const codes = 'recoveryCodes' in result && Array.isArray(result.recoveryCodes) && result.recoveryCodes.every(code => typeof code === 'string')
            ? result.recoveryCodes as string[] : undefined;
          return { active: result.active, remaining, recoveryCodes: codes, oidc: 'oidc' in result && result.oidc === true };
        }
        if ((action === 'begin' || action === 'replace') && 'uri' in result && typeof result.uri === 'string' && result.uri.startsWith('otpauth://totp/') &&
            'expires' in result && typeof result.expires === 'number') return { uri: result.uri, expires: result.expires };
      }
      throw new ApiError('response', 502);
    },
    async checkSetup(token: string) {
      const result = await request('setup/check', { token }, undefined, 12000);
      if (result && typeof result === 'object' && 'oidc' in result) {
        const value = result.oidc;
        if (value === 'ready' || value === 'observer' || value === 'disabled' || value === 'unavailable') return {
          status: value, totp: 'totp' in result && result.totp === true,
          requiresOidc: 'requiresOidc' in result && result.requiresOidc === true,
        };
      }
      throw new ApiError('response', 502);
    },
    setup(token: string, username: string, password: string, authMode: string) {
      return request('setup', { token, username, password, authMode }, undefined, 12000);
    },
    async version(signal?: AbortSignal): Promise<VersionStatus> {
      const value = await request('version', undefined, signal, 15000);
      if (!value || typeof value !== 'object' || !('updateAvailable' in value) || typeof value.updateAvailable !== 'boolean') throw new ApiError('response', 502);
      return value as VersionStatus;
    },
    login(username: string, password: string, code?: string) { return request('login', { username, password, code }); },
    logout() { return request('logout', {}); },
  };
}

/** MVP-04.1 · pilotage, transfert et lancement : administrateur ou opérateur (le serveur limite l'opérateur à ses machines). */

/** MVP-04.1 : compte local (rôle modifiable) ou identifiant Pocket ID (rôle donné par son groupe, `role: null`).
 * MVP-04.2 : groupes de machines et types de commande attribués. */
export interface Grants { machines: string[]; groups: string[]; commands: CommandKind[] }
export interface UserAccess extends Grants { username: string; role: 'observer' | 'operator' | null; local: boolean; email?: string; disabled: boolean; totp: boolean; cameras: string[] | null }
/** MVP-04.4 */
export interface PendingInvitation { username: string; email?: string; kind: 'invite' | 'reset'; role?: 'observer' | 'operator'; expires: number }
export interface IssuedLink { username: string; expires: number; link: string; emailed: boolean }
function pendingInvitation(value: unknown): value is PendingInvitation {
  if (!value || typeof value !== 'object') return false;
  const item = value as Record<string, unknown>;
  return typeof item.username === 'string' && (item.kind === 'invite' || item.kind === 'reset') && typeof item.expires === 'number';
}
function issuedLink(value: unknown): value is IssuedLink {
  if (!value || typeof value !== 'object') return false;
  const item = value as Record<string, unknown>;
  return typeof item.username === 'string' && typeof item.link === 'string' && /^https?:\/\//.test(item.link) && typeof item.emailed === 'boolean' && typeof item.expires === 'number';
}
function ticket(value: unknown): value is { username: string; kind: 'invite' | 'reset' } {
  if (!value || typeof value !== 'object') return false;
  const item = value as Record<string, unknown>;
  return typeof item.username === 'string' && (item.kind === 'invite' || item.kind === 'reset');
}
export interface MachineGroup { id: string; name: string; machines: string[] }
const strings = (value: unknown) => Array.isArray(value) && value.every(item => typeof item === 'string');
function machineGroup(value: unknown): value is MachineGroup {
  if (!value || typeof value !== 'object') return false;
  const item = value as Record<string, unknown>;
  return typeof item.id === 'string' && typeof item.name === 'string' && strings(item.machines);
}
function userAccess(value: unknown): value is UserAccess {
  if (!value || typeof value !== 'object') return false;
  const item = value as Record<string, unknown>;
  return typeof item.username === 'string' && (item.role === null || item.role === 'observer' || item.role === 'operator') && typeof item.local === 'boolean' &&
    typeof item.disabled === 'boolean' && strings(item.machines) && strings(item.groups) && (item.cameras === null || strings(item.cameras)) && Array.isArray(item.commands) && item.commands.every(kind => (commandKinds as readonly unknown[]).includes(kind));
}

/** MVP-04.3 · assistant Pocket ID. */
export interface OidcSettingsInput { issuer: string; clientId: string; clientSecret: string; adminGroup: string; operatorGroup: string; observerGroup: string }
export interface OidcTestResult { username: string; role: 'admin' | 'operator' | 'observer' | null; groups: string[]; at: number; linkedAdmin: boolean }
export interface OidcSettingsView {
  source: 'env' | 'stored' | 'none'; secure: boolean; redirectUri: string; issuer: string | null; clientId: string | null; secretSet: boolean;
  adminGroup: string | null; operatorGroup: string | null; observerGroup: string | null; active: boolean; mode: 'local' | 'hybrid' | 'oidc';
  adminLinked: boolean; test: OidcTestResult | null;
}
function oidcView(value: unknown): value is OidcSettingsView {
  if (!value || typeof value !== 'object') return false;
  const item = value as Record<string, unknown>;
  return ['env', 'stored', 'none'].includes(item.source as string) && typeof item.redirectUri === 'string' && ['local', 'hybrid', 'oidc'].includes(item.mode as string) &&
    typeof item.active === 'boolean' && typeof item.adminLinked === 'boolean' && (item.test === null || (typeof item.test === 'object' && strings((item.test as Record<string, unknown>).groups)));
}
function pushStatus(value: unknown): PushStatus {
  if (!value || typeof value !== 'object' || typeof (value as PushStatus).publicKey !== 'string' || !Array.isArray((value as PushStatus).devices)) throw new ApiError('response', 502);
  return value as PushStatus;
}
