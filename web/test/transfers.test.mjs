import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createInstance } from 'i18next';
import ICU from 'i18next-icu';
import { I18nextProvider } from 'react-i18next';
import { createServer } from 'vite';
import { canCopy, canLaunch, connectionSignature, safetySignature, transferCandidates } from '../src/file-batch.ts';

const machine = (id, changes = {}) => ({ id, name: id, kind: 'klipper', status: 'ready', cameraOpen: false, capabilities: { files: true, printJob: true, fileFamily: 'fdm' }, ...changes });
const source = machine('source');

test('Candidates require storage, same family and explicit project support for .3mf', () => {
  const candidates = [source, machine('plain'), machine('project', { capabilities: { files: true, projects: true } }), machine('laser', { capabilities: { files: true, fileFamily: 'laser', projects: true } }), machine('none', { capabilities: { files: false } })];
  const prusa = machine('mk4', { kind: 'prusalink' });
  assert.deepEqual(transferCandidates(source, 'part.bgcode', [...candidates, prusa]), [prusa]);
  assert.deepEqual(transferCandidates(source, 'folder/model.gcode', candidates).map(m => m.id), ['plain', 'project']);
  assert.deepEqual(transferCandidates(source, 'folder/model.3MF', candidates).map(m => m.id), ['project']);
  assert.deepEqual(transferCandidates(candidates[3], 'job.gcode', candidates).map(m => m.id), []);
});
test('Copy and launch gates read current roles, capabilities and states', () => {
  const target = machine('target');
  assert.equal(canCopy(source, target, 'a.gcode', 'admin'), true);
  for (const role of ['observer', '']) assert.equal(canCopy(source, target, 'a.gcode', role), false);
  assert.equal(canCopy(source, target, 'a.gcode', 'operator'), true); // MVP-04.1
  for (const status of ['offline', 'connecting']) {
    assert.equal(canCopy({ ...source, status }, target, 'a.gcode', 'admin'), false);
    assert.equal(canCopy(source, { ...target, status }, 'a.gcode', 'admin'), false);
  }
  for (const status of ['printing', 'paused', 'offline', 'connecting', 'error']) assert.equal(canLaunch({ ...target, status }, 'admin'), false);
  assert.equal(canLaunch({ ...target, status: 'done' }, 'admin'), true);
  assert.equal(canLaunch(target, 'observer'), false);
  assert.equal(canLaunch(undefined, 'admin'), false);
  for (const transport of ['tcp', 'esp3d']) {
    const laser = machine('laser', { kind: 'longer-ray5', transport });
    assert.equal(canLaunch(laser, 'admin'), false);
    assert.equal(canLaunch({ ...laser, status: 'done' }, 'admin'), false);
  }
  assert.equal(canLaunch({ ...target, capabilities: { files: true, printJob: false } }, 'admin'), false);
});

const resources = Object.fromEntries(['fr', 'en'].map(lang => [lang, { transfers: JSON.parse(readFileSync(new URL(`../locales/${lang}/transfers.json`, import.meta.url), 'utf8')) }]));
const i18n = createInstance(); await i18n.use(ICU).init({ resources, lng: 'fr', defaultNS: 'transfers', interpolation: { escapeValue: false } });
const server = await createServer({ configFile: new URL('../vite.config.ts', import.meta.url).pathname, server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true }, logLevel: 'error' });
after(() => server.close());
const { TransferDialog } = await server.ssrLoadModule('/src/components/files/TransferDialog.tsx');
test('Dialog renders React markup with accessible names, explicit copy action and separate namespace', () => {
  const props = { source, path: 'folder/<part>.gcode', machines: [source, machine('target')], role: 'admin', api: { transfer() { throw new Error('render must not copy'); }, print() { throw new Error('render must not start'); } }, close() {}, changed() {} };
  const html = renderToStaticMarkup(createElement(I18nextProvider, { i18n }, createElement(TransferDialog, props)));
  assert.match(html, /<dialog[^>]+aria-labelledby/); assert.match(html, />Envoyer</); assert.match(html, /folder\/&lt;part&gt;.gcode/); assert.doesNotMatch(html, /Lancer/);
  // Une seule destination (Community) : liste à choix unique, aucune case multiple.
  assert.match(html, /<select[^>]*required/); assert.doesNotMatch(html, /type="checkbox"/);
  const observer = renderToStaticMarkup(createElement(I18nextProvider, { i18n }, createElement(TransferDialog, { ...props, role: 'observer' })));
  assert.match(observer, /<select[^>]+disabled/); assert.match(observer, /type="submit"[^>]+disabled/);
});
test('French and English catalogs cover identical keys and render safety confirmations', async () => {
  const keys = value => Object.entries(value).flatMap(([key, item]) => typeof item === 'object' ? keys(item).map(sub => `${key}.${sub}`) : [key]).sort();
  assert.deepEqual(keys(resources.fr.transfers), keys(resources.en.transfers));
  for (const lang of ['fr', 'en']) {
    await i18n.changeLanguage(lang);
    for (const key of keys(resources[lang].transfers)) { const rendered = i18n.t(key); assert.notEqual(rendered, key); assert.doesNotMatch(rendered, /\{[^}]+\}/); }
    assert.ok(i18n.t('laserConfirm').length > 40); assert.match(i18n.t('externalConfirm'), /AMS\/CANVAS/);
  }
});

test('Ray5 copies require ready/done on BOTH source and destination; ESP3D cannot start', () => {
  const ray = id => machine(id, { kind: 'longer-ray5', capabilities: { files: true, fileFamily: 'laser' } });
  for (const status of ['printing', 'paused', 'offline', 'connecting', 'error']) {
    assert.equal(canCopy({ ...ray('source'), status }, ray('target'), 'a.nc', 'admin'), false);
    assert.equal(canCopy(ray('source'), { ...ray('target'), status }, 'a.nc', 'admin'), false);
  }
  assert.equal(canCopy({ ...ray('source'), status: 'done' }, ray('target'), 'a.nc', 'admin'), true);
  assert.equal(canLaunch(machine('esp', { transport: 'esp3d' }), 'admin'), false);
});

test('Approved connection and safety signatures reject edited same-id connections and changed confirmations', () => {
  const target = machine('target', { origin: 'http://machine-one', transport: 'sdcp', serial: 'old' });
  const approved = safetySignature(target), connection = connectionSignature(target);
  for (const change of [{ origin: 'http://machine-two' }, { transport: 'esp3d' }, { serial: 'new' }, { kind: 'other' }]) {
    assert.notEqual(connectionSignature({ ...target, ...change }), connection);
    assert.notEqual(safetySignature({ ...target, ...change }), approved);
  }
  assert.notEqual(safetySignature({ ...target, capabilities: { ...target.capabilities, externalFilament: true } }), approved);
  assert.notEqual(safetySignature({ ...target, capabilities: { ...target.capabilities, fileFamily: 'laser' } }), approved);
  assert.equal(safetySignature({ ...target, status: 'done', name: 'Renamed' }), approved, 'telemetry and display names do not replace the connection');
});
