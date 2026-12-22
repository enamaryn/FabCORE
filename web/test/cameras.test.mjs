// MVP-07 · caméras : mur des caméras (07.1), plein écran et direct de la fiche (07.2), caméra non permise (07.3).
// Rendu serveur : aucun flux ni aperçu n'est ouvert pendant le rendu.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createInstance } from 'i18next';
import ICU from 'i18next-icu';
import { I18nextProvider } from 'react-i18next';
import { createServer } from 'vite';
const resources = { fr: Object.fromEntries(readdirSync(new URL('../locales/fr/', import.meta.url)).filter(n => n.endsWith('.json')).map(n => [n.slice(0, -5), JSON.parse(readFileSync(new URL('../locales/fr/' + n, import.meta.url), 'utf8'))])) };
const i18n = createInstance(); await i18n.use(ICU).init({ resources, lng: 'fr', defaultNS: 'machine', interpolation: { escapeValue: false } });
const server = await createServer({ configFile: new URL('../vite.config.ts', import.meta.url).pathname, server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true }, logLevel: 'error' });
after(() => server.close());
const { CamerasPage, wallMachines, liveLimit } = await server.ssrLoadModule('/src/components/camera/CamerasPage.tsx');
const { CameraPanel } = await server.ssrLoadModule('/src/components/machine/CameraPanel.tsx');
const { cameraAvailability, liveLabel } = await server.ssrLoadModule('/src/components/camera/CameraFrame.tsx');
const { CameraFields } = await server.ssrLoadModule('/src/components/admin/AccessPage.tsx');
const { parseRoute } = await server.ssrLoadModule('/src/route.ts');
const api = new Proxy({}, { get() { return () => assert.fail('SSR must not contact a machine'); } });
const render = (component, props) => renderToStaticMarkup(createElement(I18nextProvider, { i18n }, createElement(component, props)));
const machine = (id, changes = {}) => ({ id, name: 'M' + id, kind: 'bambu', status: 'ready', cameraOpen: false, capabilities: { camera: true }, ...changes });

test('mur des caméras (MVP-07.1) : caméras permises seulement, ordre du parc, aucune image au rendu', () => {
  const machines = [machine('1'), machine('2', { capabilities: {} }), machine('3', { cameraDenied: true }), machine('4', { status: 'offline' }), machine('<5>')];
  assert.deepEqual(wallMachines(machines).map(entry => entry.id), ['1', '4', '<5>']);
  const html = render(CamerasPage, { machines, api });
  assert.equal((html.match(/data-machine=/g) ?? []).length, 3);
  assert.doesNotMatch(html, /<img|<video/);
  assert.match(html, /Tout en direct/); assert.match(html, /Machine déconnectée/); assert.match(html, /M&lt;5&gt;/);
  assert.doesNotMatch(html, /relaie au plus/, 'limite non atteinte');
  assert.match(render(CamerasPage, { machines: Array.from({ length: liveLimit + 1 }, (_, index) => machine(String(index))), api }), /relaie au plus 8 flux/);
  assert.match(render(CamerasPage, { machines: [machine('2', { capabilities: {} })], api }), /Aucune caméra disponible/);
  assert.deepEqual(parseRoute('#cameras'), { kind: 'cameras' });
});

test('fiche (MVP-07.2, 07.3) : caméra non permise distincte de non prise en charge, libellés du direct', () => {
  assert.deepEqual(['ready', 'offline'].map(status => cameraAvailability(machine('1', { status }))), ['ready', 'offline']);
  assert.equal(cameraAvailability(machine('1', { cameraDenied: true })), 'forbidden');
  assert.equal(cameraAvailability(machine('1', { capabilities: {} })), 'unsupported');
  const denied = render(CameraPanel, { machine: machine('1', { cameraDenied: true }), api });
  assert.match(denied, /Caméra non permise pour votre compte/); assert.doesNotMatch(denied, /Voir la caméra|<img/);
  const ready = render(CameraPanel, { machine: machine('1'), api });
  assert.match(ready, /Voir la caméra/); assert.match(ready, /Pleine page/, 'sans plein écran du navigateur : repli pleine page');
  assert.deepEqual(liveLabel({ kind: 'retrying', at: 0, attempt: 2 }), { key: 'cameraRetrying', values: { attempt: 2 } });
  assert.equal(liveLabel({ kind: 'live' }), null);
});

test('Comptes et accès (MVP-07.3) : toutes les caméras par défaut, liste des machines avec caméra si restreint', () => {
  const machines = [machine('1'), machine('2', { capabilities: {} })];
  const all = render(CameraFields, { cameras: null, change() {}, machines });
  assert.match(all, /Toutes les caméras des machines/); assert.doesNotMatch(all, /M1/);
  const some = render(CameraFields, { cameras: ['1'], change() {}, machines });
  assert.match(some, /M1/); assert.doesNotMatch(some, /M2/);
});
