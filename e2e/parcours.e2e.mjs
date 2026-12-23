// MVP-12.2 · non-régression des parcours principaux dans un vrai navigateur (Chromium), en français :
// installation en 8 étapes, connexion, parc, envoi d'un fichier puis lancement confirmé séparément,
// planning sans lancement, opérateur limité, historique. Machine Klipper simulée ; aucun matériel.
// Lancement : `npm run test:e2e` (navigateur : `npx playwright-core install chromium`).
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { startBench } from './bench.mjs';

const admin = { username: 'atelier', password: 'mot-de-passe-atelier' };
const operator = { username: 'julie', password: 'mot-de-passe-julie' };
let bench, page;

before(async () => {
  bench = await startBench();
  page = await (await bench.browser.newContext({ locale: 'fr-FR', viewport: { width: 1280, height: 860 } })).newPage();
});
after(() => bench?.close());

const button = (name, scope = page) => scope.getByRole('button', { name, exact: true });
const dialog = () => page.locator('[role=dialog], dialog[open]');
async function signIn(target, { username, password }) {
  await target.goto(bench.origin + '/app');
  await target.getByLabel('Identifiant').fill(username);
  await target.getByLabel('Mot de passe', { exact: true }).fill(password);
  await target.getByRole('button', { name: 'Se connecter' }).click();
}

test('installation : 8 étapes, administrateur, première machine, bootstrap verrouillé', async () => {
  await page.goto(bench.origin + '/app');
  await page.getByLabel(/jeton/i).fill(bench.token);
  await button('Vérifier le jeton et les services').click();
  await page.getByText('2/8 · Administrateur').waitFor();
  await page.getByLabel('Identifiant').fill(admin.username);
  await page.getByLabel('Mot de passe', { exact: true }).fill(admin.password);
  await page.getByLabel('Confirmer le mot de passe').fill(admin.password);
  await button('Continuer').click();
  await page.getByText('3/8 · Connexion').waitFor();
  await page.locator('main button[type=submit]').click();
  for (const step of ['4/8 · Notifications', '5/8 · SMTP', '6/8 · Découverte', '7/8 · Machines']) {
    if (step !== '4/8 · Notifications') await button('Continuer').click();
    await page.getByText(step).waitFor();
  }
  await button('Klipper · Moonraker').click();
  await page.getByLabel('Nom de la machine').fill('Voron atelier');
  await page.getByLabel('Adresse Klipper · Moonraker').fill('http://192.168.1.40:7125');
  await button('Tester la connexion').click();
  await button('Ajouter').click();
  await page.getByText('Machines ajoutées pendant l’installation').waitFor();
  await button('Continuer').click();
  await page.getByText('8/8 · Vérification').waitFor();
  await page.getByText('Verrouillée, jeton d’activation désactivé').waitFor();
  await page.getByText('1 machine').waitFor();
  await button('Terminer et ouvrir l’atelier').click();
  await page.getByRole('heading', { name: 'Vue d’ensemble' }).waitFor();
  await page.getByRole('link', { name: 'Ouvrir Voron atelier' }).first().waitFor();
  // Bootstrap verrouillé : le jeton d'activation ne crée plus de compte.
  const again = await page.request.post(bench.origin + '/api/setup', { headers: { Origin: bench.origin }, data: { username: 'intrus', password: 'mot-de-passe-intrus', token: bench.token } });
  assert.equal(again.status(), 409);
  assert.deepEqual(bench.klipper.machine.starts, [], 'aucun lancement pendant l’installation');
});

test('connexion : mot de passe refusé, puis session ouverte', async () => {
  const other = await (await bench.browser.newContext({ locale: 'fr-FR' })).newPage();
  try {
    await signIn(other, { ...admin, password: 'mauvais-mot-de-passe' });
    await other.getByRole('alert').getByText('Vérifiez vos identifiants').waitFor();
    await signIn(other, admin);
    await other.getByRole('heading', { name: 'Vue d’ensemble' }).waitFor();
  } finally { await other.context().close(); }
});

