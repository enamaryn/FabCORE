// MVP-13.4 · captures d'écran des guides utilisateur, en français et en anglais, avec des données fictives :
// vrai serveur FabCore, quatre machines Klipper simulées en mémoire, aucun matériel ni réseau extérieur.
// Lancement : `node e2e/captures.mjs` (navigateur : `npx playwright-core install chromium`, ou FABCORE_E2E_CHROMIUM).
// Résultat : docs/guide/images/<fr|en>/*.png, à relire puis convertir en WebP (qualité 82) avant de les committer, par exemple :
// python3 -c "import glob,os;from PIL import Image;[(Image.open(p).convert('RGB').save(p[:-4]+'.webp',quality=82,method=6),os.remove(p)) for p in glob.glob('docs/guide/images/*/*.png')]"
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { discoveryNetworks } from '../poc/discovery.mjs';
import { createFabCore } from '../poc/server.mjs';
import { ensureWebBuild } from '../src/http/web-build.ts';
import { createKlipper } from './bench.mjs';

const output = new URL('../docs/guide/images/', import.meta.url).pathname;
const port = 39_281;
const origin = `http://127.0.0.1:${port}`;

// États fictifs par nom de machine ; modifiés en cours de route pour remplir l'historique et les alertes.
const printers = {
  'Voron 2.4 · poste 1': { status: 'printing', file: 'boitier-capteur_PETG.gcode', progress: 62, nozzle: 245, bed: 85, elapsedSeconds: 9_480, remainingSeconds: 5_820 },
  'Ender 3 V2': { status: 'printing', file: 'support-camera_PLA.gcode', progress: 18, nozzle: 210, bed: 60, elapsedSeconds: 1_260, remainingSeconds: 5_700 },
  'Sovol SV08': { status: 'printing', file: 'engrenage-test_PLA.gcode', progress: 97, nozzle: 215, bed: 60 },
  'RatRig V-Core 3': { status: 'ready', file: '', progress: 0, nozzle: 24, bed: 23 },
};
const klipper = createKlipper();
klipper.files.set('boitier-capteur_PETG.gcode', 'G28\nG1 X10 Y10 Z0.2 E1\nG1 X60 Y10 E3\nG1 X60 Y60 E5\nG1 X10 Y60 E7\nG1 X10 Y10 E9\n');
const readPrinter = async machine => ({ issue: null, ...(printers[machine.name] ?? printers['RatRig V-Core 3']) });

await ensureWebBuild();
const directory = await mkdtemp(join(tmpdir(), 'fabcore-captures-'));
const { server, token } = createFabCore({ directory, origin, activationToken: 'captures-activation-token', logLevel: 'error', alertIntervalMs: 400,
  readPrinter, fetchFiles: klipper.fetchFiles, versionFetch: async () => { throw new Error('hors ligne'); },
  networks: () => discoveryNetworks({ eth0: [{ family: 'IPv4', address: '192.168.1.10', cidr: '192.168.1.10/24', internal: false }] }),
  scan: async () => [], openCamera: async () => { throw new Error('aucune caméra'); } });
await new Promise(resolve => server.listen(port, '127.0.0.1', resolve));
// Un navigateur par langue : les contrôles natifs (date, choix de fichier) suivent la langue de Chromium.
const launch = language => chromium.launch({ args: [`--lang=${language}`], env: { ...process.env, LANGUAGE: language.replace('-', '_') }, ...(process.env.FABCORE_E2E_CHROMIUM ? { executablePath: process.env.FABCORE_E2E_CHROMIUM } : {}) });
let browser = await launch('fr-FR');
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

