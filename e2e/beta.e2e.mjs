// MVP-14 · parcours de référence de la V3 (MASTER_PROMPT.md §8) rejoué de bout en bout dans un vrai navigateur,
// sur un seul banc : installation interrompue puis reprise, test ntfy, découverte de deux Klipper identiques,
// opérateur limité, projet, tranchage local, planning, caméra, envoi puis lancement confirmé séparément,
// machine injoignable (isolation, alerte automatique, refus), historique, sauvegarde puis restauration.
// Machines, caméra, ntfy et slicer simulés : aucun matériel, aucun réseau extérieur, aucun secret réel.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { PassThrough } from 'node:stream';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { startBench } from './bench.mjs';

const admin = { username: 'atelier', password: 'mot-de-passe-atelier' };
const operator = { username: 'julie', password: 'mot-de-passe-julie' };
const left = { name: 'Voron gauche', host: '192.168.1.40:7125' };
const right = { name: 'Voron droite', host: '192.168.1.41:7125' };
const sent = [];
// Image JPEG 8 × 8 réelle : le navigateur doit pouvoir l'afficher comme une vraie caméra MJPEG.
const jpeg = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDABALDA4MChAODQ4SERATGCgaGBYWGDEjJR0oOjM9PDkzODdASFxOQERXRTc4UG1RV19iZ2hnPk1xeXBkeFxlZ2P/2wBDARESEhgVGC8aGi9jQjhCY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2P/wAARCAAIAAgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDIooor1DgP/9k=', 'base64');
const slices = [];
let bench, page, work;

/** Profils OrcaSlicer minimaux : une imprimante, un réglage, une matière (mêmes formes que le vrai dossier). */
async function profiles(root) {
  const write = async (path, value) => { await mkdir(dirname(join(root, path)), { recursive: true }); await writeFile(join(root, path), JSON.stringify(value)); };
  await write('Atelier.json', { name: 'Atelier', machine_list: [{ name: 'Voron 0.4 nozzle', sub_path: 'machine/voron.json' }],
    process_list: [{ name: '0.20mm Standard @Atelier', sub_path: 'process/std.json' }], filament_list: [{ name: 'Atelier PLA', sub_path: 'filament/pla.json' }] });
  await write('Atelier/machine/voron.json', { type: 'machine', name: 'Voron 0.4 nozzle', instantiation: 'true', printer_model: 'Voron', printer_variant: '0.4', printable_area: ['0x0', '250x0', '250x250', '0x250'], printable_height: '250' });
  await write('Atelier/process/std.json', { type: 'process', name: '0.20mm Standard @Atelier', instantiation: 'true', layer_height: '0.2', compatible_printers: ['Voron 0.4 nozzle'] });
  await write('Atelier/filament/pla.json', { type: 'filament', name: 'Atelier PLA', instantiation: 'true', filament_type: ['PLA'], compatible_printers: ['Voron 0.4 nozzle'] });
}

/** STL binaire d'un seul triangle : le plus petit modèle source accepté par la bibliothèque. */
function triangle() {
  const stl = Buffer.alloc(134);
  stl.writeUInt32LE(1, 80);
  [[0, 0, 0], [20, 0, 0], [0, 20, 0]].forEach((point, vertex) => point.forEach((value, axis) => stl.writeFloatLE(value, 96 + vertex * 12 + axis * 4)));
  return stl;
}

before(async () => {
  work = await mkdtemp(join(tmpdir(), 'fabcore-beta-'));
  await profiles(join(work, 'profiles'));
  const output = join(work, 'plate_1.gcode');
  await writeFile(output, 'G28\nG1 X10 Y10 Z0.2 E1\n');
  bench = await startBench({
    alertIntervalMs: 300,
    networks: () => [{ cidr: '192.168.1.0/24' }],
    scan: async () => [left, right].map(({ host }) => ({ kind: 'klipper', host: host.split(':')[0], origin: 'http://' + host })),
    notify: async (channel, _settings, _internal, options = {}) => { sent.push({ channel, title: options.title ?? '' }); return true; },
    ntfyProbe: async () => ({ ok: true }),
    openCamera: async () => {
      const input = new PassThrough();
      input.statusCode = 200;
      input.headers = { 'content-type': 'multipart/x-mixed-replace; boundary=frame' };
      const frame = () => input.write(Buffer.concat([Buffer.from(`--frame\r\nContent-Type: image/jpeg\r\nContent-Length: ${jpeg.length}\r\n\r\n`), jpeg, Buffer.from('\r\n')]));
      frame();
      const timer = setInterval(frame, 200);
      input.once('close', () => clearInterval(timer));
      return input;
    },
    // Faux OrcaSlicer : mêmes contrats que createSlicerRunner, résultat G-code fixe.
    slicer: { command: '/opt/orcaslicer/AppRun', profiles: join(work, 'profiles'), memoryLimitMb: 1024, timeoutMs: 600_000,
      runner: () => ({ busy: () => false, async slice(job) { slices.push(job); return { output, statistics: { seconds: 1800, grams: 7.5, layers: 60 }, durationMs: 5, cleanup: () => {} }; } }) },
  });
  page = await (await bench.browser.newContext({ locale: 'fr-FR', viewport: { width: 1280, height: 900 } })).newPage();
});
after(async () => { await bench?.close(); await rm(work, { recursive: true, force: true }); });

