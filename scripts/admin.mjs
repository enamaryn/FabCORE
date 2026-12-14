#!/usr/bin/env node
// MVP-03.2 · outils d'administration locale de la commande `fabcore` (accès au serveur requis).
//   setup-token rotate            Nouveau jeton d'installation (15 min), affiché ici seulement ; l'ancien cesse de valoir.
//   account reset-password <id>   Nouveau mot de passe lu sur l'entrée standard (jamais en argument).
//   account reset-2fa <id>        Retire le 2FA personnel du compte (téléphone et codes de récupération perdus).
// Données : FABCORE_DATA (.fabcore par défaut) ; PostgreSQL si FABCORE_DATABASE_URL ou FABCORE_CONFIG.
// Les commandes `account` exigent FabCore arrêté : `fabcore` l'arrête et le redémarre lui-même.
// Code de sortie : 0 fait ; 1 erreur ; 2 refusé (déjà installé, compte inconnu, saisie invalide) ; 3 FabCore en cours d'utilisation.
import { chownSync, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { account } from '../src/application/accounts.ts';
import { issueSetupToken } from '../src/application/setup-token.ts';
import { ConfigError, loadDatabaseConfig } from '../src/config/database.ts';

const [group, action, name] = process.argv.slice(2);
const directory = resolve(process.env.FABCORE_DATA || '.fabcore');
const first = message => String(message).split('\n')[0];
function stop(code, message) { console.error(`fabcore : ${message}`); process.exit(code); }

let config;
try { config = loadDatabaseConfig(process.env); }
catch (error) { stop(1, error instanceof ConfigError ? `configuration invalide (${error.message}) : vérifier ${error.variable}.` : 'configuration illisible.'); }

/** Installation terminée ? Lecture seule, compatible avec un service en marche (aucun verrou pris). */
async function installed() {
  if (!config) {
    try { return Boolean(JSON.parse(readFileSync(join(directory, 'state.json'), 'utf8')).admin); }
    catch (error) {
      if (error.code === 'ENOENT') return false;
      stop(1, `state.json illisible dans ${directory}.`);
    }
  }
  const { openDatabase } = await import('../src/persistence/database.ts');
  const { pool, db } = openDatabase(config, { max: 1 });
  try {
    const { rows } = await pool.query("select exists (select 1 from users where role = 'admin') as installed");
    return rows[0].installed;
  } catch (error) {
    if (error.code === '42P01') return false; // tables pas encore créées : premier démarrage en cours
    stop(1, `PostgreSQL injoignable : ${first(error.message)}`);
  } finally { await db.destroy(); }
}

async function rotate() {
  if (await installed()) stop(2, 'installation déjà terminée : aucun jeton n’est accepté. Pour un accès perdu, voir fabcore account.');
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const { token, expires, file } = issueSetupToken(directory);
  // Lancée en root pour un service sous un autre compte : le fichier appartient au propriétaire des données.
  if (process.getuid?.() === 0) {
    const owner = statSync(directory);
    chownSync(file, owner.uid, owner.gid);
  }
  const until = new Date(expires).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  console.log(`Jeton d’installation (usage unique, valable jusqu’à ${until}) : ${token}`);
  console.log('Le jeton précédent n’est plus accepté. Ne le copiez ni dans un ticket ni dans un journal.');
}

async function openState() {
  if (!config) {
    if (!existsSync(join(directory, 'state.json'))) stop(2, `aucune installation dans ${directory}.`);
    const { openStore } = await import('../poc/store.mjs');
    return openStore(directory);
  }
  const { openPostgresStore } = await import('../src/persistence/postgres-store.ts');
  try { return await openPostgresStore({ config, directory }); }
  catch (error) {
    if (error.message === 'database-in-use') stop(3, 'FabCore utilise encore la base : l’arrêter d’abord.');
    stop(1, `stockage PostgreSQL indisponible : ${first(error.message)}`);
  }
}

function readStdin() {
  try { return readFileSync(0, 'utf8').replace(/\r?\n$/, ''); }
  catch { return ''; }
}

async function reset(kind, username) {
  if (!username) stop(2, `Usage : fabcore account ${kind} <identifiant>`);
  const password = kind === 'reset-password' ? readStdin() : '';
  if (kind === 'reset-password' && (password.length < 12 || password.length > 128)) stop(2, 'mot de passe de 12 à 128 caractères requis.');
  const store = await openState();
  try {
    const state = store.state;
    if (!state.admin) stop(2, 'installation non terminée : utiliser fabcore setup-token rotate.');
    const role = state.admin.username === username ? 'admin' : (state.observers ?? []).some(entry => entry.username === username) ? 'observer' : null;
    if (!role) stop(2, `compte local « ${username} » introuvable (les comptes Pocket ID se gèrent dans le fournisseur).`);
    if (kind === 'reset-password') {
      const created = await account(password);
      const next = role === 'admin'
        ? { ...state, admin: { ...state.admin, ...created } }
        : { ...state, observers: state.observers.map(entry => entry.username === username ? { ...entry, ...created } : entry) };
      await store.save(next);
      console.log(`Mot de passe de « ${username} » remplacé. Les sessions ouvertes sont fermées au redémarrage ; le 2FA et la liaison Pocket ID sont inchangés.`);
    } else {
      const enrollments = state.totpEnrollments ?? [];
      if (!enrollments.some(entry => entry.username === username)) stop(2, `aucun 2FA personnel actif pour « ${username} » (une règle du fichier FABCORE_ACCOUNT_AUTH_FILE se modifie dans ce fichier).`);
      await store.save({ ...state, totpEnrollments: enrollments.filter(entry => entry.username !== username) });
      const linked = (state.oidcLinked ?? []).includes(username) && state.authMode !== 'local';
      console.log(`2FA personnel de « ${username} » retiré, codes de récupération compris.`);
      console.log(linked
        ? 'Compte lié à Pocket ID : se connecter par Pocket ID, puis réactiver le 2FA pour retrouver la connexion par mot de passe.'
        : 'Se connecter avec le mot de passe seul, puis réactiver aussitôt le 2FA (Compte et paramètres → Sécurité · 2FA).');
    }
  } finally { await store.close?.(); }
}

try {
  if (group === 'setup-token' && action === 'rotate' && name === undefined) await rotate();
  else if (group === 'account' && ['reset-password', 'reset-2fa'].includes(action)) await reset(action, name);
  else stop(2, 'Usage : admin.mjs setup-token rotate | account reset-password|reset-2fa <identifiant>');
} catch (error) {
  stop(1, first(error.message));
}
