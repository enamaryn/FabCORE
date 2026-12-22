import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createInstance } from 'i18next';
import ICU from 'i18next-icu';
import { I18nextProvider } from 'react-i18next';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createServer } from 'vite';
import { connectionSignature } from '../src/file-batch.ts';
const resources = { fr: Object.fromEntries(readdirSync(new URL('../locales/fr/', import.meta.url)).filter(n => n.endsWith('.json')).map(n => [n.slice(0, -5), JSON.parse(readFileSync(new URL('../locales/fr/' + n, import.meta.url), 'utf8'))])) };
const i18n = createInstance(); await i18n.use(ICU).init({ resources, lng: 'fr', interpolation: { escapeValue: false } });
const server = await createServer({ configFile: new URL('../vite.config.ts', import.meta.url).pathname, server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true }, logLevel: 'error' });
after(() => server.close());
const { MachineDetail } = await server.ssrLoadModule('/src/components/machine/MachineDetail.tsx');
const { PrintFileDialog } = await server.ssrLoadModule('/src/components/files/PrintFileDialog.tsx');
const id = '11111111-1111-4111-8111-111111111111';
const machine = { id, name: 'Ender', kind: 'klipper', origin: 'http://192.168.1.40:7125', model: 'Moonraker', status: 'ready', cameraOpen: false, capabilities: { files: true, commands: true } };
const api = new Proxy({}, { get() { return () => assert.fail('SSR must not contact any machines'); } });
function render(m = machine, role = 'admin', inventory = { files: Array.from({ length: 22 }, (_, i) => ({ path: `folder/part${i + 1}.gcode`, size: null, modified: null, storage: 'internal' })), truncated: true, limit: 300 }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(['files', role, id, connectionSignature(m)], inventory);
  try { return renderToStaticMarkup(createElement(QueryClientProvider, { client }, createElement(I18nextProvider, { i18n }, createElement(MachineDetail, { id, machines: [m], api, actor: role, role, tab: 'files', samples: [], stale: false })))); }
  finally { client.clear(); }
}
test('React fichiers : onglet exact sans caméra, cinq lignes, inconnus explicites et droits lecture/écriture', () => {
  const html = render(); assert.equal((html.match(/<tr>/g) ?? []).length, 6); assert.match(html, /Page 1 \/ 5/); assert.match(html, /300 fichiers les plus récents/); assert.match(html, /Non communiqué/);
  assert.match(html, /Envoyer un fichier/); assert.match(html, />Transférer<\/button>/); assert.match(html, />Lancer<\/button>/); assert.doesNotMatch(html, /data-machine-block|<img|<video/);
  assert.match(html, /aria-current="page">Fichiers/); assert.match(html, /view\/folder%2Fpart1.gcode"/); assert.match(html, /download=1&amp;path=folder%2Fpart1.gcode/);
  const observer = render(machine, 'observer'); assert.doesNotMatch(observer, /type="file"|>Transférer<\/button>|>Lancer<\/button>/); assert.match(observer, />Télécharger<\/a>/); assert.match(observer, />Visualiser<\/a>/);
});
test('React fichiers : limites de stockage honnêtes et absence de fausse liste vide après erreur ou hors ligne', () => {
  const retained = render({ ...machine, kind: 'elegoo-cc1', capabilities: { files: true, retainedOnly: true } }, 'admin', { files: [], truncated: false });
  assert.match(retained, /Fichiers envoyés via FabCore/); assert.match(retained, /préinstallés/); assert.doesNotMatch(retained, /Aucun fichier pris en charge/);
  const unsupported = render({ ...machine, kind: 'bambu-cloud', capabilities: {} }); assert.match(unsupported, /Inventaire des fichiers indisponible/); assert.match(unsupported, /Visualiser un fichier local/); assert.doesNotMatch(unsupported, /Envoyer un fichier|Chargement de la liste/);
  const offline = render({ ...machine, status: 'offline' }); assert.match(offline, /Connexion indisponible/); assert.doesNotMatch(offline, />Télécharger<\/a>|>Lancer<\/button>/);
  const ray = render({ ...machine, kind: 'longer-ray5', status: 'printing' }); assert.match(ray, /uniquement à l’arrêt/); assert.doesNotMatch(ray, />Télécharger<\/a>|>Lancer<\/button>/);
});
test('MVP-09.4 : supports lus et non lus, copies FabCore à part, filtre par support et inventaire indisponible explicite', () => {
  const cc2 = { ...machine, kind: 'elegoo', capabilities: { files: true, storages: ['internal'], unreadStorages: ['usb'] } };
  const native = render(cc2, 'admin', { files: [{ path: 'cube.gcode', size: 12, modified: 0, storage: 'internal' }], truncated: false, limit: 300 });
  assert.match(native, /Inventaire lu sur la machine · Mémoire interne/); assert.match(native, /Non lu par FabCore · Clé USB/);
  assert.match(native, /<td>Mémoire interne<\/td>/); assert.match(native, /href="#library">Bibliothèque/); assert.doesNotMatch(native, /Tous les supports/, 'pas de filtre pour un seul support');
  const p2s = { ...machine, kind: 'bambu', capabilities: { files: true, projects: true, storages: ['machine', 'cache'], unreadStorages: [] } };
  const both = render(p2s, 'admin', { files: [{ path: 'cube.3mf', size: 12, modified: 0, storage: 'machine' }, { path: 'cache/plate.gcode', size: 5, modified: null, storage: 'cache' }], truncated: false, limit: 300 });
  assert.match(both, /Tous les supports/); assert.match(both, /<td>Cache de la machine<\/td>/); assert.match(both, /view\/cube.3mf"/); assert.doesNotMatch(both, /Non lu par FabCore/);
  const retained = render({ ...machine, kind: 'elegoo-cc1', capabilities: { files: true, retainedOnly: true, storages: ['fabcore'], unreadStorages: ['internal', 'usb'] } }, 'admin', { files: [{ path: 'sent.gcode', size: 3, modified: 0, storage: 'fabcore' }], truncated: false, limit: 300 });
  assert.match(retained, /Inventaire natif indisponible/); assert.match(retained, /<td>Copie FabCore<\/td>/); assert.match(retained, /Non lu par FabCore · Mémoire interne, Clé USB/);
  const creality = render({ ...machine, kind: 'creality', capabilities: { files: false, storages: [], unreadStorages: ['machine'] } });
  assert.match(creality, /Inventaire des fichiers indisponible/); assert.match(creality, /Non lu par FabCore · Stockage de la machine/); assert.doesNotMatch(creality, /<table|Chargement de la liste/);
});

test('MVP-09.5 : le visualiseur n’est pas déduit du seul support G-code', () => {
  const resin = render({ ...machine, capabilities: { files: true, fileFamily: 'resin', storages: ['usb'] } }, 'admin', { files: [{ path: 'part.gcode', size: 3, modified: 0, storage: 'usb' }], truncated: false, limit: 300 });
  assert.doesNotMatch(resin, />Visualiser<\/a>/); assert.match(resin, />Télécharger<\/a>/);
  const project = render(machine, 'admin', { files: [{ path: 'cube.3mf', size: 3, modified: 0, storage: 'internal' }], truncated: false, limit: 300 });
  assert.doesNotMatch(project, /view\/cube.3mf"/, 'un 3MF ne s’ouvre que sur une machine à projets');
});

test('React fichiers : chemins échappés, lancement exige confirmation, filament externe explicite', () => {
  const path = 'usb/<part>&.gcode', html = render(machine, 'admin', { files: [{ path, size: 12, modified: 0 }], truncated: false }); assert.match(html, /&lt;part&gt;&amp;.gcode/); assert.doesNotMatch(html, /<part>/); assert.match(html, /view\/usb%2F%3Cpart%3E%26.gcode"/);
  const dialog = (m, target = path) => renderToStaticMarkup(createElement(I18nextProvider, { i18n }, createElement(PrintFileDialog, { machine: m, path: target, role: 'admin', stale: false, api, close() {}, changed() {} })));
  assert.match(dialog({ ...machine, kind: 'elegoo' }), /Choisir les bobines CANVAS/);
  assert.doesNotMatch(dialog({ ...machine, kind: 'elegoo-cc1' }), /Choisir les bobines CANVAS/);
  assert.match(dialog(machine), /type="checkbox" required/); assert.match(dialog(machine), /type="submit"[^>]+disabled/);
  assert.match(dialog({ ...machine, kind: 'bambu' }, 'cube.3mf'), /Utiliser l’AMS/);
  assert.doesNotMatch(dialog({ ...machine, kind: 'bambu' }), /Utiliser l’AMS/);
  assert.match(dialog({ ...machine, capabilities: { files: true, externalFilament: true } }), /aucun choix automatique AMS\/CANVAS/);
});

test('Ray5 au repos · carte SD accessible sans démarrage à distance', () => {
  const html = render({ ...machine, kind: 'longer-ray5', transport: 'tcp' }, 'admin',
    { files: [{ path: 'test.nc', size: 12, modified: null }], truncated: false });
  assert.match(html, /Démarrez le fichier directement sur la Ray5/);
  assert.match(html, /view\/test.nc/);
  assert.match(html, />Transférer<\/button>/);
  assert.doesNotMatch(html, />Lancer<\/button>/);
});

test('PrusaLink propose le téléchargement, le lancement et la visualisation du binaire', () => {
  const html = render({ ...machine, kind: 'prusalink' }, 'admin', { files: [{ path: 'usb/test.bgcode', size: 12, modified: null }], truncated: false });
  assert.match(html, /download=1&amp;path=usb%2Ftest.bgcode/);
  assert.match(html, /firmware compatible/);
  assert.match(html, />Lancer<\/button>/);
  assert.match(html, /view\/usb%2Ftest.bgcode/);
});