test('fichiers : l’envoi ne lance rien, le lancement exige une confirmation explicite', async () => {
  await page.getByRole('link', { name: 'Ouvrir Voron atelier' }).first().click();
  await page.getByRole('link', { name: 'Fichiers', exact: true }).click();
  await page.getByRole('row', { name: /support\.gcode/ }).waitFor();
  await page.getByLabel('Envoyer un fichier sur la machine').setInputFiles({ name: 'piece.gcode', mimeType: 'text/plain', buffer: Buffer.from('G28\nG1 X5 Y5\n') });
  await page.getByText('Fichier enregistré : piece.gcode. Aucun lancement automatique.').waitFor();
  assert.deepEqual(bench.klipper.machine.uploads, ['piece.gcode']);
  assert.deepEqual(bench.klipper.machine.starts, [], 'envoi seul : aucun lancement');
  const row = page.getByRole('row', { name: /piece\.gcode/ });
  await button('Lancer', row).click();
  await dialog().getByText('Voron atelier · piece.gcode').waitFor();
  assert.equal(await button('Lancer', dialog()).isDisabled(), true, 'confirmation du plateau exigée');
  await button('Annuler', dialog()).click();
  assert.deepEqual(bench.klipper.machine.starts, [], 'annulation : aucun lancement');
  await button('Lancer', row).click();
  await dialog().getByRole('checkbox').check();
  await button('Lancer', dialog()).click();
  await dialog().getByText('Fabrication confirmée par la machine.').waitFor();
  await button('Fermer', dialog()).click();
  assert.deepEqual(bench.klipper.machine.starts, ['piece.gcode'], 'un seul lancement, après confirmation');
});

test('planning : affecter un travail à une machine ne lance rien', async () => {
  await page.goto(bench.origin + '/app#production');
  await button('Nouvelle fabrication').click();
  await dialog().getByLabel('Titre').fill('Série de supports');
  await dialog().getByLabel('Machine indicative').selectOption({ label: 'Voron atelier' });
  await dialog().getByLabel('Durée totale estimée (min)').fill('90');
  await button('Enregistrer', dialog()).click();
  await page.getByText('Série de supports').first().waitFor();
  assert.deepEqual(bench.klipper.machine.starts, ['piece.gcode'], 'aucun lancement supplémentaire');
});

test('accès : un opérateur ne voit et ne pilote que la machine attribuée', async () => {
  const added = await page.request.post(bench.origin + '/api/machines', { headers: { Origin: bench.origin }, data: { name: 'Prusa atelier', origin: 'http://192.168.1.41:7125' } });
  assert.equal(added.status(), 201);
  await page.goto(bench.origin + '/app#access');
  const form = page.locator('form').filter({ has: button('Créer le compte') });
  await form.getByLabel('Rôle').selectOption({ label: 'Opérateur' });
  await form.getByLabel('Identifiant').fill(operator.username);
  await form.getByLabel('Mot de passe', { exact: true }).fill(operator.password);
  await form.getByLabel('Confirmer le mot de passe').fill(operator.password);
  await form.getByLabel('Voron atelier').check();
  await button('Créer le compte', form).click();
  await page.getByText(operator.username).first().waitFor();

  const view = await (await bench.browser.newContext({ locale: 'fr-FR', viewport: { width: 1280, height: 860 } })).newPage();
  try {
    await signIn(view, operator);
    await view.getByRole('link', { name: 'Ouvrir Voron atelier' }).first().waitFor();
    assert.equal(await view.getByText('Prusa atelier').count(), 0, 'machine non attribuée invisible');
    // Menu du compte ouvert : seuls les liens personnels apparaissent, jamais l'administration.
    await view.locator('summary', { hasText: 'Compte' }).click();
    await view.getByRole('link', { name: 'Sécurité · 2FA' }).waitFor();
    for (const name of ['Journal d’audit', 'Comptes et accès', 'Diagnostics']) assert.equal(await view.getByRole('link', { name }).count(), 0, name);
    await view.locator('summary', { hasText: 'Compte' }).click();
    await view.getByRole('link', { name: 'Ouvrir Voron atelier' }).first().click();
    await view.getByRole('link', { name: 'Fichiers', exact: true }).waitFor();
    assert.equal(await view.getByRole('link', { name: 'Console' }).count(), 0, 'console réservée à l’administrateur');
    assert.equal(await view.getByRole('link', { name: 'Paramètres de la machine' }).count(), 0, 'réglages réservés à l’administrateur');
  } finally { await view.context().close(); }
});

