import WebSocket from 'ws';

type Machine = { id: string; origin: string };
type Report = Record<string, unknown>;
type Options = {
  privateIPv4: (host: string) => boolean;
  connect?: (url: string) => WebSocket;
  timeout?: number;
  stale?: number;
};
const states = ['ready', 'printing', 'done', 'error', 'ready', 'paused'] as const;
const actions = new Map([
  ['pause', { params: { pause: 1 }, before: [1], after: [5] }],
  ['resume', { params: { pause: 0 }, before: [5], after: [1] }],
  ['stop', { params: { stop: 1 }, before: [1, 5], after: [0, 4] }],
]);
const number = (value: unknown) => {
  const n = typeof value === 'string' && /^-?\d+(\.\d+)?$/.test(value) ? Number(value) : value;
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
};
function temperature(value: unknown) {
  const n = number(value);
  return n !== null && n >= -50 && n <= 600 ? n : null;
}
function empty(issue = 'creality-connection') {
  return { status: 'offline', issue, nozzle: null, bed: null, file: '', progress: null };
}

export function createCrealityMonitor({ privateIPv4, timeout = 4000, stale = 20000,
  connect = url => new WebSocket(url, { maxPayload: 512 * 1024, perMessageDeflate: false, followRedirects: false, handshakeTimeout: timeout }),
}: Options) {
  const sessions = new Map<string, ReturnType<typeof open>>();
  let closed = false;
  function host(machine: Machine) {
    const ip = /^ws:\/\/(\d+\.\d+\.\d+\.\d+):9999$/.exec(machine.origin)?.[1];
    return ip && privateIPv4(ip) ? ip : null;
  }

  function open(machine: Machine) {
    const socket = connect(machine.origin + '/');
    let state: number | null = null, nozzle: number | null = null, bed: number | null = null;
    let file = '', progress: number | null = null, fault = false, identified = false, ended = false;
    let issue = 'creality-connection';
    const initial = Promise.withResolvers<void>();
    let pending: { after: number[]; finish: (ok: boolean) => void } | undefined;
    function snapshot() {
      if (ended || !identified || state === null) return empty(issue);
      const status = fault ? 'error' : states[state] ?? 'connecting';
      const active = status === 'printing' || status === 'paused';
      return { status, issue: status === 'error' ? 'creality-error' : status === 'connecting' ? 'creality-state' : null,
        nozzle, bed, file: active ? file : '', progress: active ? progress : null };
    }
    function close() {
      if (ended) return;
      ended = true;
      clearTimeout(expiry);
      clearInterval(heartbeat);
      initial.resolve();
      pending?.finish(false);
      if (sessions.get(machine.id)?.close === close) sessions.delete(machine.id);
      socket.terminate();
    }
    let expiry = setTimeout(close, timeout);
    const heartbeat = setInterval(() => {
      if (socket.readyState === WebSocket.OPEN) {
        try { socket.send(JSON.stringify({ ModeCode: 'heart_beat', msg: new Date().toISOString() })); }
        catch { close(); }
      }
    }, 5000);
    heartbeat.unref();
    socket.on('error', close);
    socket.on('close', close);
    socket.on('message', (raw, binary) => {
      if (ended || binary) return;
      const text = raw.toString();
      if (text === 'ok') return;
      let data: Report;
      try { data = JSON.parse(text); } catch { return; }
      if (!data || typeof data !== 'object' || Array.isArray(data)) return;
      if (data.method === 'get' && data.params && typeof data.params === 'object') data = data.params as Report;
      if (number(data.deviceState) === -1) return close();
      if (!['state', 'nozzleTemp', 'bedTemp', 'bedTemp0', 'printProgress', 'dProgress', 'printFileName', 'err'].some(k => Object.hasOwn(data, k))) return;
      issue = 'creality-report';
      if ('nozzleTemp' in data) nozzle = temperature(data.nozzleTemp);
      if ('bedTemp' in data || 'bedTemp0' in data) bed = temperature(data.bedTemp ?? data.bedTemp0);
      if ('state' in data) {
        const code = number(data.state);
        if (code === null || !Number.isInteger(code) || code < 0 || code > 8) return close();
        state = code;
        if ([0, 2, 3, 4].includes(code)) { file = ''; progress = null; }
      }
      if (typeof data.printFileName === 'string') {
        const next = data.printFileName.slice(0, 200);
        if (next !== file) progress = null;
        file = next;
      }
      if ('printProgress' in data || 'dProgress' in data) {
        const n = number(data.printProgress ?? data.dProgress);
        progress = n !== null && n >= 0 && n <= 100 ? Math.round(n) : null;
      }
      if (data.err && typeof data.err === 'object') {
        const error = data.err as Report;
        const key = number(error.key);
        fault = (number(error.errcode) ?? 0) !== 0 || (key !== null && key !== 0 && key !== 30000);
      }
      if (state === null || (!identified && nozzle === null && bed === null)) return;
      identified = true;
      initial.resolve();
      clearTimeout(expiry);
      issue = 'creality-connection';
      expiry = setTimeout(close, stale);
      if ('state' in data && !fault && pending?.after.includes(state)) pending.finish(true);
    });
    async function command(action: string) {
      const spec = actions.get(action);
      if (!spec || ended || pending || !identified || fault || state === null || !spec.before.includes(state) || socket.readyState !== WebSocket.OPEN) return false;
      return new Promise<boolean>((resolve, reject) => {
        const timer = setTimeout(() => pending?.finish(false), timeout);
        pending = { after: spec.after, finish(ok) {
          clearTimeout(timer);
          pending = undefined;
          if (ok) resolve(true);
          else reject(new Error('command-unconfirmed'));
        } };
        try { socket.send(JSON.stringify({ method: 'set', params: spec.params })); }
        catch { close(); }
      });
    }
    return { origin: machine.origin, initial: initial.promise, snapshot, command, close };
  }
  function session(machine: Machine) {
    if (closed || !host(machine)) return;
    const existing = sessions.get(machine.id);
    if (existing?.origin === machine.origin) return existing;
    existing?.close();
    const current = open(machine);
    sessions.set(machine.id, current);
    return current;
  }
  return {
    host,
    async read(machine: Machine) {
      const current = session(machine);
      if (!current) return empty();
      await current.initial;
      return current.snapshot();
    },
    async probe(machine: Machine, { signal }: { signal?: AbortSignal } = {}) {
      const key = { ...machine, id: 'probe-' + crypto.randomUUID() };
      const existing = sessions.get(machine.id);
      const shared = existing?.origin === machine.origin;
      const current = signal?.aborted ? undefined : shared ? existing : session(key);
      if (!current) return { ok: false, issue: 'creality-connection' };
      if (!shared) signal?.addEventListener('abort', current.close, { once: true });
      try {
        await current.initial;
        const report = current.snapshot();
        return report.status === 'offline' ? { ok: false, issue: report.issue } : { ok: true, issue: null };
      } finally {
        if (!shared) { signal?.removeEventListener('abort', current.close); current.close(); }
      }
    },
    async command(machine: Machine, action: string) {
      const current = sessions.get(machine.id);
      return current?.origin === machine.origin ? current.command(action) : false;
    },
    forget(id: string) { sessions.get(id)?.close(); },
    close() { closed = true; for (const current of sessions.values()) current.close(); },
  };
}
