// MVP-12.4 · accessibilité WCAG 2.2 AA dans Chromium, thèmes sombre et clair, bureau et téléphone :
// axe-core (règles wcag2a/aa, wcag21a/aa, wcag22aa) sur les écrans principaux et les états ouverts
// (menu du compte, confirmation de lancement, nouvelle fabrication), puis focus visible au clavier.
// Lancement : `npm run test:e2e` (navigateur : `npx playwright-core install chromium`).
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { startBench } from './bench.mjs';

const axeSource = await readFile(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const tags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
let bench, session, machine;

before(async () => {
  bench = await startBench();
  const setup = await bench.browser.newContext();
  const headers = { Origin: bench.origin };
  await setup.request.post(bench.origin + '/api/setup', { headers, data: { username: 'atelier', password: 'mot-de-passe-atelier', token: bench.token } });
  machine = (await (await setup.request.post(bench.origin + '/api/machines', { headers, data: { name: 'Voron atelier', origin: 'http://192.168.1.40:7125' } })).json()).id;
  await setup.request.post(bench.origin + '/api/production/work', { headers, data: { title: 'Série de supports', machineId: machine } });
  session = await setup.storageState();
  await setup.close();
});
after(() => bench?.close());

async function audit(page, label, problems) {
  await page.evaluate(axeSource);
  const { violations } = await page.evaluate(runOnly => globalThis.axe.run(document, { runOnly }), tags);
  for (const violation of violations) {
    for (const node of violation.nodes.slice(0, 2)) problems.push(`${label} : ${violation.id} · ${node.html.slice(0, 90)}`);
  }
}

const screens = () => ['home', 'more', 'machines', 'machines/add', 'connectors', 'library', 'cameras', 'alerts', 'projects', 'production', 'history',
  'security', 'diagnostics', 'audit', 'notifications', 'access', 'setup', `machine/${machine}`, `machine/${machine}/files`,
  `machine/${machine}/logs`, `machine/${machine}/console`, `machine/${machine}/settings`, `machine/${machine}/tramming`];

for (const theme of ['dark', 'light']) {
  for (const [device, options] of [['bureau', { viewport: { width: 1280, height: 860 } }], ['téléphone', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }]]) {
    test(`WCAG 2.2 AA · thème ${theme === 'dark' ? 'sombre' : 'clair'} · ${device}`, { timeout: 180_000 }, async () => {
      const problems = [];
      const contextFor = async state => {
        const context = await bench.browser.newContext({ ...(state ? { storageState: state } : {}), locale: 'fr-FR', ...options });
        await context.addInitScript(value => localStorage.setItem('fabcore-theme', value), theme);
        return context;
      };
      // Écran de connexion, sans session.
      const anonymous = await contextFor(null);
      const login = await anonymous.newPage();
      await login.goto(bench.origin + '/app');
      await login.getByRole('button', { name: 'Se connecter' }).waitFor();
      await audit(login, 'connexion', problems);
      await anonymous.close();

      const context = await contextFor(session);
      const page = await context.newPage();
      try {
        for (const screen of screens()) {
          await page.goto(`${bench.origin}/app#${screen}`);
          await page.locator('main h1, main h2').first().waitFor({ timeout: 10_000 });
          await page.waitForTimeout(300);
          await audit(page, screen.replace(machine, '{id}'), problems);
        }
        await page.goto(`${bench.origin}/app#home`);
        await page.locator('summary', { hasText: 'Compte et paramètres' }).click();
        await audit(page, 'menu du compte ouvert', problems);
        await page.goto(`${bench.origin}/app#machine/${machine}/files`);
        await page.getByRole('row', { name: /support\.gcode/ }).getByRole('button', { name: 'Lancer' }).click();
        await page.locator('dialog[open]').waitFor();
        await audit(page, 'confirmation de lancement', problems);
        await page.goto(`${bench.origin}/app#production`);
        await page.getByRole('button', { name: 'Nouvelle fabrication' }).click();
        await page.locator('dialog[open]').waitFor();
        await audit(page, 'nouvelle fabrication', problems);
      } finally { await context.close(); }
      assert.deepEqual(problems, []);
    });
  }
}

test('clavier : chaque élément atteint par Tab porte un indicateur de focus visible', { timeout: 60_000 }, async () => {
  const context = await bench.browser.newContext({ storageState: session, locale: 'fr-FR', viewport: { width: 1280, height: 860 } });
  const page = await context.newPage();
  const problems = [];
  try {
    for (const screen of ['home', `machine/${machine}/files`, 'production']) {
      await page.goto(`${bench.origin}/app#${screen}`);
      await page.locator('main h1, main h2').first().waitFor();
      await page.locator('body').click({ position: { x: 1, y: 1 } });
      for (let step = 0; step < 25; step++) {
        await page.keyboard.press('Tab');
        const focus = await page.evaluate(() => {
          const element = document.activeElement;
          if (!element || element === document.body) return null;
          const style = getComputedStyle(element);
          const visible = (style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0) || style.boxShadow !== 'none';
          return { visible, name: `${element.tagName.toLowerCase()}${element.className ? '.' + String(element.className).split(' ')[0] : ''}[${element.getAttribute('type') ?? ''}] « ${(element.getAttribute('aria-label') ?? element.textContent ?? '').trim().slice(0, 30)} »` };
        });
        if (focus && !focus.visible) problems.push(`${screen.replace(machine, '{id}')} : ${focus.name}`);
      }
    }
  } finally { await context.close(); }
  assert.deepEqual([...new Set(problems)], [], 'focus invisible');
});
