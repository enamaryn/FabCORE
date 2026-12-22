import { jobDurations, type HttpFilePorts, type FileStorage, type MachineFile } from '../../../packages/connector-sdk/src/index.ts';

export interface PrusaLinkConnection { origin: string; apiKey?: string | undefined }
export type PrusaLinkStatus = 'connecting' | 'ready' | 'printing' | 'paused' | 'done' | 'error' | 'offline';
/** Forme POC préservée ; conversion vers la télémétrie commune par l'adaptateur du registre. */
export interface PrusaLinkSnapshot {
  status: PrusaLinkStatus;
  issue: string | null;
  nozzle: number | null;
  bed: number | null;
  progress: number;
  file: string;
  jobId?: number;
  /** MVP-06.1 : `job.time_printing` et `job.time_remaining` de `/api/v1/status`, en secondes. */
  elapsedSeconds?: number;
  remainingSeconds?: number;
}
export type PrusaLinkRequest = RequestInit & { duplex?: 'half' };
export type PrusaLinkFetch = (url: string, options: PrusaLinkRequest) => Promise<Response>;
export type PrusaLinkPorts = Pick<HttpFilePorts, 'validOrigin' | 'readResponse' | 'encodePath' | 'filePath'>;

interface Status { printer?: { state?: unknown; temp_nozzle?: unknown; temp_bed?: unknown }; job?: { id?: unknown; progress?: unknown; time_printing?: unknown; time_remaining?: unknown } | null }
interface Storage { path?: unknown; available?: unknown; read_only?: unknown; free_space?: unknown }
interface Entry { name?: unknown; type?: unknown; size?: unknown; m_timestamp?: unknown }

const statuses = new Map<unknown, PrusaLinkStatus>([
  ['IDLE', 'ready'], ['READY', 'ready'], ['PRINTING', 'printing'], ['PAUSED', 'paused'],
  ['BUSY', 'connecting'], ['FINISHED', 'done'], ['STOPPED', 'ready'],
  ['ATTENTION', 'error'], ['ERROR', 'error'], ['OFFLINE', 'offline'],
]);
const finite = (value: unknown): value is number => Number.isFinite(value);
const unavailable = (status: PrusaLinkStatus, issue: string): PrusaLinkSnapshot => ({ status, issue, nozzle: null, bed: null, progress: 0, file: '' });
const temperature = (value: unknown) => finite(value) ? value : null;
const validKey = (key: unknown): key is string => typeof key === 'string' && /^[!-~]{1,256}$/.test(key);
const validId = (id: unknown): id is number => typeof id === 'number' && Number.isSafeInteger(id) && id >= 0;
// Support d'après le premier dossier PrusaLink (`usb`, `local`, `sdcard`) ; un nom inconnu reste « stockage de la machine ».
const prusaStorage = (path: string): FileStorage => ({ usb: 'usb', local: 'internal', sdcard: 'sd', sd: 'sd' } as const)[path.split('/')[0]!.toLowerCase() as 'usb'] ?? 'machine';
const storagePath = (path: unknown): path is string => typeof path === 'string' && /^\/[a-zA-Z0-9_-]+\/?$/.test(path);

