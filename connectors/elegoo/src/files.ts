import { canvasMapping, canvasPlan, type CanvasFile } from './canvas.ts';
import type { Readable } from 'node:stream';
import type { MachineFile } from '../../../packages/connector-sdk/src/index.ts';
import type { CC2Connection, CC2Result } from './types.ts';

interface NativeFile extends CanvasFile { type?: string }
interface FilePorts {
  fetcher: typeof fetch;
  filePath(path: string): string | false;
  privateIPv4(host: string): boolean;
  queryCanvas?: ((machine: CC2Connection) => Promise<CC2Result>) | undefined;
  queryFiles?: ((machine: CC2Connection) => Promise<CC2Result>) | undefined;
  upload(machine: CC2Connection, name: string, source: Readable, size: number): Promise<string | null>;
}
export class CC2DownloadFetchError extends Error {
  constructor(cause: unknown) {
    super('operation-failed', { cause });
  }
}

type Request = (machine: CC2Connection, method: number, params: Record<string, unknown>) => Promise<boolean>;

/** Inventaire/lecture/lancement CC2 natifs ; transfert segmenté partagé injecté, jamais copié. */
export function createCC2Files(rpc: Request, { fetcher, queryFiles, queryCanvas, filePath, privateIPv4, upload }: FilePorts) {
  const valid = (path: string) => filePath(path) && !path.includes('/');
  async function inventory(machine: CC2Connection) {
    const result = await queryFiles?.(machine);
    if (result?.error_code !== 0 || !Array.isArray(result.file_list)) throw new Error('files-unavailable');
    return (result.file_list as NativeFile[]).filter(item => item && (!item.type || item.type === 'file') && valid(item.filename));
  }
  async function find(machine: CC2Connection, path: string) {
    if (!valid(path)) throw new Error('invalid-file');
    const matches = (await inventory(machine)).filter(item => item.filename === path);
    if (matches.length !== 1) throw new Error('missing');
    return matches[0]!;
  }
  async function plan(machine: CC2Connection, file: NativeFile) {
    if (!queryCanvas || !machine.serial) throw new Error('canvas-invalid');
    return canvasPlan(machine.serial, file, await queryCanvas(machine));
  }
  const native = queryFiles ? {
    async canvasPlan(machine: CC2Connection, path: string) {
      return plan(machine, await find(machine, path));
    },
    async list(machine: CC2Connection): Promise<MachineFile[]> {
      const entries = await inventory(machine);
      return [...new Map(entries.map(item => [item.filename, { path: item.filename,
        size: Number.isSafeInteger(item.size) && item.size! >= 0 ? item.size! : null,
        modified: Number.isFinite(item.create_time) && item.create_time! > 0 && item.create_time! < 100000000000 ? item.create_time! * 1000 : null,
        storage: 'internal' as const,
      }])).values()];
    },
    async download(machine: CC2Connection, path: string, signal?: AbortSignal) {
      if (!filePath(path) || path.includes('/')) throw new Error('invalid-file');
      const host = new URL(machine.origin).hostname;
      if (!privateIPv4(host)) throw new Error('invalid-machine');
      const url = new URL('/download', 'http://' + host);
      url.searchParams.set('file_name', path); url.searchParams.set('X-Token', machine.accessCode);
      const timeout = AbortSignal.timeout(30000);
      const fetchSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
      let response: Response;
      try {
        response = await fetcher(url, { redirect: 'error', signal: fetchSignal });
      } catch (cause) {
        throw new CC2DownloadFetchError(cause);
      }
      if (!response.ok) return response;
      const type = response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase();
      if (type && ['text/html', 'application/json'].includes(type)) { await response.body?.cancel(); throw new Error('files-unavailable'); }
      return response;
    },
  } : {};
  return {
    ...native,
    async upload(machine: CC2Connection, name: string, source: Readable, size: number) {
      if (!valid(name)) throw new Error('invalid-file');
      if (native.list && (await native.list(machine)).some(item => item.path.toLowerCase() === name.toLowerCase())) throw new Error('file-exists');
      const stored = await upload(machine, name, source, size);
      if (!stored || !queryFiles) return stored;
      const matches = (await inventory(machine)).filter(item => item.filename === stored);
      if (matches.length !== 1 || matches[0]?.size !== size) throw new Error('upload-unknown');
      return stored;
    },
    async start(machine: CC2Connection, path: string, options?: {
      canvas?: { revision: unknown; slots: unknown };
      beforeSend: () => Promise<void>;
    }) {
      if (!valid(path)) throw new Error('invalid-file');
      const file = queryFiles ? await find(machine, path) : null;
      const selection = options?.canvas;
      if (selection && !file) throw new Error('canvas-invalid');
      const slot_map = selection ? canvasMapping(await plan(machine, file!), selection.revision, selection.slots) : [];
      await options?.beforeSend();
      return rpc(machine, 1020, { storage_media: 'local', filename: path,
        config: { delay_video: false, printer_check: true, print_layout: 'A', bedlevel_force: false, slot_map } });
    },
  };
}
