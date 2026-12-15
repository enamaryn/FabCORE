import { sameHostStream } from '../../../packages/connector-sdk/src/index.ts';

interface Machine { origin: string; serial: string; accessCode: string }
interface Dependencies {
  validOrigin: (input: string) => string | null;
  readResponse: (response: Response) => Promise<unknown>;
  fetcher?: typeof fetch;
}
const states = new Map([
  ['ready', 'ready'], ['cancel', 'ready'], ['completed', 'done'], ['printing', 'printing'],
  ['pause', 'paused'], ['error', 'error']
]);
const transitions = new Set(['busy', 'calibrate_doing', 'heating', 'pausing', 'canceling', 'downloading', 'cloud_slicing', 'sending', 'unzipping']);
const actions = new Map([['pause', 'pause'], ['resume', 'continue'], ['stop', 'cancel']]);
const number = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value : null;

export function createFlashforgeServices({ validOrigin, readResponse, fetcher = fetch }: Dependencies) {
  async function request(machine: Machine, action?: string, signal?: AbortSignal) {
    const { origin, serial, accessCode } = machine;
    if (validOrigin(origin) !== origin || !origin.startsWith('http://') || new URL(origin).port !== '8898' ||
        !serial || !accessCode) throw new SyntaxError();
    const payload = action ? { cmd: 'jobCtl_cmd', args: { jobID: '', action } } : undefined;
    const timeout = AbortSignal.timeout(3000);
    const response = await fetcher(origin + (action ? '/control' : '/detail'), {
      method: 'POST', redirect: 'error', signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ serialNumber: serial, checkCode: accessCode, payload })
    });
    if (!response.ok) {
      await response.body?.cancel();
      if ([401, 403].includes(response.status)) return { code: 1 };
      throw new Error('flashforge-connection');
    }
    const data = await readResponse(response) as { code?: number; detail?: Record<string, unknown> } | null;
    if (!data || !Number.isInteger(data.code)) throw new SyntaxError();
    return data;
  }

  async function read(machine: Machine, { signal }: { signal?: AbortSignal } = {}) {
    const failure = (issue: string) => ({
      status: issue === 'flashforge-connection' ? 'offline' : 'error', issue, nozzle: null, bed: null, progress: 0, file: ''
    });
    try {
      const { code, detail } = await request(machine, undefined, signal);
      if (code === 1) return failure('flashforge-access');
      if (code !== 0 || !detail || typeof detail.status !== 'string') return failure('flashforge-response');
      const status = states.get(detail.status) ?? 'connecting';
      const ratio = number(detail.printProgress);
      return {
        status, transitioning: status === 'connecting',
        issue: status === 'error' ? 'flashforge-error' :
          status === 'connecting' && !transitions.has(detail.status) ? 'flashforge-response' : null,
        nozzle: number(detail.rightTemp), bed: number(detail.platTemp),
        progress: status === 'done' ? 100 : ratio !== null && ratio >= 0 && ratio <= 1 ? Math.round(ratio * 100) : 0,
        file: typeof detail.printFileName === 'string' ? detail.printFileName.slice(0, 200) : ''
      };
    } catch (error) {
      signal?.throwIfAborted();
      return failure(error instanceof SyntaxError ? 'flashforge-response' : 'flashforge-connection');
    }
  }

  async function command(machine: Machine, action: string) {
    const native = actions.get(action);
    if (!native) return false;
    return (await request(machine, native)).code === 0;
  }

  async function webcam(machine: Machine, signal: AbortSignal) {
    const { code, detail } = await request(machine, undefined, signal);
    return code === 0 ? sameHostStream(detail?.cameraStreamUrl, machine.origin, machine.origin, validOrigin) : null;
  }

  return { read, command, webcam };
}
