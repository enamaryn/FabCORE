import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createInstance } from 'i18next';
import ICU from 'i18next-icu';
import { I18nextProvider } from 'react-i18next';
import { IntlMessageFormat } from 'intl-messageformat';
import { createServer } from 'vite';

const resources = Object.fromEntries(['fr', 'en'].map(lang => [lang, Object.fromEntries(readdirSync(new URL('../locales/fr/', import.meta.url)).filter(name => name.endsWith('.json')).map(name => name.slice(0, -5)).map(ns => [ns, JSON.parse(readFileSync(new URL(`../locales/${lang}/${ns}.json`, import.meta.url), 'utf8'))]))]));
const i18n = createInstance(); await i18n.use(ICU).init({ resources, lng: 'fr', defaultNS: 'common', fallbackLng: ['en', 'fr'], interpolation: { escapeValue: false } });
const server = await createServer({ configFile: new URL('../vite.config.ts', import.meta.url).pathname, server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true }, logLevel: 'error' });
after(() => server.close());
const { FleetPage, FilamentDots, Shell } = await server.ssrLoadModule('/src/components/index.ts');
const { resources: bundledResources } = await server.ssrLoadModule('/src/i18n.ts');
const render = (component, props) => renderToStaticMarkup(createElement(I18nextProvider, { i18n }, createElement(component, props)));
const machine = { id: 'test-id', name: '<img src=x onerror=alert(1)>', kind: 'bambu', model: 'P2S', status: 'ready', cameraOpen: false, nozzle: null, bed: null };
function flatten(data, prefix = '') { return Object.entries(data).flatMap(([key, value]) => typeof value === 'string' ? [[prefix + key, value]] : flatten(value, prefix + key + '.')); }
test('React : catalogues complets FR/EN, aucune clé orpheline et syntaxe ICU valide', () => {
  assert.deepEqual(bundledResources, resources, 'Les catalogues chargés par Vite correspondent aux catalogues validés');
  for (const ns of Object.keys(resources.fr)) {
    const fr = flatten(resources.fr[ns]), en = flatten(resources.en[ns]);
    assert.deepEqual(fr.map(([key]) => key).sort(), en.map(([key]) => key).sort());
    for (const [lang, data] of [['fr', fr], ['en', en]]) for (const [, value] of data) assert.doesNotThrow(() => new IntlMessageFormat(value, lang));
  }
});
test('React parc : toutes les machines, inconnus explicites, texte échappé, aucune caméra et observateur sans ajout', () => {
  const html = render(FleetPage, { machines: Array.from({ length: 8 }, (_, i) => ({ ...machine, id: 'test-' + i })), overview: true, role: 'observer', events: [] });
  assert.equal((html.match(/<article/g) ?? []).length, 8);
  assert.match(html, /&lt;img/); assert.doesNotMatch(html, /onerror="|<img|<video|camera\/|screen=add/);
  assert.match(html, /Non communiqué/); assert.doesNotMatch(html, /0 °C/);
});
test('React parc (MVP-06.1, 06.5) : liste par ligne, temps écoulé et restant estimé, noms échappés', async () => {
  const { MachineList } = await server.ssrLoadModule('/src/components/FleetPage.tsx');
  const { JobTimes } = await server.ssrLoadModule('/src/components/JobTimes.tsx');
  const printing = { ...machine, id: 'p', status: 'printing', progress: 50, file: 'cube.gcode', nozzle: 210, bed: 60, job: { startedAt: new Date(Date.now() - 3600_000).toISOString(), approximate: false } };
  const html = render(MachineList, { machines: [machine, printing] });
  assert.equal((html.match(/<tr>/g) ?? []).length, 3);
  assert.match(html, /&lt;img/); assert.doesNotMatch(html, /<img|onerror="/);
  assert.match(html, /href="#machine\/p"/); assert.match(html, /cube\.gcode/); assert.match(html, /50 %/);
  const now = Date.parse(printing.job.startedAt) + 3600_000;
  assert.match(render(JobTimes, { machine: printing, now }), /Écoulé 1 h 00 · <span[^>]*>reste ≈ 1 h 00/);
  assert.match(render(JobTimes, { machine: { ...printing, job: { ...printing.job, approximate: true } }, now }), /Écoulé au moins 1 h 00<\/small>/);
  assert.equal(render(JobTimes, { machine, now }), '');
  // Restant donné par la machine : sans « ≈ », avec l'aide qui le dit ; restant seul quand le début est inconnu.
  const native = render(JobTimes, { machine: { ...printing, remainingSeconds: 1800, checkedAt: new Date(now).toISOString() }, now });
  assert.match(native, /Écoulé 1 h 00 · <span title="Durée restante donnée par la machine\.">reste 30 min/);
  assert.match(render(JobTimes, { machine: { ...printing, job: undefined, remainingSeconds: 600, checkedAt: new Date(now).toISOString() }, now }), /^<small class="job-times"><span[^>]*>reste 10 min<\/span><\/small>$/);
  // La page propose les deux affichages ; les cartes restent l'affichage par défaut.
  const page = render(FleetPage, { machines: [printing], overview: false, role: 'observer', events: [] });
  assert.match(page, /aria-pressed="true"[^>]*>Cartes/); assert.match(page, />Liste</); assert.match(page, /<article/);
});
test('React pastilles : priorité des modules réels, actif, multi-module compact et couleur confinée', () => {
  const data = { ...machine, manualSpool: { material: 'ABS', color: '#FF00FF' }, filaments: [
    { id: 0, slots: [{ id: 0, occupied: true, color: '#FFFFFF' }] },
    { id: 1, slots: [{ id: 0, occupied: true, color: '#000000', active: true }, { id: 1, occupied: false }, { id: 2, color: 'url(javascript:alert(1))' }] },
  ] };
  const html = render(FilamentDots, { machine: data });
  assert.match(html, /2 AMS/); assert.match(html, /data-active="true"/); assert.match(html, /data-empty="true"/);
  assert.doesNotMatch(html, /javascript:|#FF00FF|Saisie manuelle/);
  const manual = render(FilamentDots, { machine: { ...machine, manualSpool: data.manualSpool } });
  assert.match(manual, /Saisie manuelle/); assert.match(manual, /#FF00FF/);
  assert.equal(render(FilamentDots, { machine: { ...machine, kind: 'longer-ray5' } }), '');
});
test('React navigation : rôle observateur sans administration et interface conservée reliée explicitement', () => {
  const props = { username: 'Atelier', page: 'machines', language: 'fr', theme: 'system', onLanguage() {}, onTheme() {}, onLogout() {} };
  const observer = render(Shell, { ...props, role: 'observer' });
  assert.doesNotMatch(observer, /#cloud|#access|#diagnostics|#notifications/);
  assert.match(observer, /Navigation mobile/); assert.match(observer, /aria-current="page"/);
  const admin = render(Shell, { ...props, role: 'admin' }); assert.doesNotMatch(admin, /#cloud|screen=cloud/, 'comptes cloud retirés (LAN uniquement)'); assert.match(admin, /href="#notifications"/, "notifications : écran React (#121)");
});
test('React navigation : un écran du menu Compte n’allume aucun lien latéral ni de la barre du bas', async () => {
  const { shellPage, parseRoute } = await server.ssrLoadModule('/src/route.ts');
  const props = { username: 'Atelier', role: 'admin', language: 'fr', theme: 'system', onLanguage() {}, onTheme() {}, onLogout() {} };
  for (const screen of ['security', 'diagnostics', 'audit', 'notifications', 'access', 'setup']) {
    assert.equal(shellPage(parseRoute('#' + screen), 'admin'), screen);
    const html = render(Shell, { ...props, page: shellPage(parseRoute('#' + screen), 'admin') });
    const current = [...html.matchAll(/<a [^>]*aria-current="page"[^>]*>/g)].map(match => match[0]);
    assert.deepEqual(current.map(link => link.match(/href="([^"]+)"/)?.[1]), ['#' + screen], screen + ' : seul le lien du menu Compte est allumé');
  }
  assert.equal(shellPage(parseRoute('#access-oidc'), 'admin'), 'access');
  // Sans droit d'administration, la vue d'ensemble affichée à la place garde son lien allumé.
  for (const role of ['operator', 'observer']) assert.equal(shellPage(parseRoute('#audit'), role), 'home');
  assert.equal(shellPage(parseRoute('#security'), 'observer'), 'security');
  assert.equal(shellPage(parseRoute('#machine/00000000-0000-4000-8000-000000000001/files'), 'observer'), 'machines');
  assert.equal(shellPage(parseRoute('#history'), 'observer'), 'history');
});