const button = (name, scope = page) => scope.getByRole('button', { name, exact: true });
const dialog = () => page.locator('[role=dialog], dialog[open]');
async function signIn(target, { username, password }) {
  await target.goto(bench.origin + '/app');
  await target.getByLabel('Identifiant').fill(username);
  await target.getByLabel('Mot de passe', { exact: true }).fill(password);
  await target.getByRole('button', { name: 'Se connecter' }).click();
}
const libraryItem = text => page.getByRole('main').getByRole('listitem').filter({ hasText: text });
const api = (method, path, data) => page.request.fetch(bench.origin + path, { method, headers: { Origin: bench.origin }, ...(data === undefined ? {} : { data }) });
/** Attend une alerte automatique côté serveur (boucle d'alertes accélérée à 300 ms, trois relevés hors ligne). */
async function alerted(kind, name) {
  for (let attempt = 0; attempt < 100; attempt++) {
    const { alerts } = await (await api('GET', '/api/alerts')).json();
    if (alerts.some(alert => alert.kind === kind && alert.name === name)) return;
    await page.waitForTimeout(200);
  }
  assert.fail(`alerte ${kind} absente pour ${name}`);
}
const machineId = async name => (await (await api('GET', '/api/machines')).json()).machines.find(machine => machine.name === name)?.id;

test('installation interrompue puis reprise, test ntfy, deux machines identiques découvertes et nommées', async () => {
  await page.goto(bench.origin + '/app');
  await page.getByLabel(/jeton/i).fill(bench.token);
  await button('Vérifier le jeton et les services').click();
  await page.getByLabel('Identifiant').fill(admin.username);
  await page.getByLabel('Mot de passe', { exact: true }).fill(admin.password);
  await page.getByLabel('Confirmer le mot de passe').fill(admin.password);
  await button('Continuer').click();
  await page.getByText('3/8 · Connexion').waitFor();
  // Interruption (onglet rechargé) : le jeton est redemandé, l'identifiant est gardé, jamais le mot de passe.
  await page.reload();
  await page.getByText('Saisissez à nouveau le jeton pour reprendre. Les mots de passe ne sont pas conservés.').waitFor();
  await page.getByLabel(/jeton/i).fill(bench.token);
  await button('Vérifier le jeton et les services').click();
  await page.getByText('2/8 · Administrateur').waitFor();
  assert.equal(await page.getByLabel('Identifiant').inputValue(), admin.username);
  assert.equal(await page.getByLabel('Mot de passe', { exact: true }).inputValue(), '');
  await page.getByLabel('Mot de passe', { exact: true }).fill(admin.password);
  await page.getByLabel('Confirmer le mot de passe').fill(admin.password);
  await button('Continuer').click();
  await page.locator('main button[type=submit]').click();

  await page.getByText('4/8 · Notifications').waitFor();
  await page.getByLabel('Serveur ntfy').selectOption({ label: 'Serveur externe' });
  await page.getByLabel('Adresse du serveur (HTTPS)').fill('https://ntfy.atelier.test');
  await page.getByLabel('Sujet').fill('fabcore-beta');
  await button('Enregistrer').click();
  await button('Envoyer un test ntfy').click();
  for (let attempt = 0; attempt < 50 && !sent.some(item => item.channel === 'ntfy'); attempt++) await page.waitForTimeout(100);
  assert.equal(sent.filter(item => item.channel === 'ntfy').length, 1, 'un seul message de test ntfy');

  await button('Continuer').click();
  await page.getByText('5/8 · SMTP').waitFor();
  await button('Continuer').click();
  await page.getByText('6/8 · Découverte').waitFor();
  for (const machine of [left, right]) {
    if (machine === right) await button('Rechercher d’autres machines').click();
    await button('Lancer le scan').click();
    await page.getByRole('listitem').filter({ hasText: machine.host }).getByRole('button', { name: 'Configurer' }).click();
    await page.getByLabel('Nom de la machine').fill(machine.name);
    await button('Tester la connexion').click();
    await button('Ajouter').click();
    await page.getByRole('listitem').filter({ hasText: machine.name }).first().waitFor();
  }
  await button('Continuer').click();
  await page.getByText('8/8 · Vérification').waitFor();
  await page.getByText('Verrouillée, jeton d’activation désactivé').waitFor();
  await page.getByText('2 machines').waitFor();
  await button('Terminer et ouvrir l’atelier').click();
  for (const machine of [left, right]) await page.getByRole('link', { name: 'Ouvrir ' + machine.name }).first().waitFor();
  assert.equal((await api('POST', '/api/setup', { username: 'intrus', password: 'mot-de-passe-intrus', token: bench.token })).status(), 409);
  assert.deepEqual(bench.klipper.machine.starts, [], 'aucun lancement pendant l’installation');
});