/** Protocole PrusaLink unique (API v1, clé `X-Api-Key`), sans import du cœur ou du POC. */
export function createPrusaLinkServices({ validOrigin, readResponse, encodePath, filePath }: PrusaLinkPorts) {
  const valid = (machine: PrusaLinkConnection) => validOrigin(machine.origin) === machine.origin && validKey(machine.apiKey);

  async function readPrusaLink(machine: PrusaLinkConnection, { fetcher = fetch as PrusaLinkFetch, signal }: { fetcher?: PrusaLinkFetch; signal?: AbortSignal | undefined } = {}): Promise<PrusaLinkSnapshot> {
    if (!valid(machine)) return unavailable('error', 'prusalink-access');
    const timeout = AbortSignal.timeout(3000);
    const options: PrusaLinkRequest = { method: 'GET', redirect: 'error', headers: { 'X-Api-Key': machine.apiKey! },
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout };
    try {
      const response = await fetcher(machine.origin + '/api/v1/status', options);
      if (!response.ok) {
        await response.body?.cancel();
        return unavailable('error', [401, 403].includes(response.status) ? 'prusalink-access' : 'prusalink-response');
      }
      const { printer, job } = (await readResponse(response) as Status | null) ?? {};
      const status = statuses.get(printer?.state);
      if (!printer || !status) return unavailable('error', 'prusalink-response');
      let jobId = validId(job?.id) ? job.id : undefined;
      let file = '';
      if (status === 'printing' || status === 'paused') {
        try {
          const details = await fetcher(machine.origin + '/api/v1/job', options);
          if (details.ok && details.status !== 204) {
            const value = await readResponse(details) as { id?: unknown; file?: { display_name?: unknown; name?: unknown } } | null;
            if (validId(value?.id)) {
              if (jobId !== undefined && jobId !== value.id) return unavailable('connecting', 'prusalink-response');
              jobId = value.id;
            }
            const name = value?.file?.display_name ?? value?.file?.name;
            if (typeof name === 'string') file = name.slice(0, 200);
          } else await details.body?.cancel();
        } catch { /* Les détails du fichier sont facultatifs quand l'état est disponible. */ }
      }
      const progress = job?.progress;
      return {
        status, issue: status === 'error' ? 'prusalink-printer-error' : null,
        nozzle: temperature(printer.temp_nozzle), bed: temperature(printer.temp_bed),
        progress: finite(progress) ? Math.round(Math.max(0, Math.min(100, progress))) : 0,
        file, ...(jobId !== undefined ? { jobId } : {}),
        ...jobDurations(status === 'printing' || status === 'paused', job?.time_printing, job?.time_remaining),
      };
    } catch (error) {
      return error instanceof SyntaxError ? unavailable('error', 'prusalink-response') : unavailable('offline', 'prusalink-connection');
    }
  }

  /** Commandes et fichiers ; une erreur serveur laisse l'issue inconnue, jamais renvoyée. */
  function createPrusaOperations(fetcher: PrusaLinkFetch = fetch) {
    function call(machine: PrusaLinkConnection, path: string, options: PrusaLinkRequest = {}) {
      if (!valid(machine)) throw new Error('invalid-machine');
      return fetcher(machine.origin + path, { redirect: 'error', ...options,
        headers: { 'X-Api-Key': machine.apiKey!, ...options.headers as Record<string, string> }, signal: options.signal ?? AbortSignal.timeout(15000) });
    }
    async function json<T>(machine: PrusaLinkConnection, path: string): Promise<T> {
      const response = await call(machine, path);
      if (!response.ok) { await response.body?.cancel(); throw new Error('prusalink-response'); }
      return await readResponse(response) as T;
    }
    async function accepted(machine: PrusaLinkConnection, path: string, options: PrusaLinkRequest) {
      const response = await call(machine, path, options);
      await response.body?.cancel();
      if (response.status >= 500) throw new Error('command-unconfirmed');
      return response.ok;
    }
    function validTarget(path: string) {
      return Boolean(filePath(path) && path.includes('/') && storagePath('/' + path.split('/')[0]));
    }
    return {
      async command(machine: PrusaLinkConnection, action: string, expectedId?: number) {
        if (!['pause', 'resume', 'stop'].includes(action)) return false;
        const response = await call(machine, '/api/v1/job');
        if (!response.ok || response.status === 204) { await response.body?.cancel(); return false; }
        const job = await readResponse(response) as { id?: unknown; state?: unknown } | null;
        if (!validId(job?.id) || (expectedId !== undefined && job.id !== expectedId)) return false;
        if (job.state !== undefined) {
          const allowed = action === 'stop' ? ['PRINTING', 'PAUSED'] : [action === 'pause' ? 'PRINTING' : 'PAUSED'];
          if (typeof job.state !== 'string' || !allowed.includes(job.state)) return false;
        }
        return accepted(machine, '/api/v1/job/' + String(job.id) + (action === 'stop' ? '' : '/' + action), { method: action === 'stop' ? 'DELETE' : 'PUT' });
      },
      files: {
        async list(machine: PrusaLinkConnection) {
          const { storage_list: storage } = await json<{ storage_list?: unknown }>(machine, '/api/v1/storage');
          if (!Array.isArray(storage)) throw new Error('prusalink-response');
          const out: MachineFile[] = [];
          let directories = 0;
          async function walk(path: string, depth = 0): Promise<void> {
            if (out.length >= 301 || depth > 6 || ++directories > 40) return;
            const folder = await json<{ children?: Entry[] }>(machine, '/api/v1/files/' + encodePath(path) + '/');
            if (!Array.isArray(folder?.children)) throw new Error('prusalink-response');
            for (const entry of folder.children) {
              if (out.length >= 301) return;
              if (typeof entry?.name !== 'string' || entry.name === '.' || entry.name === '..' || entry.name.trim() !== entry.name || entry.name.includes('/')) continue;
              const target = path + '/' + entry.name;
              if (entry.type === 'FOLDER' && filePath(target + '/a.gcode')) await walk(target, depth + 1);
              else if (entry.type === 'PRINT_FILE' && filePath(target)) out.push({ path: target, size: finite(entry.size) && entry.size >= 0 ? entry.size : null, modified: finite(entry.m_timestamp) ? entry.m_timestamp * 1000 : null, storage: prusaStorage(target) });
            }
          }
          for (const entry of storage as Storage[]) if (storagePath(entry?.path) && entry.available === true) await walk(entry.path.replace(/^\/|\/$/g, ''));
          return out;
        },
        async download(machine: PrusaLinkConnection, path: string, signal?: AbortSignal) {
          if (!validTarget(path)) throw new Error('invalid-download');
          const info = await json<{ refs?: { download?: unknown } }>(machine, '/api/v1/files/' + encodePath(path));
          const ref = info?.refs?.download;
          if (typeof ref !== 'string' || !ref) throw new Error('invalid-download');
          const url = new URL(ref, machine.origin);
          const resource = decodeURIComponent(url.pathname);
          const direct = /^\/(usb|local|sdcard)\//.test(resource) && resource === '/' + path;
          if (url.origin !== machine.origin || url.username || url.password || url.hash ||
              (!direct && resource !== '/api/files/' + path + '/raw')) throw new Error('invalid-download');
          return call(machine, url.pathname + url.search, signal ? { signal } : {});
        },
        async upload(machine: PrusaLinkConnection, name: string, source: NonNullable<RequestInit['body']>, size: number) {
          if (!filePath(name) || name.includes('/') || !Number.isSafeInteger(size) || size < 1) return null;
          const storage = (await json<{ storage_list?: Storage[] }>(machine, '/api/v1/storage')).storage_list?.find(entry => entry?.available === true &&
            entry.read_only === false && storagePath(entry.path) && (!finite(entry.free_space) || entry.free_space >= size));
          if (!storage) return null;
          const path = (storage.path as string).replace(/^\/|\/$/g, '') + '/' + name;
          if (!validTarget(path)) return null;
          const response = await call(machine, '/api/v1/files/' + encodePath(path), { method: 'PUT', body: source, duplex: 'half',
            headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': String(size), 'Print-After-Upload': '?0', Overwrite: '?0' } }).catch(() => { throw new Error('upload-unknown'); });
          await response.body?.cancel();
          if (response.status === 409) throw new Error('file-exists');
          if (response.status >= 500) throw new Error('upload-unknown');
          return response.ok ? path : null;
        },
        start: async (machine: PrusaLinkConnection, path: string) => validTarget(path) && accepted(machine, '/api/v1/files/' + encodePath(path), { method: 'POST' }),
      },
    };
  }

  return { readPrusaLink, createPrusaOperations };
}