try {
  const setup = await browser.newContext();
  const post = async (path, data) => (await setup.request.post(origin + path, { headers: { Origin: origin }, data })).json();
  await post('/api/setup', { username: 'atelier', password: 'mot-de-passe-atelier', token });
  const ids = {};
  for (const [index, name] of Object.keys(printers).entries()) ids[name] = (await post('/api/machines', { name, origin: `http://192.168.1.${41 + index}:7125` })).id;
  await post('/api/observers', { username: 'accueil', password: 'mot-de-passe-accueil' });

  // Historique et alertes : une fabrication se termine, une autre passe en erreur, puis une nouvelle démarre.
  await pause(1500);
  Object.assign(printers['Sovol SV08'], { status: 'done', progress: 100 });
  Object.assign(printers['RatRig V-Core 3'], { status: 'printing', file: 'plaque-signaletique_PLA.gcode', progress: 5, nozzle: 205, bed: 60 });
  await pause(1500);
  Object.assign(printers['RatRig V-Core 3'], { status: 'error', progress: 5, nozzle: 30, bed: 40 });
  await pause(1500);
  Object.assign(printers['Sovol SV08'], { status: 'ready', file: '', progress: 0, nozzle: 26, bed: 24 });
  await pause(1500);

  await setup.request.post(`${origin}/api/library?name=${encodeURIComponent('support-camera_PLA.gcode')}&family=fdm`,
    { headers: { Origin: origin, 'Content-Type': 'application/octet-stream' }, data: Buffer.from('G28\nG1 X10 Y10 Z0.2 E1\n') });
  await setup.request.post(`${origin}/api/library?name=${encodeURIComponent('plaque-signaletique_PLA.gcode')}&family=fdm`,
    { headers: { Origin: origin, 'Content-Type': 'application/octet-stream' }, data: Buffer.from('G28\nG1 X20 Y20 Z0.2 E1\n') });

  const project = await post('/api/projects', { title: 'Signalétique du fablab', origin: 'client', client: 'Mairie', stage: 'design', priority: 'high' });
  await post('/api/projects', { title: 'Boîtier de capteur', stage: 'prototype' });
  await post('/api/projects', { title: 'Porte-outils mural', stage: 'idea' });
  await post('/api/projects', { title: 'Lampe gravée', format: '2d', stage: 'scoping' });
  const day = new Date(); day.setUTCHours(0, 0, 0, 0); // créneaux entre 1 h et 7 h, heure de Paris : visibles sans défiler
  const slot = hours => new Date(day.getTime() + hours * 3_600_000).toISOString();
  await post(`/api/projects/${project.id}/work`, { title: 'Plaques de porte', quantity: 12, material: 'PLA', machineId: ids['RatRig V-Core 3'], estimatedMinutes: 240, scheduledStart: slot(2) });
  await post('/api/production/work', { title: 'Boîtiers capteur', quantity: 4, material: 'PETG', machineId: ids['Voron 2.4 · poste 1'], estimatedMinutes: 360, scheduledStart: slot(0.5) });
  await post('/api/production/work', { title: 'Supports caméra', quantity: 2, material: 'PLA', machineId: ids['Ender 3 V2'], estimatedMinutes: 180, scheduledStart: slot(1) });
  await post('/api/production/work', { title: 'Réimpression client', quantity: 1, material: 'PLA', machineId: ids['Sovol SV08'], estimatedMinutes: 120, scheduledStart: slot(4) });
  const session = await setup.storageState();
  await setup.close();

  const voron = ids['Voron 2.4 · poste 1'];
  const shots = [
    { file: 'vue-ensemble', hash: 'home' },
    { file: 'parc-liste', hash: 'machines', before: async page => page.getByRole('radio', { name: /^(Liste|List)$/ }).or(page.getByRole('button', { name: /^(Liste|List)$/ })).first().click() },
    { file: 'fiche-machine', hash: `machine/${voron}` },
    { file: 'fichiers-machine', hash: `machine/${voron}/files` },
    { file: 'ajout-machine', hash: 'machines/add' },
    { file: 'bibliotheque', hash: 'library' },
    { file: 'historique', hash: 'history' },
    { file: 'alertes', hash: 'alerts' },
    { file: 'projets', hash: 'projects' },
    { file: 'production', hash: 'production' },
    { file: 'comptes-acces', hash: 'access' },
    { file: 'mobile-parc', hash: 'home', mobile: true },
  ];
  for (const [language, locale] of [['fr', 'fr-FR'], ['en', 'en-US']]) {
    if (language === 'en') { await browser.close(); browser = await launch(locale); }
    await mkdir(join(output, language), { recursive: true });
    for (const shot of shots) {
      const context = await browser.newContext({ storageState: session, locale, timezoneId: 'Europe/Paris', colorScheme: 'dark', reducedMotion: 'reduce',
        ...(shot.mobile ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 800 } }) });
      const page = await context.newPage();
      await page.goto(`${origin}/app#${shot.hash}`);
      await page.locator('main h1, main h2').first().waitFor({ timeout: 10_000 });
      if (shot.before) await shot.before(page);
      await page.waitForTimeout(800);
      const png = await page.screenshot({ type: 'png' });
      await writeFile(join(output, language, shot.file + '.png'), png);
      await context.close();
    }
  }
  console.log(`Captures écrites dans ${output} (PNG, à convertir en WebP).`);
} finally {
  await browser.close();
  server.closeAllConnections?.();
  await new Promise(resolve => server.close(resolve));
  await rm(directory, { recursive: true, force: true });
}