test('opérateur limité à une machine : l’autre est invisible et refusée par l’API', async () => {
  const id = await machineId(left.name);
  const created = await api('POST', '/api/observers', { username: operator.username, password: operator.password, role: 'operator', machines: [id] });
  assert.equal(created.status(), 201);
  const view = await (await bench.browser.newContext({ locale: 'fr-FR', viewport: { width: 1280, height: 900 } })).newPage();
  try {
    await signIn(view, operator);
    await view.getByRole('link', { name: 'Ouvrir ' + left.name }).first().waitFor();
    assert.equal(await view.getByText(right.name).count(), 0);
    const refused = await view.request.post(bench.origin + `/api/machines/${await machineId(right.name)}/command`, { headers: { Origin: bench.origin }, data: { action: 'pause' } });
    assert.ok([403, 404].includes(refused.status()), 'commande refusée sur une machine non attribuée : ' + refused.status());
  } finally { await view.context().close(); }
});

test('projet, tranchage local, planning : préparer ne lance rien', async () => {
  await page.goto(bench.origin + '/app#projects');
  await button('Nouvelle idée / projet').click();
  await dialog().getByLabel('Titre').fill('Supports d’étagère');
  await button('Enregistrer', dialog()).click();
  await page.getByText('Supports d’étagère').first().waitFor();

  await page.goto(bench.origin + '/app#library');
  await page.getByLabel(/^Fichier/).setInputFiles({ name: 'support.stl', mimeType: 'model/stl', buffer: triangle() });
  await button('Déposer').click();
  await page.getByText('« support.stl » est dans la bibliothèque.').waitFor();
  await libraryItem('support.stl').getByRole('button', { name: 'Préparer pour une machine' }).click();
  await dialog().getByLabel('Imprimante et buse').selectOption('Voron 0.4 nozzle');
  await button('Trancher', dialog()).click();
  await dialog().getByText(/est dans la bibliothèque/).waitFor();
  await button('Fermer', dialog()).click();
  assert.equal(slices.length, 1, 'un seul tranchage');
  await libraryItem('.gcode').first().waitFor();

  await page.goto(bench.origin + '/app#production');
  await button('Nouvelle fabrication').click();
  await dialog().getByLabel('Titre').fill('Série de supports');
  await dialog().getByLabel('Machine indicative').selectOption({ label: left.name });
  await dialog().getByLabel('Durée totale estimée (min)').fill('30');
  await button('Enregistrer', dialog()).click();
  await page.getByText('Série de supports').first().waitFor();
  assert.deepEqual(bench.klipper.machine.uploads, [], 'aucun envoi');
  assert.deepEqual(bench.klipper.machine.starts, [], 'aucun lancement');
});

test('caméra : la machine qui déclare un flux apparaît dans le mur', async () => {
  bench.klipper.machine.webcams = [{ name: 'plateau', enabled: true, service: 'mjpegstreamer', stream_url: '/webcam/?action=stream', snapshot_url: '/webcam/?action=snapshot' }];
  await page.goto(bench.origin + '/app#cameras');
  await page.getByRole('heading', { name: 'Caméras' }).first().waitFor();
  const tile = page.getByRole('main').getByRole('article').filter({ hasText: left.name });
  await tile.getByRole('img').first().waitFor();
  assert.equal(await tile.getByText('Caméra indisponible').count(), 0);
  await button('Voir la caméra', tile).click();
  await page.waitForFunction(() => [...document.querySelectorAll('main img')].some(image => image.complete && image.naturalWidth === 8));
});

test('envoi depuis la bibliothèque vers une machine, puis lancement confirmé séparément', async () => {
  await page.goto(bench.origin + '/app#library');
  const row = libraryItem('.gcode').first();
  await button('Envoyer vers une machine', row).click();
  await dialog().getByLabel('Machine de destination').selectOption({ label: left.name });
  await button('Envoyer', dialog()).click();
  await dialog().getByRole('listitem').filter({ hasText: left.name }).getByText('Envoyé').waitFor();
  assert.equal(bench.klipper.machine.uploads.length, 1);
  assert.deepEqual(bench.klipper.machine.starts, [], 'envoi seul : aucun lancement');
  const [name] = bench.klipper.machine.uploads;
  // Lancement proposé ensuite, jamais implicite : bouton bloqué tant que le plateau n'est pas confirmé.
  assert.equal(await button('Lancer la fabrication', dialog()).isDisabled(), true);
  await dialog().getByRole('checkbox').check();
  await button('Lancer la fabrication', dialog()).click();
  await dialog().getByText('Fabrication lancée').waitFor();
  await button('Fermer', dialog()).click();
  assert.deepEqual(bench.klipper.machine.starts, [name]);
});

