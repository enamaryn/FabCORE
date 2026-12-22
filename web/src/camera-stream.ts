// MVP-07.2 · lecture d'un flux caméra MJPEG par `fetch` plutôt que par `<img src>` : un navigateur ne signale ni
// la fin ni le gel d'un flux `multipart/x-mixed-replace` (l'image reste figée sans erreur). Ici chaque image est
// découpée, l'absence d'image est détectée et le flux est rouvert avec un délai croissant. Un refus (droits,
// caméra non prise en charge, session expirée) arrête les essais : il ne se corrige pas en réessayant.
import { useEffect, useRef, useState } from 'react';

/** Délai avant le n-ième nouvel essai (0, 1, 2…) : 2 s, 4 s, 8 s, 16 s puis 30 s. */
export const reconnectDelay = (attempt: number): number => Math.min(30_000, 2_000 * 2 ** Math.max(0, attempt));
/** Sans nouvelle image pendant ce délai, le flux est considéré comme gelé et rouvert. */
export const stallTimeout = 15_000;
const maxFrame = 8 * 1024 * 1024;

/** Codes HTTP définitifs : aucun nouvel essai automatique. */
export function finalRefusal(status: number): 'signed-out' | 'forbidden' | 'unsupported' | null {
  return status === 401 ? 'signed-out' : status === 403 ? 'forbidden' : status === 404 ? 'unsupported' : null;
}

const find = (data: Uint8Array, pattern: Uint8Array, from = 0): number => {
  for (let index = data.indexOf(pattern[0]!, from); index >= 0 && index <= data.length - pattern.length; index = data.indexOf(pattern[0]!, index + 1)) {
    let offset = 1;
    while (offset < pattern.length && data[index + offset] === pattern[offset]) offset++;
    if (offset === pattern.length) return index;
  }
  return -1;
};
const join = (left: Uint8Array, right: Uint8Array): Uint8Array => {
  const out = new Uint8Array(left.length + right.length);
  out.set(left); out.set(right, left.length);
  return out;
};
const soi = Uint8Array.of(0xff, 0xd8), eoi = Uint8Array.of(0xff, 0xd9), blank = new TextEncoder().encode('\r\n\r\n');

/**
 * Découpe un flux MJPEG en images JPEG. Avec la frontière du `Content-Type`, une partie est rendue dès que son
 * `Content-Length` est atteint, sinon à la frontière suivante ; sans frontière, entre les marqueurs SOI et EOI.
 * Un tampon de plus de 8 Mio sans image complète est abandonné (flux invalide).
 */
export function createMjpegParser(contentType: string, onFrame: (frame: Uint8Array) => void) {
  const boundary = /boundary\s*=\s*"?([-A-Za-z0-9_.]+)/i.exec(contentType)?.[1]?.replace(/^--/, '');
  const delimiter = boundary ? new TextEncoder().encode('--' + boundary) : null;
  let buffer: Uint8Array = new Uint8Array(0);
  const emit = (part: Uint8Array) => { const start = find(part, soi); if (start >= 0) onFrame(part.subarray(start)); };
  function parts() {
    while (delimiter) {
      const first = find(buffer, delimiter);
      if (first < 0) return;
      const headersEnd = find(buffer, blank, first + delimiter.length);
      if (headersEnd < 0) return;
      const headers = new TextDecoder().decode(buffer.subarray(first + delimiter.length, headersEnd));
      const body = headersEnd + blank.length;
      const length = Number(/content-length\s*:\s*(\d+)/i.exec(headers)?.[1] ?? NaN);
      if (Number.isFinite(length)) {
        if (buffer.length < body + length) return;
        emit(buffer.subarray(body, body + length));
        buffer = buffer.slice(body + length);
        continue;
      }
      const next = find(buffer, delimiter, body);
      if (next < 0) return;
      let end = next;
      if (buffer[end - 2] === 0x0d && buffer[end - 1] === 0x0a) end -= 2;
      emit(buffer.subarray(body, end));
      buffer = buffer.slice(next);
    }
    for (;;) {
      const start = find(buffer, soi);
      if (start < 0) { buffer = buffer.slice(-1); return; }
      const end = find(buffer, eoi, start + 2);
      if (end < 0) { buffer = buffer.slice(start); return; }
      onFrame(buffer.slice(start, end + 2));
      buffer = buffer.slice(end + 2);
    }
  }
  return {
    push(chunk: Uint8Array) {
      buffer = join(buffer, chunk);
      parts();
      if (buffer.length > maxFrame) throw new Error('camera-frame-too-large');
    },
  };
}

