// MVP-12.2 · banc des parcours navigateur : vrai serveur FabCore (`createFabCore`), interface compilée,
// machine Klipper simulée en mémoire. Aucun matériel, aucun réseau extérieur, aucune donnée réelle.
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { createFabCore } from '../poc/server.mjs';
import { ensureWebBuild } from '../src/http/web-build.ts';

const freePort = () => new Promise((resolve, reject) => {
  const probe = createServer();
  probe.once('error', reject);
  probe.listen(0, '127.0.0.1', () => { const { port } = probe.address(); probe.close(() => resolve(port)); });
});

/** Moonraker simulé : liste, envoi, lecture et lancement d'un fichier. Chaque lancement est consigné. */
export function createKlipper() {
  const files = new Map([['support.gcode', 'G28\nG1 X10 Y10 Z0.2 E1\n']]);
  const machine = { status: 'ready', file: '', progress: 0, starts: [], uploads: [] };
  const json = value => Response.json(value);
  async function fetchFiles(url, options = {}) {
    const { pathname, searchParams } = new URL(url);
    if (pathname === '/server/files/list') {
      return json({ result: [...files].map(([path, text]) => ({ path, size: text.length, modified: 1_766_400_000 })) });
    }
    if (pathname === '/server/files/upload') {
      const body = Buffer.from(await new Response(options.body).arrayBuffer()).toString('latin1');
      const name = body.match(/filename="([^"]+)"/)?.[1] ?? 'envoi.gcode';
      files.set(name, body);
      machine.uploads.push(name);
      return json({ result: { item: { path: name, root: 'gcodes' } } });
    }
    if (pathname.startsWith('/server/files/gcodes/')) {
      const text = files.get(decodeURIComponent(pathname.slice('/server/files/gcodes/'.length)));
      return text === undefined ? new Response('', { status: 404 }) : new Response(text);
    }
    if (pathname === '/printer/print/start') {
      machine.starts.push(searchParams.get('filename'));
      Object.assign(machine, { status: 'printing', file: searchParams.get('filename'), progress: 0.1 });
      return json({ result: 'ok' });
    }
    if (pathname === '/server/webcams/list') return json({ result: { webcams: [] } });
    return json({ result: 'ok' });
  }
  const readPrinter = async () => ({ status: machine.status, nozzle: machine.status === 'printing' ? 210 : 24, bed: machine.status === 'printing' ? 60 : 23,
    progress: machine.progress, file: machine.file, issue: null });
  return { machine, files, fetchFiles, readPrinter };
}

/** Démarre FabCore et Chromium. `close()` arrête tout et efface le dossier de données temporaire. */
export async function startBench() {
  await ensureWebBuild();
  const directory = await mkdtemp(join(tmpdir(), 'fabcore-e2e-'));
  const port = await freePort();
  const origin = `http://127.0.0.1:${port}`;
  const klipper = createKlipper();
  const { server, token } = createFabCore({ directory, origin, activationToken: 'e2e-activation-token', logLevel: 'error',
    readPrinter: klipper.readPrinter, fetchFiles: klipper.fetchFiles, versionFetch: async () => { throw new Error('hors ligne'); },
    scan: async () => [], openCamera: async () => { throw new Error('aucune caméra'); } });
  await new Promise(resolve => server.listen(port, '127.0.0.1', resolve));
  // Navigateur fourni par l'environnement (FABCORE_E2E_CHROMIUM) ou installé par `npx playwright-core install chromium`.
  const browser = await chromium.launch(process.env.FABCORE_E2E_CHROMIUM ? { executablePath: process.env.FABCORE_E2E_CHROMIUM } : {});
  return {
    origin, token, klipper, browser,
    async close() {
      await browser.close();
      server.closeAllConnections?.();
      await new Promise(resolve => server.close(resolve));
      await rm(directory, { recursive: true, force: true });
    },
  };
}
