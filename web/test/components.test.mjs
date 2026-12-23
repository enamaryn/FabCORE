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
  const html = render(FleetPage, { machines: Array.from({ length: 8 }, (_, i) => ({ ...machine, id: 'test-' + i })), overview: true, role: 'observer', activity: [] });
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
  const page = render(FleetPage, { machines: [printing], overview: false, role: 'observer', activity: [] });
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
    assert.equal(shellPage(parseRoute('#' + screen)), screen);
    const html = render(Shell, { ...props, page: shellPage(parseRoute('#' + screen)) });
    const current = [...html.matchAll(/<a [^>]*aria-current="page"[^>]*>/g)].map(match => match[0]);
    assert.deepEqual(current.map(link => link.match(/href="([^"]+)"/)?.[1]), ['#' + screen], screen + ' : seul le lien du menu Compte est allumé');
  }
  assert.equal(shellPage(parseRoute('#access-oidc')), 'access');
  // Sans droit d'administration : message « réservé à l'administrateur », aucun lien allumé (MVP-02.18).
  for (const role of ['operator', 'observer']) {
    const html = render(Shell, { ...props, role, page: shellPage(parseRoute('#audit')) });
    assert.doesNotMatch(html, /aria-current="page"/, role + ' : aucun lien allumé');
  }
  assert.equal(shellPage(parseRoute('#security')), 'security');
  assert.equal(shellPage(parseRoute('#machine/00000000-0000-4000-8000-000000000001/files')), 'machines');
  assert.equal(shellPage(parseRoute('#history')), 'history');
});
test('React navigation mobile : Atelier, Machines, Alertes, Plus ; Plus allumé sur ses rubriques (MVP-02.1)', async () => {
  const { shellPage, parseRoute } = await server.ssrLoadModule('/src/route.ts');
  const { MorePage, AdminOnly } = await server.ssrLoadModule('/src/components/MorePage.tsx');
  const props = { username: 'Atelier', role: 'operator', language: 'fr', theme: 'system', onLanguage() {}, onTheme() {}, onLogout() {} };
  const bar = page => render(Shell, { ...props, page }).split('aria-label="Navigation mobile"')[1];
  assert.deepEqual([...bar('home').matchAll(/href="(#[a-z]+)"/g)].map(match => match[1]), ['#home', '#machines', '#alerts', '#more']);
  assert.match(bar('home'), /Atelier/);
  for (const screen of ['more', 'cameras', 'library', 'projects', 'production', 'history']) {
    assert.equal(shellPage(parseRoute('#' + screen)), screen);
    assert.match(bar(screen), /<a href="#more" aria-current="page">/, screen + ' : Plus allumé');
  }
  assert.doesNotMatch(bar('security'), /aria-current/, 'écran du menu Compte : Plus éteint');
  const operator = render(MorePage, { role: 'operator' });
  for (const screen of ['cameras', 'library', 'projects', 'production', 'history']) assert.match(operator, new RegExp('href="#' + screen + '"'));
  assert.doesNotMatch(operator, /#access|#audit|Administration/);
  assert.match(render(MorePage, { role: 'admin' }), /href="#access"[\s\S]*href="#setup"/);
  const denied = render(AdminOnly, { role: 'observer' });
  assert.match(denied, /Écran réservé à l’administrateur/); assert.match(denied, /Observateur/); assert.match(denied, /href="#home"/);
});
test('React vue d’ensemble et parc (MVP-02.4, 02.5) : activité de l’historique serveur, filtre par état sur l’écran Machines', () => {
  const events = [
    { type: 'event', id: 'e1', at: '2026-12-23T10:00:00.000Z', machineId: 'm-1', name: 'Voron <b>', kind: 'status', from: 'printing', status: 'done' },
    { type: 'event', id: 'e2', at: '2026-12-23T09:00:00.000Z', machineId: 'm-1', name: 'Voron <b>', kind: 'command', command: 'pause', actor: 'julie' },
  ];
  const overview = render(FleetPage, { machines: [machine], overview: true, role: 'observer', activity: events });
  assert.match(overview, /Activité récente/); assert.match(overview, /Voron &lt;b&gt;/); assert.match(overview, /href="#machine\/m-1"/);
  assert.equal((overview.match(/class="activity row"/g) ?? []).length, 2);
  assert.doesNotMatch(overview, /Tous les états/, 'vue d’ensemble : pas de filtre');
  assert.match(render(FleetPage, { machines: [machine], overview: true, role: 'observer', activity: [] }), /Aucun événement enregistré/);
  assert.match(render(FleetPage, { machines: [machine], overview: true, role: 'observer', activity: 'failed' }), /Activité récente indisponible/);
  assert.match(render(FleetPage, { machines: [machine], overview: true, role: 'observer' }), /Chargement de l’activité/);
  const fleet = render(FleetPage, { machines: [machine], overview: false, role: 'observer' });
  assert.match(fleet, /<option value=""[^>]*>Tous les états<\/option>/); assert.match(fleet, /<option value="paused">En pause<\/option>/);
  assert.doesNotMatch(render(FleetPage, { machines: [], overview: false, role: 'observer' }), /Tous les états/, 'parc vide : pas de filtre');
});
test('React catalogue des connecteurs et familles (MVP-02.16, 02.17) : fiche, ajout du type, laser sans buse ni plateau', async () => {
  const { ConnectorCard } = await server.ssrLoadModule('/src/components/machines/ConnectorsPage.tsx');
  const { parseRoute, shellPage } = await server.ssrLoadModule('/src/route.ts');
  const connector = { kind: 'longer-ray5', model: 'Longer · Ray5 Wi-Fi', form: 'longer-ray5', port: null, required: false, manufacturer: 'Longer', protocol: 'GRBL TCP / ESP3D',
    authentication: 'none', discovery: 'lan', maturity: 'partial', family: 'laser', capabilities: { camera: false, commands: true, files: true, controls: true, temperatures: false, terminal: true, filaments: null } };
  const card = render(ConnectorCard, { connector, count: 2 });
  assert.match(card, /Longer · Ray5 Wi-Fi/); assert.match(card, /Partiel/); assert.match(card, /GRBL TCP \/ ESP3D/); assert.match(card, /détection sur le réseau local/);
  assert.match(card, /data-available="false">Températures : non/); assert.match(card, /2 machines du parc/); assert.match(card, /href="#machines\/add\/longer-ray5"/);
  assert.deepEqual(parseRoute('#connectors'), { kind: 'connectors' }); assert.equal(shellPage(parseRoute('#connectors')), 'machines');
  assert.deepEqual(parseRoute('#machines/add/longer-ray5'), { kind: 'machine-add', connector: 'longer-ray5' });
  assert.equal(parseRoute('#machines/add/<script>'), null); assert.equal(parseRoute('#machines/add/Ray5'), null);
  const laser = { ...machine, kind: 'longer-ray5', capabilities: { temperatures: false } };
  const cards = render(FleetPage, { machines: [laser], overview: false, role: 'admin' });
  assert.doesNotMatch(cards, /Buse|Plateau/); assert.match(cards, /href="#connectors"/);
  assert.match(render(FleetPage, { machines: [machine], overview: false, role: 'admin' }), /Buse/);
  assert.doesNotMatch(render(FleetPage, { machines: [machine], overview: false, role: 'operator' }), /#connectors/);
});
