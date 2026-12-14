// Commande `fabcore` : sauvegarde, vérification et restauration, en JSON puis sur PostgreSQL réel
// (FABCORE_TEST_DATABASE_URL). Aucun service systemd touché (FABCORE_SERVICE=none).
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { createAccountService } from '../src/application/accounts.ts';

const script = new URL('./fabcore.sh', import.meta.url).pathname;
function sandbox(t) {
  const root = mkdtempSync(join(tmpdir(), 'fabcore-cli-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const data = join(root, 'data');
  mkdirSync(join(data, 'files'), { recursive: true });
  writeFileSync(join(data, 'state.json'), JSON.stringify({ version: 1, admin: { username: 'atelier', salt: 'aa', hash: 'bb' }, machines: [] }));
  writeFileSync(join(data, 'files', 'piece.gcode'), 'G28\n');
  const env = { PATH: process.env.PATH, HOME: root, FABCORE_SERVICE: 'none', FABCORE_DATA: data, FABCORE_BACKUPS: join(root, 'backups'), FABCORE_BACKUP_KEEP: '3' };
  const run = (args, extra = {}, input) => spawnSync('bash', [script, ...args], { env: { ...env, ...extra }, encoding: 'utf8', ...(input === undefined ? { stdio: ['ignore', 'pipe', 'pipe'] } : { input }) });
  const archives = () => readdirSync(env.FABCORE_BACKUPS).filter(name => name.endsWith('.tar.gz')).sort();
  return { root, data, env, run, archives };
}

test('fabcore backup/restore (JSON) : empreinte, vérification sans effet, confirmation, copie préalable, rétention', t => {
  const { data, env, run, archives } = sandbox(t);
  const first = run(['backup']);
  assert.equal(first.status, 0, first.stderr);
  const [archive] = archives().map(name => join(env.FABCORE_BACKUPS, name));
  assert.match(readFileSync(archive + '.sha256', 'utf8'), /^[0-9a-f]{64} {2}fabcore-backup-/);
  writeFileSync(join(data, 'files', 'piece.gcode'), 'modifié');
  const check = run(['restore', archive, '--check']);
  assert.equal(check.status, 0, check.stderr);
  assert.match(check.stdout, /Archive valide \(json/);
  assert.equal(readFileSync(join(data, 'files', 'piece.gcode'), 'utf8'), 'modifié', '--check ne modifie rien');
  const unconfirmed = run(['restore', archive]);
  assert.equal(unconfirmed.status, 1);
  assert.match(unconfirmed.stderr, /--yes/);
  const restored = run(['restore', archive, '--yes']);
  assert.equal(restored.status, 0, restored.stderr);
  assert.equal(readFileSync(join(data, 'files', 'piece.gcode'), 'utf8'), 'G28\n');
  assert.ok(archives().some(name => name.includes('avant-restauration')), 'état précédent sauvegardé');
  appendFileSync(archive, 'x');
  const altered = run(['restore', archive, '--check']);
  assert.equal(altered.status, 1);
  assert.match(altered.stderr, /archive altérée/);
  for (let index = 0; index < 4; index++) assert.equal(run(['backup']).status, 0);
  assert.equal(archives().length, 3, 'FABCORE_BACKUP_KEEP respecté');
  assert.equal(run(['inconnue']).status, 2);
  assert.match(run(['help']).stdout, /restore <archive> \[--check\]/);
});

test('fabcore setup-token rotate (MVP-03.2) : refus une fois installé, sinon empreinte seule sur disque', t => {
  const { data, run } = sandbox(t);
  const refused = run(['setup-token', 'rotate']);
  assert.equal(refused.status, 2);
  assert.match(refused.stderr, /installation déjà terminée/);
  writeFileSync(join(data, 'state.json'), JSON.stringify({ version: 1, admin: null, machines: [] }));
  const issued = run(['setup-token', 'rotate']);
  assert.equal(issued.status, 0, issued.stderr);
  const token = issued.stdout.match(/: ([\w-]{32})\n/)?.[1];
  assert.ok(token, issued.stdout);
  const saved = JSON.parse(readFileSync(join(data, 'setup-token.json'), 'utf8'));
  assert.equal(saved.hash, createHash('sha256').update(token).digest('hex'));
  assert.equal(statSync(join(data, 'setup-token.json')).mode & 0o777, 0o600);
  assert.equal(run(['setup-token']).status, 1);
});

test('fabcore account (MVP-03.2) : mot de passe et 2FA réinitialisés localement, après sauvegarde, sans toucher au reste', async t => {
  const { data, run, archives } = sandbox(t);
  writeFileSync(join(data, 'state.json'), JSON.stringify({ version: 1, admin: { username: 'atelier', salt: 'aa', hash: 'bb' }, observers: [{ username: 'lecteur', salt: 'cc', hash: 'dd' }],
    machines: [], authMode: 'hybrid', oidcLinked: ['atelier'], totpEnrollments: [{ username: 'atelier', sealed: 'x', counter: 0 }, { username: 'lecteur', sealed: 'y', counter: 0 }] }));
  const read = () => JSON.parse(readFileSync(join(data, 'state.json'), 'utf8'));
  assert.match(run(['account', 'reset-password', 'atelier']).stderr, /--yes/, 'confirmation exigée hors terminal');
  const short = run(['account', 'reset-password', 'atelier', '--yes'], {}, 'court\n');
  assert.equal(short.status, 1);
  assert.equal(read().admin.hash, 'bb', 'mot de passe trop court : rien modifié');
  assert.equal(run(['account', 'reset-password', 'inconnu', '--yes'], {}, 'nouveau-mot-de-passe\n').status, 2);
  const changed = run(['account', 'reset-password', 'atelier', '--yes'], {}, 'nouveau-mot-de-passe\n');
  assert.equal(changed.status, 0, changed.stderr);
  assert.ok(archives().some(name => name.includes('avant-recuperation')), 'sauvegarde préalable');
  const service = createAccountService({ store: { get state() { return read(); }, save() {} }, persist: async () => {}, activation: null });
  assert.deepEqual(await service.authenticate({ username: 'atelier', password: 'nouveau-mot-de-passe' }), { username: 'atelier', role: 'admin' });
  assert.equal(read().totpEnrollments.length, 2, '2FA inchangé par le nouveau mot de passe');
  const removed = run(['account', 'reset-2fa', 'atelier', '--yes']);
  assert.equal(removed.status, 0, removed.stderr);
  assert.match(removed.stdout, /Pocket ID/, 'compte lié : connexion par Pocket ID indiquée');
  assert.deepEqual(read().totpEnrollments.map(entry => entry.username), ['lecteur']);
  assert.deepEqual(read().observers, [{ username: 'lecteur', salt: 'cc', hash: 'dd' }]);
  assert.equal(run(['account', 'reset-2fa', 'atelier', '--yes']).status, 2, 'aucun 2FA actif');
});

test('fabcore doctor (MVP-03.2) : contrôles en lecture seule, échec signalé sans secret', t => {
  const { data, run } = sandbox(t);
  const report = run(['doctor'], { FABCORE_PORT: '1', FABCORE_RECOVERY_CODE: 'secret-de-secours-qui-ne-doit-pas-sortir' });
  assert.equal(report.status, 1);
  assert.match(report.stdout, /✓ Node\.js/);
  assert.match(report.stdout, /✗ HTTP 127\.0\.0\.1:1/);
  assert.match(report.stdout, /✗ FABCORE_RECOVERY_CODE défini/);
  assert.match(report.stdout, /Stockage state\.json lisible/);
  assert.ok(!report.stdout.includes('secret-de-secours'), 'aucun secret affiché');
  assert.ok(readFileSync(join(data, 'state.json'), 'utf8').includes('atelier'), 'rien modifié');
});

const base = process.env.FABCORE_TEST_DATABASE_URL;
// Outils de la version majeure du serveur de test (16) requis, comme en production.
const skip = base ? false : 'FABCORE_TEST_DATABASE_URL absent : tests PostgreSQL ignorés';

test('fabcore import/backup/restore (PostgreSQL) : base restaurée en une transaction, refus si FabCore tourne ou schéma différent', { skip }, async t => {
  const { run, archives, env } = sandbox(t);
  const schema = 'fabcore_cli_' + randomBytes(5).toString('hex');
  const admin = new pg.Client({ connectionString: base });
  await admin.connect();
  await admin.query(`create schema ${schema}`);
  t.after(async () => { await admin.query(`drop schema ${schema} cascade`); await admin.end(); });
  const url = new URL(base); url.searchParams.set('options', `-c search_path=${schema}`);
  const database = { FABCORE_DATABASE_URL: url.href };
  const check = run(['database', 'check'], database);
  assert.equal(check.status, 0, check.stdout + check.stderr);
  assert.match(check.stdout, /✓ Version : PostgreSQL 1[6-9]/);
  assert.match(check.stdout, /✓ Création de tables/);
  // Même configuration lue depuis un fichier FABCORE_CONFIG 0600, comme le serveur.
  const configFile = join(env.FABCORE_BACKUPS, '..', 'database.env');
  writeFileSync(configFile, `FABCORE_DATABASE_URL=${url.href}\n`, { mode: 0o600 });
  assert.match(run(['status'], { FABCORE_CONFIG: configFile }).stdout, /Stockage : PostgreSQL/);
  assert.equal(run(['import', '--apply'], { FABCORE_CONFIG: configFile }).status, 0);
  const backup = run(['backup'], database);
  assert.equal(backup.status, 0, backup.stderr);
  assert.doesNotMatch(backup.stdout + backup.stderr, /postgres:\/\//, 'URL jamais affichée');
  const archive = join(env.FABCORE_BACKUPS, archives()[0]);
  assert.match(run(['restore', archive, '--check']).stderr, /configurer FABCORE_DATABASE_URL/);
  await admin.query(`insert into ${schema}.settings values ('ajout', '1'::jsonb)`);
  // Une instance tient le verrou : restauration refusée avant toute modification.
  const holder = new pg.Client({ connectionString: url.href });
  await holder.connect();
  await holder.query("select pg_advisory_lock(hashtext('fabcore:' || current_database() || '.' || current_schema()))");
  const busy = run(['restore', archive, '--yes'], database);
  assert.equal(busy.status, 1);
  assert.match(busy.stderr, /rien n’a été modifié/);
  await holder.end();
  const restored = run(['restore', archive, '--yes'], database);
  assert.equal(restored.status, 0, restored.stderr);
  assert.equal((await admin.query(`select count(*)::int as n from ${schema}.settings`)).rows[0].n, 0);
  assert.equal((await admin.query(`select count(*)::int as n from ${schema}.users`)).rows[0].n, 1);
  const other = new URL(base);
  const wrong = run(['restore', archive, '--yes'], { FABCORE_DATABASE_URL: other.href });
  assert.equal(wrong.status, 1);
  assert.match(wrong.stderr, /schéma/);
});

test('fabcore setup-token et account (PostgreSQL) : installation lue sans verrou, récupération refusée si FabCore tient la base', { skip }, async t => {
  const { run, data } = sandbox(t);
  const schema = 'fabcore_cli_' + randomBytes(5).toString('hex');
  const admin = new pg.Client({ connectionString: base });
  await admin.connect();
  await admin.query(`create schema ${schema}`);
  t.after(async () => { await admin.query(`drop schema ${schema} cascade`); await admin.end(); });
  const url = new URL(base); url.searchParams.set('options', `-c search_path=${schema}`);
  const database = { FABCORE_DATABASE_URL: url.href };
  assert.equal(run(['setup-token', 'rotate'], database).status, 0, 'base vide : jeton émis');
  assert.equal(run(['import', '--apply'], database).status, 0);
  rmSync(join(data, 'state.json'));
  const holder = new pg.Client({ connectionString: url.href });
  await holder.connect();
  await holder.query("select pg_advisory_lock(hashtext('fabcore:' || current_database() || '.' || current_schema()))");
  assert.match(run(['setup-token', 'rotate'], database).stderr, /installation déjà terminée/, 'lecture possible service en marche');
  const busy = run(['account', 'reset-password', 'atelier', '--yes'], database, 'nouveau-mot-de-passe\n');
  assert.equal(busy.status, 3);
  assert.match(busy.stderr, /arrêter d’abord/);
  await holder.end();
  const changed = run(['account', 'reset-password', 'atelier', '--yes'], database, 'nouveau-mot-de-passe\n');
  assert.equal(changed.status, 0, changed.stderr);
  assert.notEqual((await admin.query(`select password_hash from ${schema}.users where role = 'admin'`)).rows[0].password_hash, 'bb');
});

test('fabcore doctor : FabCore derrière un reverse proxy (origine HTTPS) répond avec l’hôte public attendu', async t => {
  const { data, run, root } = sandbox(t);
  writeFileSync(join(data, 'state.json'), JSON.stringify({ version: 1, admin: { username: 'atelier', salt: 'aa', hash: 'bb' }, machines: [] }), { mode: 0o600 });
  const port = String(20000 + Math.floor(Math.random() * 20000));
  const server = spawn(process.execPath, [new URL('../poc/server.mjs', import.meta.url).pathname],
    { env: { PATH: process.env.PATH, HOME: root, FABCORE_DATA: data, FABCORE_PORT: port, FABCORE_ORIGIN: 'https://fabcore.example.test' }, stdio: 'ignore' });
  t.after(() => server.kill());
  const proxied = { FABCORE_PORT: port, FABCORE_ORIGIN: 'https://fabcore.example.test' };
  let report;
  for (let attempt = 0; attempt < 40; attempt++) {
    report = run(['doctor'], proxied);
    if (report.stdout.includes('installation terminée')) break;
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  assert.match(report.stdout, new RegExp(`✓ HTTP 127\\.0\\.0\\.1:${port} : installation terminée`));
  assert.match(report.stdout, /✓ Santé \/api\/health : stockage accessible/, 'santé lue sans l’hôte public (MVP-03.5)');
  const busy = run(['account', 'reset-password', 'atelier', '--yes'], proxied, 'nouveau-mot-de-passe\n');
  assert.equal(busy.status, 1);
  assert.match(busy.stderr, /répond encore/, 'instance hors systemd détectée malgré l’hôte public');
});

// Copie de dépôt : origine « GitHub » avec deux versions, installation clonée sur la première.
function updateSandbox(t) {
  const box = sandbox(t);
  const origin = join(box.root, 'origin');
  const install = join(box.root, 'install');
  const git = (cwd, ...args) => {
    const result = spawnSync('git', args, { cwd, encoding: 'utf8', env: { PATH: process.env.PATH, HOME: box.root, GIT_AUTHOR_NAME: 'test', GIT_AUTHOR_EMAIL: 'test@example.test', GIT_COMMITTER_NAME: 'test', GIT_COMMITTER_EMAIL: 'test@example.test' } });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  };
  mkdirSync(join(origin, 'scripts'), { recursive: true });
  for (const name of ['fabcore.sh', 'update.sh']) writeFileSync(join(origin, 'scripts', name), readFileSync(new URL(`./${name}`, import.meta.url)));
  writeFileSync(join(origin, 'package.json'), JSON.stringify({ name: 'fabcore-test', version: '1.0.0', private: true }));
  writeFileSync(join(origin, 'package-lock.json'), JSON.stringify({ name: 'fabcore-test', version: '1.0.0', lockfileVersion: 3, requires: true, packages: { '': { name: 'fabcore-test', version: '1.0.0' } } }));
  writeFileSync(join(origin, 'VERSION'), '1\n');
  git(box.root, 'init', '-q', '-b', 'main', origin);
  git(origin, 'add', '.');
  git(origin, 'commit', '-qm', 'v1');
  const first = git(origin, 'rev-parse', 'HEAD');
  git(box.root, 'clone', '-q', origin, install);
  writeFileSync(join(origin, 'VERSION'), '2\n');
  git(origin, 'commit', '-qam', 'v2');
  const second = git(origin, 'rev-parse', 'HEAD');
  const cli = join(install, 'scripts', 'fabcore.sh');
  const run = args => spawnSync('bash', [cli, ...args], { env: { ...box.env, npm_config_cache: join(box.root, 'npm') }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  return { ...box, install, first, second, run, head: () => git(install, 'rev-parse', 'HEAD') };
}

test('fabcore update puis rollback (MVP-03.4) : sauvegarde liée à la mise à jour, retour au code et aux données d’avant', t => {
  const { data, install, first, second, run, head, archives } = updateSandbox(t);
  assert.equal(run(['rollback']).status, 1, 'aucune mise à jour encore enregistrée');
  const updated = run(['update']);
  assert.equal(updated.status, 0, updated.stderr);
  assert.equal(head(), second);
  assert.match(updated.stdout, /fabcore rollback/);
  const [archive] = archives().filter(name => name.includes('avant-mise-a-jour'));
  assert.ok(archive, 'sauvegarde prise avant la mise à jour');
  assert.match(run(['update']).stdout, /déjà à jour/);
  writeFileSync(join(data, 'files', 'piece.gcode'), 'écrit par la nouvelle version');
  const check = run(['rollback', '--check']);
  assert.equal(check.status, 0, check.stderr);
  assert.match(check.stdout, new RegExp(`Version précédente : ${first}`));
  assert.match(check.stdout, new RegExp(archive.replace(/\./g, '\\.')));
  assert.equal(head(), second, '--check ne modifie rien');
  const unconfirmed = run(['rollback']);
  assert.equal(unconfirmed.status, 1);
  assert.match(unconfirmed.stderr, /--yes/);
  const back = run(['rollback', '--yes']);
  assert.equal(back.status, 0, back.stderr);
  assert.equal(head(), first);
  assert.equal(readFileSync(join(install, 'VERSION'), 'utf8'), '1\n');
  assert.equal(readFileSync(join(data, 'files', 'piece.gcode'), 'utf8'), 'G28\n', 'données d’avant la mise à jour');
  assert.ok(archives().some(name => name.includes('avant-restauration')), 'état abandonné gardé en sauvegarde');
  const again = run(['rollback', '--yes']);
  assert.equal(again.status, 1, 'un seul retour arrière par mise à jour');
  assert.match(again.stderr, /aucune mise à jour enregistrée/);
  const forward = run(['update', '--no-backup']);
  assert.equal(forward.status, 0, forward.stderr);
  assert.equal(head(), second, 'la mise à jour suivante repart normalement');
  writeFileSync(join(install, 'VERSION'), 'modifié localement\n');
  const dirty = run(['rollback', '--yes']);
  assert.equal(dirty.status, 1);
  assert.match(dirty.stderr, /sans modifications locales/);
  assert.equal(head(), second);
});

test('fabcore update (MVP-03.4) : nouvelle version sans réponse HTTP → code et données d’avant, service relancé', async t => {
  const { root, data, install, first, second, run: _run, head, env } = updateSandbox(t);
  // systemctl simulé : service de cette installation, état dans un fichier, journal des actions.
  const bin = join(root, 'bin');
  mkdirSync(bin);
  const state = join(root, 'service-state');
  writeFileSync(state, 'active');
  writeFileSync(join(bin, 'systemctl'), `#!/usr/bin/env bash
case $1 in
  show) [[ "$*" == *WorkingDirectory* ]] && echo '${install}' ;;
  is-active) s=$(cat '${state}'); [[ $2 == --quiet ]] || echo "$s"; [[ $s == active ]] ;;
  start|restart) echo active > '${state}'; echo "$1" >> '${state}.log' ;;
  stop) echo inactive > '${state}'; echo stop >> '${state}.log' ;;
esac
`, { mode: 0o755 });
  const run = (args, extra) => spawnSync('bash', [join(install, 'scripts', 'fabcore.sh'), ...args],
    { env: { ...env, PATH: `${bin}:${process.env.PATH}`, FABCORE_SERVICE: 'fabcore-test', FABCORE_UPDATE_WAIT: '2', npm_config_cache: join(root, 'npm'), ...extra }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const failed = run(['update'], { FABCORE_PORT: '1' });
  assert.equal(failed.status, 1);
  assert.match(failed.stderr, /retour aux données d’avant la mise à jour/);
  assert.match(failed.stderr, /version précédente rétablie/);
  assert.equal(head(), first);
  assert.equal(readFileSync(join(data, 'files', 'piece.gcode'), 'utf8'), 'G28\n');
  assert.equal(readFileSync(state, 'utf8').trim(), 'active', 'service relancé sur l’ancienne version');
  assert.deepEqual(readFileSync(state + '.log', 'utf8').trim().split('\n'), ['restart', 'stop', 'restart']);
  assert.equal(_run(['rollback', '--check']).status, 1, 'mise à jour échouée : rien à annuler');

  const { createServer } = await import('node:http');
  const server = createServer((request, response) => response.end(request.headers.host === 'fabcore.example.test' ? '{}' : (response.statusCode = 421, ''))).listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(() => server.close());
  const extra = { FABCORE_PORT: String(server.address().port), FABCORE_ORIGIN: 'https://fabcore.example.test' };
  const ok = await new Promise(resolve => {
    const child = spawn('bash', [join(install, 'scripts', 'fabcore.sh'), 'update'], { env: { ...env, PATH: `${bin}:${process.env.PATH}`, FABCORE_SERVICE: 'fabcore-test', FABCORE_UPDATE_WAIT: '5', npm_config_cache: join(root, 'npm'), ...extra }, stdio: ['ignore', 'pipe', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', chunk => { stderr += chunk; });
    child.on('exit', status => resolve({ status, stderr }));
  });
  assert.equal(ok.status, 0, ok.stderr);
  assert.equal(head(), second, 'réponse avec l’hôte public : mise à jour conservée');
});

test('fabcore logs (MVP-03.5) : journal d’une machine par identifiant ou début, erreurs seules, refus sans service', t => {
  const { data, run } = sandbox(t);
  mkdirSync(join(data, 'machine-logs'));
  const line = (level, event) => JSON.stringify({ at: '2026-12-14T12:00:00.000Z', level, area: 'status', event, details: {} });
  writeFileSync(join(data, 'machine-logs', '0a1b2c3d-0000-4000-8000-000000000001.log.1'), line('info', 'ancien') + '\n');
  writeFileSync(join(data, 'machine-logs', '0a1b2c3d-0000-4000-8000-000000000001.log'), [line('info', 'ready'), line('error', 'offline'), line('debug', 'trace')].join('\n') + '\n');
  writeFileSync(join(data, 'machine-logs', '0a1b2c3d-0000-4000-8000-000000000002.log'), line('info', 'autre') + '\n');
  const all = run(['logs', '--machine', '0a1b2c3d-0000-4000-8000-000000000001']);
  assert.equal(all.status, 0, all.stderr);
  assert.deepEqual(all.stdout.trim().split('\n').map(entry => JSON.parse(entry).event), ['ancien', 'ready', 'offline', 'trace'], 'fichier tourné relu avant le courant');
  assert.equal(run(['logs', '--machine', '0a1b2c3d-0000-4000-8000-000000000001', '-n', '1']).stdout.trim(), line('debug', 'trace'));
  assert.equal(run(['logs', '--machine', '0a1b2c3d-0000-4000-8000-000000000001', '--errors']).stdout.trim(), line('error', 'offline'));
  const ambiguous = run(['logs', '--machine', '0a1b2c3d']);
  assert.equal(ambiguous.status, 1);
  assert.match(ambiguous.stderr, /plusieurs machines[\s\S]*000000000002/);
  const unknown = run(['logs', '--machine', 'ffff']);
  assert.equal(unknown.status, 1);
  assert.match(unknown.stderr, /Aucun journal pour « ffff »/);
  assert.equal(run(['logs', '--machine', '../secret']).status, 1, 'identifiant hors motif refusé');
  const server = run(['logs']);
  assert.equal(server.status, 1);
  assert.match(server.stderr, /aucun service systemd/);
  assert.match(run(['help']).stdout, /logs \[-f\]/);
  assert.match(run(['logs', '--audit']).stderr, /aucun journal d'audit/);
  mkdirSync(join(data, 'audit'));
  const audit = (outcome, action) => JSON.stringify({ at: '2026-12-14T12:00:00.000Z', actor: 'atelier', role: 'admin', action, status: 200, outcome });
  writeFileSync(join(data, 'audit', 'audit.log.1'), audit('ok', 'POST /api/login') + '\n');
  writeFileSync(join(data, 'audit', 'audit.log'), [audit('refused', 'POST /api/machines/:id/command'), audit('ok', 'POST /api/logout')].join('\n') + '\n');
  assert.deepEqual(run(['logs', '--audit']).stdout.trim().split('\n').map(entry => JSON.parse(entry).action), ['POST /api/login', 'POST /api/machines/:id/command', 'POST /api/logout'], 'audit (MVP-04.5) : fichiers tournés d’abord');
  assert.equal(run(['logs', '--audit', '--errors']).stdout.trim(), audit('refused', 'POST /api/machines/:id/command'));
});

test('fabcore doctor (MVP-03.6) : accès public de bout en bout, Host remplacé par le reverse proxy détecté', async t => {
  const { root, run } = sandbox(t);
  const key = join(root, 'proxy.key'), cert = join(root, 'proxy.crt');
  const made = spawnSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=127.0.0.1', '-addext', 'subjectAltName=IP:127.0.0.1', '-keyout', key, '-out', cert], { encoding: 'utf8' });
  assert.equal(made.status, 0, made.stderr);
  const { createServer } = await import('node:https');
  let status = 421;
  const proxy = createServer({ key: readFileSync(key), cert: readFileSync(cert) }, (_request, response) => { response.statusCode = status; response.end('{}'); }).listen(0, '127.0.0.1');
  await new Promise(resolve => proxy.once('listening', resolve));
  t.after(() => proxy.close());
  const env = { FABCORE_PORT: '1', FABCORE_ORIGIN: `https://127.0.0.1:${proxy.address().port}`, CURL_CA_BUNDLE: cert };
  const doctor = () => new Promise(resolve => {
    const child = spawn('bash', [script, 'doctor'], { env: { PATH: process.env.PATH, HOME: root, FABCORE_SERVICE: 'none', FABCORE_DATA: join(root, 'data'), FABCORE_BACKUPS: join(root, 'backups'), ...env } });
    let stdout = '';
    child.stdout.on('data', chunk => { stdout += chunk; });
    child.on('exit', () => resolve(stdout));
  });
  assert.match(await doctor(), /✗ Accès public https:\/\/127\.0\.0\.1:\d+ : le reverse proxy remplace l’en-tête Host/);
  status = 200;
  assert.match(await doctor(), /✓ Accès public https:\/\/127\.0\.0\.1:\d+ : certificat et reverse proxy corrects/);
  assert.match(run(['doctor'], { FABCORE_PORT: '1', FABCORE_ORIGIN: 'https://fabcore.invalid', FABCORE_DOCTOR_PUBLIC_TIMEOUT: '2' }).stdout, /· Accès public https:\/\/fabcore\.invalid injoignable/);
});
