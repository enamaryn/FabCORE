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
  const machine = { status: 'ready', file: '', progress: 0, starts: [], uploads: [], commands: [], offline: new Set(), issue: null, webcams: [] };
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
    if (pathname === '/server/webcams/list') return json({ result: { webcams: machine.webcams } });
    return json({ result: 'ok' });
  }
  // `offline` : adresses injoignables (câble débranché) ; `issue` : erreur signalée par la machine.
  const readPrinter = async target => {
    if (machine.offline.has(new URL(target.origin).host)) throw new TypeError('fetch failed');
    return { status: machine.issue ? 'error' : machine.status, nozzle: machine.status === 'printing' ? 210 : 24, bed: machine.status === 'printing' ? 60 : 23,
      progress: machine.progress, file: machine.file, issue: machine.issue };
  };
  // Commandes (pause, reprise, arrêt) : chaque tentative est consignée, une machine injoignable ne répond pas.
  const sendCommand = async (target, action) => {
    const host = new URL(target.origin).host;
    machine.commands.push({ host, action });
    if (machine.offline.has(host)) throw new TypeError('fetch failed');
    return true;
  };
  return { machine, files, fetchFiles, readPrinter, sendCommand };
}

/**
 * Démarre FabCore et Chromium. `close()` arrête tout et efface le dossier de données temporaire.
 * `options` (MVP-14) complète `createFabCore` (découverte, caméra, notifications, slicer) ; `restart()` arrête
 * le serveur puis le relance sur le même dossier et le même port, comme un redémarrage du service.
 */
export async function startBench(options = {}) {
  await ensureWebBuild();
  const directory = await mkdtemp(join(tmpdir(), 'fabcore-e2e-'));
  const port = await freePort();
  const origin = `http://127.0.0.1:${port}`;
  const klipper = createKlipper();
  const start = () => createFabCore({ directory, origin, activationToken: 'e2e-activation-token', logLevel: 'error',
    readPrinter: klipper.readPrinter, fetchFiles: klipper.fetchFiles, sendCommand: klipper.sendCommand, versionFetch: async () => { throw new Error('hors ligne'); },
    scan: async () => [], openCamera: async () => { throw new Error('aucune caméra'); }, ...options });
  const listen = async () => {
    const started = start();
    await new Promise(resolve => started.server.listen(port, '127.0.0.1', resolve));
    return started;
  };
  const stop = async server => { server.closeAllConnections?.(); await new Promise(resolve => server.close(resolve)); };
  let { server, token } = await listen();
  // Navigateur fourni par l'environnement (FABCORE_E2E_CHROMIUM) ou installé par `npx playwright-core install chromium`.
  const browser = await chromium.launch(process.env.FABCORE_E2E_CHROMIUM ? { executablePath: process.env.FABCORE_E2E_CHROMIUM } : {});
  return {
    origin, token, klipper, browser, directory,
    stop: () => stop(server),
    async restart() { await stop(server); ({ server } = await listen()); },
    async close() {
      await browser.close();
      await stop(server);
      await rm(directory, { recursive: true, force: true });
    },
  };
}
