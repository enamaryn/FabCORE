import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createInstance } from 'i18next';
import ICU from 'i18next-icu';
import { I18nextProvider } from 'react-i18next';
import { createServer } from 'vite';
import { parseRoute } from '../src/route.ts';
const resources = { fr: Object.fromEntries(readdirSync(new URL('../locales/fr/', import.meta.url)).filter(name => name.endsWith('.json')).map(name => [name.slice(0, -5), JSON.parse(readFileSync(new URL('../locales/fr/' + name, import.meta.url), 'utf8'))])) };
const i18n = createInstance(); await i18n.use(ICU).init({ resources, lng: 'fr', interpolation: { escapeValue: false } });
const vite = await createServer({ configFile: new URL('../vite.config.ts', import.meta.url).pathname, server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true }, logLevel: 'error' }); after(() => vite.close());
const wizard = await vite.ssrLoadModule('/src/components/setup/SetupWizard.tsx');
const { SetupInstall, SetupContinue, SetupProgress, setupSteps, pendingSetupStep, rememberSetupStep, firstSignedInStep } = wizard;
const render = (component, data = {}) => { const client = new QueryClient(); for (const [key, value] of Object.entries(data)) client.setQueryData([key], value); return renderToStaticMarkup(createElement(QueryClientProvider, { client }, createElement(I18nextProvider, { i18n }, component))); };
const api = new Proxy({}, { get() { return () => assert.fail('aucune requête au rendu'); } });
const notifications = { ntfy: { mode: 'internal' }, smtp: { enabled: true, host: 'smtp.example.test', port: 587, tls: 'starttls', from: 'fabcore@example.test', to: 'atelier@example.test', auth: true, username: 'atelier' }, internal: { url: 'https://fabcore.example.test/ntfy', topic: 'fabcore' } };
const connectors = [{ kind: 'elegoo', model: 'Elegoo · Centauri Carbon 2', form: 'elegoo', port: null, required: false }];

test('Assistant : huit étapes dans l’ordre de la maquette, étape courante et étapes passées signalées', () => {
  assert.deepEqual([...setupSteps], ['activation', 'admin', 'signin', 'notifications', 'smtp', 'discovery', 'machines', 'review']);
  const html = render(createElement(SetupProgress, { step: 2 }));
  assert.deepEqual([...html.matchAll(/<li[^>]*>([^<]+)<\/li>/g)].map(match => match[1]), ['Activation', 'Administrateur', 'Connexion', 'Notifications', 'SMTP', 'Découverte', 'Machines', 'Vérification']);
  assert.equal((html.match(/class="done"/g) ?? []).length, 2);
  assert.match(html, /aria-current="step"[^>]*>Connexion|class="current"[^>]*aria-current="step"[^>]*>Connexion/);
  assert.deepEqual(parseRoute('#setup'), { kind: 'setup' });
});

test('Assistant avant activation : jeton seul à l’étape 1, administrateur à l’étape 2, aucun appel au rendu', () => {
  const activation = render(createElement(SetupInstall, { api }));
  assert.match(activation, /1\/8 · Activation/);
  assert.match(activation, /Jeton d’activation/);
  assert.doesNotMatch(activation, /new-password|Précédent/);
  const admin = render(createElement(SetupInstall, { api, initialStep: 1 }));
  assert.match(admin, /2\/8 · Administrateur/);
  assert.equal((admin.match(/="new-password"/g) ?? []).length, 2);
  assert.match(admin, /Précédent/);
  assert.doesNotMatch(admin, /Jeton d’activation/, 'le jeton reste en mémoire, jamais réaffiché');
  assert.match(render(createElement(SetupInstall, { api, initialStep: 7 })), /3\/8 · Connexion/, 'les étapes 4 à 8 exigent une session');
});

test('Assistant après activation : ntfy, SMTP avec authentification, découverte, machines puis vérification relue', () => {
  const data = { notifications, connectors, networks: ['192.168.1.0/24'] };
  const ntfy = render(createElement(SetupContinue, { api, initialStep: 3 }), data);
  assert.match(ntfy, /4\/8 · Notifications/); assert.match(ntfy, /Serveur interne FabCore/); assert.doesNotMatch(ntfy, /Précédent/);
  assert.match(ntfy, /Terminer plus tard/);
  const smtp = render(createElement(SetupContinue, { api, initialStep: 4 }), data);
  assert.match(smtp, /5\/8 · SMTP/); assert.match(smtp, /smtp\.example\.test/); assert.match(smtp, /Précédent/);
  const discovery = render(createElement(SetupContinue, { api, initialStep: 5 }), data);
  assert.match(discovery, /6\/8 · Découverte/); assert.match(discovery, /192\.168\.1\.0\/24/);
  const machines = render(createElement(SetupContinue, { api, initialStep: 6 }), data);
  assert.match(machines, /7\/8 · Machines/); assert.match(machines, /Centauri Carbon 2/); assert.match(machines, /Rechercher d’autres machines/);
  const review = render(createElement(SetupContinue, { api, initialStep: 7 }), { ...data,
    session: { installed: true, authenticated: true, username: 'atelier', role: 'admin', oidcEnabled: true },
    'setup-fleet': [{ id: 'a' }, { id: 'b' }] });
  assert.match(review, /8\/8 · Vérification/);
  for (const text of ['Verrouillée, jeton d’activation désactivé', 'atelier', 'Hybride', 'Serveur intégré', 'Activé', '2 machines', 'Terminer et ouvrir l’atelier', '#security']) assert.ok(review.includes(text), text);
  assert.doesNotMatch(review, /Terminer plus tard/);
});

test('Assistant : reprise limitée aux étapes 4 à 8, effacée en fin d’assistant', () => {
  const store = new Map();
  globalThis.localStorage = { getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, String(value)), removeItem: key => store.delete(key) };
  try {
    assert.equal(pendingSetupStep(), null);
    rememberSetupStep(firstSignedInStep); assert.equal(pendingSetupStep(), 3);
    rememberSetupStep(7); assert.equal(pendingSetupStep(), 7);
    store.set('fabcore-setup-step', '1'); assert.equal(pendingSetupStep(), null, 'étape d’avant activation jamais reprise');
    store.set('fabcore-setup-step', '9'); assert.equal(pendingSetupStep(), null);
    rememberSetupStep(null); assert.equal(store.size, 0);
  } finally { delete globalThis.localStorage; }
});