export type LiveState = { kind: 'idle' } | { kind: 'connecting' } | { kind: 'live' } | { kind: 'retrying'; at: number; attempt: number }
  | { kind: 'signed-out' } | { kind: 'forbidden' } | { kind: 'unsupported' };
/** Ouvre une requête de flux ; `round` change à chaque essai pour que le navigateur n'en réutilise aucune. */
export type OpenStream = (round: number, signal: AbortSignal) => Promise<Response>;

/**
 * Flux en direct dans l'image `image` (à garder montée) tant que `enabled` est vrai et que l'onglet est visible ; reconnexion
 * automatique après une coupure, une erreur réseau, un refus temporaire (429, 5xx) ou 15 s sans image.
 */
export function useLiveCamera(open: OpenStream, enabled: boolean) {
  const image = useRef<HTMLImageElement>(null);
  const [state, setState] = useState<LiveState>({ kind: 'idle' });
  const [visible, setVisible] = useState(() => typeof document === 'undefined' || document.visibilityState !== 'hidden');
  useEffect(() => {
    const change = () => setVisible(document.visibilityState !== 'hidden');
    document.addEventListener('visibilitychange', change);
    return () => document.removeEventListener('visibilitychange', change);
  }, []);
  useEffect(() => {
    if (!enabled || !visible) { setState({ kind: 'idle' }); return; }
    const stop = new AbortController();
    let shown: string | undefined, element: HTMLImageElement | null = null, attempt = 0, round = 0;
    const show = (frame: Uint8Array) => {
      const next = URL.createObjectURL(new Blob([frame as Uint8Array<ArrayBuffer>], { type: 'image/jpeg' }));
      element = image.current;
      if (element) element.src = next;
      if (shown) URL.revokeObjectURL(shown);
      shown = next;
    };
    const wait = (delay: number) => new Promise<void>(done => {
      const timer = setTimeout(done, delay);
      stop.signal.addEventListener('abort', () => { clearTimeout(timer); done(); }, { once: true });
    });
    void (async () => {
      while (!stop.signal.aborted) {
        setState(current => current.kind === 'live' ? current : { kind: 'connecting' });
        const attemptAbort = new AbortController();
        const signal = AbortSignal.any([stop.signal, attemptAbort.signal]);
        let stall: ReturnType<typeof setTimeout> | undefined;
        const arm = () => { clearTimeout(stall); stall = setTimeout(() => attemptAbort.abort(), stallTimeout); };
        try {
          arm();
          const response = await open(++round, signal);
          const refusal = finalRefusal(response.status);
          if (refusal) { clearTimeout(stall); setState({ kind: refusal }); return; }
          if (response.ok && response.body) {
            const reader = response.body.getReader();
            const parser = createMjpegParser(response.headers.get('Content-Type') ?? '', frame => {
              arm(); attempt = 0; show(frame); setState(current => current.kind === 'live' ? current : { kind: 'live' });
            });
            for (;;) {
              const { value, done } = await reader.read();
              if (done) break;
              parser.push(value);
            }
          }
        } catch { /* coupure, gel ou flux invalide : nouvel essai ci-dessous */ } finally { clearTimeout(stall); attemptAbort.abort(); }
        if (stop.signal.aborted) return;
        const delay = reconnectDelay(attempt++);
        setState({ kind: 'retrying', at: Date.now() + delay, attempt });
        await wait(delay);
      }
    })();
    return () => { stop.abort(); if (shown) URL.revokeObjectURL(shown); element?.removeAttribute('src'); };
  }, [open, enabled, visible]);
  return { image, state };
}
