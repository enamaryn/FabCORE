// MVP-12.3 · affichage mobile, tablette et bureau, en français et en anglais, dans Chromium.
// Chaque écran principal : titre présent, aucun défilement horizontal de la page, aucun élément coupé
// hors d'une zone défilante ; navigation mobile sur téléphone ; aucune chaîne française en anglais.
// Lancement : `npm run test:e2e` (navigateur : `npx playwright-core install chromium`).
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { startBench } from './bench.mjs';

const viewports = {
  mobile: { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true },
  tablette: { viewport: { width: 768, height: 1024 }, hasTouch: true },
  bureau: { viewport: { width: 1280, height: 860 } },
};
let bench, session, machine;

before(async () => {
  bench = await startBench();
  const setup = await bench.browser.newContext();
  const headers = { Origin: bench.origin };
  await setup.request.post(bench.origin + '/api/setup', { headers, data: { username: 'atelier', password: 'mot-de-passe-atelier', token: bench.token } });
  // Nom long : vérifie le retour à la ligne des cartes et des titres.
  machine = (await (await setup.request.post(bench.origin + '/api/machines', { headers, data: { name: 'Voron 2.4 de l’atelier principal, poste numéro 3', origin: 'http://192.168.1.40:7125' } })).json()).id;
  await setup.request.post(bench.origin + '/api/production/work', { headers, data: { title: 'Série de supports', machineId: machine } });
  session = await setup.storageState();
  await setup.close();
});
after(() => bench?.close());

const screens = () => ['home', 'more', 'machines', 'machines/add', 'connectors', 'library', 'cameras', 'alerts', 'projects', 'production', 'history',
  'security', 'diagnostics', 'audit', 'notifications', 'access', `machine/${machine}`, `machine/${machine}/files`,
  `machine/${machine}/logs`, `machine/${machine}/console`, `machine/${machine}/settings`];

// Éléments visibles qui dépassent la largeur de la fenêtre sans zone défilante pour les montrer.
const clippedElements = () => {
  const width = document.documentElement.clientWidth;
  const scrollable = element => {
    for (let parent = element.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
      const overflow = getComputedStyle(parent).overflowX;
      if (overflow === 'auto' || overflow === 'scroll') return true;
      if (overflow === 'hidden' || overflow === 'clip') return false;
    }
    return false;
  };
  const clipped = [...document.querySelectorAll('main *, header *, nav *')].filter(element => {
    const box = element.getBoundingClientRect();
    return box.width > 0 && box.height > 0 && (box.right > width + 1 || box.left < -1) && getComputedStyle(element).visibility !== 'hidden' && !scrollable(element);
  });
  return clipped.filter(element => !clipped.includes(element.parentElement)).slice(0, 3)
    .map(element => `${element.tagName.toLowerCase()}.${String(element.className).split(' ')[0]} « ${(element.textContent ?? '').trim().slice(0, 30)} »`);
};

for (const [language, locale] of [['français', 'fr-FR'], ['anglais', 'en-US']]) {
  for (const [name, options] of Object.entries(viewports)) {
    test(`affichage ${name} en ${language} : écrans principaux sans débordement`, { timeout: 120_000 }, async () => {
      const context = await bench.browser.newContext({ storageState: session, locale, ...options });
      const page = await context.newPage();
      const problems = [];
      try {
        for (const screen of screens()) {
          await page.goto(`${bench.origin}/app#${screen}`);
          const heading = page.locator('main h1, main h2').first();
          await heading.waitFor({ timeout: 10_000 }).catch(() => problems.push(`${screen} : aucun titre`));
          await page.waitForTimeout(250);
          const { scroll, width } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, width: document.documentElement.clientWidth }));
          if (scroll > width + 1) problems.push(`${screen} : défilement horizontal (${scroll} px pour ${width} px)`);
          for (const element of await page.evaluate(clippedElements)) problems.push(`${screen} : ${element} coupé`);
          // Barre du bas sur une seule ligne ; écran du menu Compte : aucun lien de navigation allumé, seul le sien.
          const rows = await page.$$eval('nav.mobile a', links => new Set(links.filter(link => link.offsetParent).map(link => Math.round(link.getBoundingClientRect().top))).size);
          if (rows > 1) problems.push(`${screen} : barre du bas sur ${rows} lignes`);
          const lit = await page.$$eval('aside nav a[aria-current], nav.mobile a[aria-current], .account-menu a[aria-current]', links => links.map(link => link.getAttribute('href')));
          const account = ['security', 'diagnostics', 'audit', 'notifications', 'access'].includes(screen);
          if (account ? lit.join() !== '#' + screen : lit.some(href => href?.startsWith('#') && ['#security', '#diagnostics', '#audit', '#notifications', '#access'].includes(href))) problems.push(`${screen} : liens allumés ${lit.join(' ')}`);
          if (locale === 'en-US') {
            // Données saisies exclues (nom de machine, travail) ; « Français » est le nom de la langue proposée.
            const french = await page.evaluate(() => (document.querySelector('main')?.innerText ?? '').split('\n')
              .filter(line => /[éèêàçù]|\b(le|la|les|des|une|pour|avec|aucun|aucune)\b/i.test(line) && !/Voron|Série|Français/.test(line)));
            for (const line of french.slice(0, 2)) problems.push(`${screen} : texte français « ${line.slice(0, 50)} »`);
          }
        }
        // Téléphone : navigation du bas visible, barre latérale masquée ; ailleurs l'inverse.
        await page.goto(`${bench.origin}/app#home`);
        await page.locator('main h1, main h2').first().waitFor();
        const mobileNav = await page.locator('nav.mobile').isVisible();
        const sidebar = await page.locator('aside.sidebar').isVisible();
        if (name === 'mobile' ? !mobileNav || sidebar : mobileNav || !sidebar) problems.push(`navigation : mobile ${mobileNav}, latérale ${sidebar}`);
      } finally { await context.close(); }
      assert.deepEqual(problems, []);
    });
  }
}

test('langue : bascule français → anglais depuis le menu du compte, conservée au rechargement', async () => {
  const context = await bench.browser.newContext({ storageState: session, locale: 'fr-FR', ...viewports.mobile });
  const page = await context.newPage();
  try {
    await page.goto(`${bench.origin}/app#history`);
    await page.getByRole('heading', { name: 'Historique' }).first().waitFor();
    await page.locator('summary', { hasText: 'Compte et paramètres' }).click();
    await page.getByRole('button', { name: 'Langue : Français' }).click();
    await page.getByRole('heading', { name: 'History' }).first().waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.lang), 'en');
    await page.reload();
    await page.getByRole('heading', { name: 'History' }).first().waitFor();
    // Menu du compte traduit, entrée « Comptes et accès » renommée.
    await page.locator('summary', { hasText: 'Account and settings' }).click();
    await page.getByRole('link', { name: 'Accounts and access' }).waitFor();
  } finally { await context.close(); }
});