test('historique : le lancement confirmé est consigné', async () => {
  await page.goto(bench.origin + '/app#history');
  await page.getByRole('heading', { name: 'Historique' }).first().waitFor();
  await page.getByRole('button', { name: 'Événements' }).or(page.getByRole('tab', { name: 'Événements' })).first().click();
  await page.getByRole('main').getByText(/piece\.gcode/).first().waitFor();
});

test('parc : filtre par état, aucun résultat puis tout le parc ; activité récente lue sur le serveur', async () => {
  await page.goto(bench.origin + '/app#machines');
  await page.getByRole('heading', { name: 'Machines', exact: true }).first().waitFor();
  const cards = page.locator('article.machine');
  const total = await cards.count();
  assert.ok(total > 0);
  await page.getByLabel('État').selectOption('offline');
  await page.getByText('Aucune machine pour cet état.').waitFor();
  assert.equal(await cards.count(), 0);
  await button('Afficher tout le parc').click();
  assert.equal(await cards.count(), total);
  // Vue d'ensemble : activité de l'historique serveur, conservée au rechargement.
  await page.goto(bench.origin + '/app#home');
  await page.reload();
  await page.locator('.activity-list .activity').first().waitFor();
});

test('catalogue des connecteurs : familles, résine et CNC indisponibles, ajout du type choisi', async () => {
  await page.goto(bench.origin + '/app#machines');
  await page.getByRole('link', { name: 'Catalogue des connecteurs' }).first().click();
  await page.getByRole('heading', { name: 'Catalogue des connecteurs' }).waitFor();
  await page.getByRole('heading', { name: 'Gravure et découpe laser' }).waitFor();
  assert.equal(await page.getByText('Aucun connecteur validé pour cette famille.', { exact: false }).count(), 2);
  await page.locator('article.connector-card', { hasText: 'Klipper · Moonraker' }).getByRole('link', { name: 'Ajouter une machine de ce type' }).click();
  await page.getByRole('heading', { name: 'Klipper · Moonraker' }).waitFor();
  await button('Changer de type').click();
  await page.getByRole('heading', { name: 'Saisie manuelle' }).waitFor();
});

test('thème du compte : retrouvé sur un autre appareil (MVP-01.7)', async () => {
  await page.goto(bench.origin + '/app#home');
  await page.locator('summary', { hasText: 'Compte' }).click();
  const saved = page.waitForResponse(response => response.url().endsWith('/api/account/preferences') && response.status() === 200);
  await button('Thème : sombre').click();
  await saved;
  await page.locator('summary', { hasText: 'Compte' }).click();
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'light');
  const other = await (await bench.browser.newContext({ locale: 'fr-FR', viewport: { width: 390, height: 844 } })).newPage();
  await signIn(other, admin);
  await other.getByRole('heading', { name: 'Vue d’ensemble' }).waitFor();
  await other.waitForFunction(() => document.documentElement.dataset.theme === 'light');
  await other.context().close();
});

test('déconnexion : retour à l’écran de connexion, API refusée', async () => {
  await page.locator('summary', { hasText: 'Compte' }).click();
  await button('Déconnexion').click();
  await page.getByRole('button', { name: 'Se connecter' }).waitFor();
  assert.equal((await page.request.get(bench.origin + '/api/machines')).status(), 401);
});