test('incident : une machine injoignable reste isolée, alerte automatique envoyée, commande refusée sans renvoi', async () => {
  const before = sent.length;
  bench.klipper.machine.offline.add(right.host);
  await alerted('machine-offline', right.name);
  await page.goto(bench.origin + '/app#alerts');
  await page.getByText(right.name + ' : hors ligne').first().waitFor();
  const automatic = sent.slice(before);
  assert.ok(automatic.some(item => item.channel === 'ntfy'), 'alerte automatique distincte du test : ' + JSON.stringify(automatic));
  await page.goto(bench.origin + '/app#machines');
  await page.locator('article.machine', { hasText: left.name }).waitFor();
  assert.equal(await page.locator('article.machine', { hasText: right.name }).getByText(/hors ligne/i).count() > 0, true, 'machine injoignable marquée hors ligne');
  assert.equal(await page.locator('article.machine', { hasText: left.name }).getByText(/hors ligne/i).count(), 0, 'l’autre machine n’est pas touchée');
  const refused = await api('POST', `/api/machines/${await machineId(right.name)}/command`, { action: 'pause' });
  // Rien n'a pu partir : refus clair (état), pas d'erreur interne, aucune écriture tentée ni rejouée.
  assert.deepEqual([refused.status(), await refused.json()], [409, { error: 'command-state' }]);
  assert.deepEqual(bench.klipper.machine.commands, []);
  bench.klipper.machine.offline.clear();
  await alerted('machine-online', right.name);
  await page.goto(bench.origin + '/app#alerts');
  await page.getByText(right.name + ' : de nouveau en ligne').first().waitFor();
});

test('historique : le lancement confirmé depuis la bibliothèque est consigné', async () => {
  await page.goto(bench.origin + '/app#history');
  await page.getByRole('heading', { name: 'Historique' }).first().waitFor();
  await page.getByRole('button', { name: 'Événements' }).or(page.getByRole('tab', { name: 'Événements' })).first().click();
  await page.getByRole('main').getByText(new RegExp(bench.klipper.machine.uploads[0].replace('.', '\\.'))).first().waitFor();
});

test('sauvegarde puis restauration : comptes, machines, projet et bibliothèque retrouvés après redémarrage', async () => {
  await bench.stop();
  const backups = join(work, 'backups');
  const env = { PATH: process.env.PATH, HOME: work, FABCORE_SERVICE: 'none', FABCORE_DATA: bench.directory, FABCORE_BACKUPS: backups };
  const fabcore = (...args) => spawnSync('bash', [new URL('../scripts/fabcore.sh', import.meta.url).pathname, ...args], { env, encoding: 'utf8' });
  const backup = fabcore('backup');
  assert.equal(backup.status, 0, backup.stderr);
  const [archive] = (await readdir(backups)).filter(name => name.endsWith('.tar.gz'));
  assert.equal(fabcore('restore', join(backups, archive), '--check').status, 0);
  // Incident simulé : données de l'atelier perdues.
  for (const entry of await readdir(bench.directory)) await rm(join(bench.directory, entry), { recursive: true, force: true });
  const restored = fabcore('restore', join(backups, archive), '--yes');
  assert.equal(restored.status, 0, restored.stderr);
  await bench.restart();
  await signIn(page, admin);
  for (const machine of [left, right]) await page.getByRole('link', { name: 'Ouvrir ' + machine.name }).first().waitFor();
  await page.goto(bench.origin + '/app#projects');
  await page.getByText('Supports d’étagère').first().waitFor();
  await page.goto(bench.origin + '/app#library');
  await libraryItem('support.stl').filter({ hasText: 'Modèle 3D' }).waitFor();
  await page.goto(bench.origin + '/app#history');
  await page.getByRole('button', { name: 'Événements' }).or(page.getByRole('tab', { name: 'Événements' })).first().click();
  await page.getByRole('main').getByText(new RegExp(bench.klipper.machine.uploads[0].replace('.', '\\.'))).first().waitFor();
  // Le premier compte verrouille toujours l'installation après restauration.
  assert.equal((await api('POST', '/api/setup', { username: 'intrus', password: 'mot-de-passe-intrus', token: bench.token })).status(), 409);
});
