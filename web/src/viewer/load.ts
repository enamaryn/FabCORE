// Lecture en flux d'un fichier G-code (machine ou fichier local) vers le parseur unique, avec progression et
// annulation : quitter le visualiseur interrompt la lecture et libère la réponse. Le G-code binaire Prusa (`.bgcode`)
// est demandé tel quel puis décodé dans le navigateur (MVP-09.3).
import { createGcodeParser, type GcodeResult } from '../../../poc/gcode.mjs';
import { binaryGcode } from '../files.ts';
import { BgcodeError, createBgcodeReader } from './bgcode.ts';

export class ViewerLoadError extends Error {
  readonly code: string;
  constructor(code: string) { super(code); this.code = code; }
}

export type Source = { kind: 'machine'; machineId: string; path: string } | { kind: 'local'; file: Blob & { name?: string } } | { kind: 'library'; id: string; name: string };

const nameOf = (source: Source) => source.kind === 'machine' ? source.path : source.kind === 'library' ? source.name : source.file.name ?? '';
const urlOf = (source: Exclude<Source, { kind: 'local' }>) => source.kind === 'library' ? '/api/library/' + encodeURIComponent(source.id)
  // Le binaire est demandé en original (`download=1`) : le serveur ne le sert jamais comme texte.
  : '/api/machines/' + encodeURIComponent(source.machineId) + '/file?path=' + encodeURIComponent(source.path) + (binaryGcode(source.path) ? '&download=1' : '');

export async function loadGcode(source: Source, { laser, signal, onProgress, fetcher = fetch }: {
  laser: boolean; signal: AbortSignal; onProgress?: (read: number, size: number) => void; fetcher?: typeof fetch;
}): Promise<GcodeResult> {
  let response: Response;
  if (source.kind === 'local') response = new Response(source.file);
  else {
    try { response = await fetcher(urlOf(source), { signal, credentials: 'same-origin' }); }
    catch (error) { if (signal.aborted) throw error; throw new ViewerLoadError('network'); }
    if (!response.ok) {
      let code = '';
      try { code = String((await response.json() as { error?: unknown }).error ?? ''); } catch { /* corps vide */ }
      throw new ViewerLoadError(/^[a-z][a-z0-9-]{0,60}$/.test(code) ? code : 'files-unavailable');
    }
  }
  const size = source.kind === 'local' ? source.file.size : Number(response.headers.get('content-length')) || 0;
  const parser = createGcodeParser({ laser });
  if (!response.body) throw new ViewerLoadError('files-unavailable');
  const binary = binaryGcode(nameOf(source)) ? createBgcodeReader() : null;
  const reader = binary ? response.body.getReader() : response.body.pipeThrough(new TextDecoderStream()).getReader();
  const abort = () => { void reader.cancel().catch(() => {}); };
  signal.addEventListener('abort', abort, { once: true });
  let read = 0, shown = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (signal.aborted) throw signal.reason ?? new DOMException('Aborted', 'AbortError');
      if (done) { binary?.end(); break; }
      if (binary) parser.write(await binary.write(value as Uint8Array));
      else parser.write(value as string);
      read += value.length;
      if (Date.now() - shown > 150) {
        shown = Date.now();
        onProgress?.(read, size);
        // Rend la main au navigateur pendant les gros fichiers.
        await new Promise(resolve => setTimeout(resolve));
      }
    }
  } catch (error) {
    if (error instanceof BgcodeError) throw new ViewerLoadError(error.code);
    throw error;
  } finally { signal.removeEventListener('abort', abort); }
  onProgress?.(size || read, size || read);
  return parser.finish();
}
