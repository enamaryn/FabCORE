import { p2sPlan, p2sMapping } from '../connectors/bambu/src/ams.ts';
import { createMoonrakerConfig, configPath, configLimit } from '../connectors/moonraker/src/config.ts';
import { createMoonrakerTramming, storedTramming, trammingResult } from '../connectors/moonraker/src/tramming.ts';
import { encodePath, moonrakerOrigin, multipart, readResponse as readMoonrakerResponse } from './connector-http.mjs';
import { createProjectService } from '../src/application/projects.ts';
import { manualSpool, supportsManualSpool } from './manual-spool.mjs';
import { createServer } from 'node:http';
import { createTotpEnrollment } from '../src/application/totp.ts';
import { loadAccountAuth } from '../src/config/account-auth.ts';
import { clearSetupToken, readSetupToken } from '../src/application/setup-token.ts';
import { createHttpApp } from '../src/http/app.ts';
import { currentRequestId } from '../src/http/correlation.ts';
import { auditBody } from '../src/http/app.ts';
import { HttpError } from '../src/http/errors.ts';
import { migratedRoutes } from '../src/http/routes/index.ts';
import { once } from 'node:events';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { readWebAssets } from '../src/http/web-build.ts';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { discoveryNetworks, reconcileDiscovery, scanNetwork } from './discovery.mjs';
import { connectorManifests } from '../src/application/connectors.ts';
import { catalogEntry, connectorCatalog, connectorDefinition, createConnectorRegistry } from './connectors.mjs';
// Valider les déclarations sans ouvrir de session machine.
const manifests = connectorManifests();
// Machines Bambu Cloud d'avant le 14 décembre 2026 (connexion cloud retirée) : listées hors ligne, sans aucune capacité, à reconfigurer en LAN.
const removedCloud = catalogEntry({ model: 'Bambu Lab · Cloud (retiré, à reconfigurer en LAN)', form: 'removed', temperatures: false, printJob: false });
import { createMachineLogs } from './machine-logs.mjs';
import { createDiagnostics } from './diagnostics.mjs';
import { createAuditLog } from '../src/application/audit.ts';
import { removeCloudData } from '../src/application/cloud-cleanup.ts';
import { cameraInterruptedDetails } from './camera.mjs';
import { cameraRelay } from './camera-viewers.mjs';
import { cameraPreview } from './camera-preview.mjs';
import { createOidc, createOidcClient, oidcRedirect, validOidcSettings } from './oidc.mjs';
import { createOidcSettings } from '../src/application/oidc-settings.ts';
import { checkNtfy, internalNtfy, sendNotification } from './notifications.mjs';
import { createNtfyHealth } from '../src/application/ntfy-health.ts';
import { messageLanguage, renderMessage } from '../src/application/mail-templates.ts';
import { createAccountService } from '../src/application/accounts.ts';
import { canOperate, canSee, canWatch, commandsOf, machineScope, withoutMachine } from '../src/application/access.ts';
import { createMachineMetadata } from '../src/application/machines.ts';
import { createNotificationService } from '../src/application/notifications.ts';
import { createPersist } from '../src/application/state-store.ts';
import { createEventHub } from '../src/application/events.ts';
import { createVersionService } from '../src/application/version.ts';
import { createFleetWatcher, observeFleet } from '../src/application/fleet-events.ts';
import { createAlertMonitor } from '../src/application/alerts.ts';
import { alertKinds, createAlertFeed } from '../src/application/alert-feed.ts';
import { createHistory } from '../src/application/history.ts';
import { createLibrary } from '../src/application/library.ts';
import { createSlicerCatalog } from '../src/application/slicer/catalog.ts';
import { createSliceJobs } from '../src/application/slicer/jobs.ts';
import { createSlicerRunner } from '../src/application/slicer/runner.ts';
import { createWebPush, pushSubscription } from '../src/application/web-push.ts';
import { openStore } from './store.mjs';
import { validateControl } from './manual-controls.mjs';
import { ray5Path } from './longer-ray5-files.mjs';
import { filePath, prusaPath } from './connector-http.mjs';
import { productionPath } from './production-files.mjs';
import { transferMachineFile } from './file-transfer.mjs';

import { digest } from '../src/application/accounts.ts';
const sessionAge = 8 * 60 * 60 * 1000;
const activationAge = 15 * 60 * 1000;
const minute = 60_000;
const fileLimit = 512 * 1024 * 1024;
let reactAssets;
// L'interface est servie par /app (React) ; seule l'icône reste à la racine.
// PWA (MVP-08.4) : manifeste, service worker (portée /app/) et icônes, fichiers fixes hors compilation Vite.
const assets = new Map([
  ['/favicon.svg', ['image/svg+xml', readFileSync(new URL('../design/brand/favicon.svg', import.meta.url))]],
  ['/app/manifest.webmanifest', ['application/manifest+json; charset=utf-8', readFileSync(new URL('../web/pwa/manifest.webmanifest', import.meta.url))]],
  ['/app/sw.js', ['text/javascript; charset=utf-8', readFileSync(new URL('../web/pwa/sw.js', import.meta.url))]],
  ...['pwa-192', 'pwa-512', 'pwa-maskable'].map(name => ['/app/icons/' + name + '.png', ['image/png', readFileSync(new URL('../design/brand/' + name + '.png', import.meta.url))]]),
]);

// Commandes de lecture seule autorisées sans confirmation pendant une impression.
const harmlessCommands = new Set(['M105', 'M114', 'M115', 'M119', 'M27', 'M31', 'M503', 'STATUS', 'HELP', 'GET_POSITION', 'QUERY_ENDSTOPS', 'QUERY_PROBE']);
export const harmlessGcode = (script) => harmlessCommands.has(script.split(/\s+/)[0].toUpperCase());

function answer(res, status, payload, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...headers });
  res.end(JSON.stringify(payload));
}

function error(res, status, code) {
  answer(res, status, { error: code });
}

async function readJson(req, maxBytes = 4096) {
  let size = 0;
  const parts = [];
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > maxBytes) {
      req.resume();
      throw new Error('body');
    }
    parts.push(chunk);
  }
  const data = JSON.parse(Buffer.concat(parts).toString('utf8'));
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('body');
  // Journal d'audit (MVP-04.5) : le socle HTTP n'en recopie que des champs choisis.
  req[auditBody] = data;
  return data;
}

function value(data, key, max) {
  return typeof data[key] === 'string' && data[key].length <= max ? data[key] : '';
}

function fileValidator(kind, definition) {
  if (kind === 'prusalink') return prusaPath;
  if (kind === 'longer-ray5') return ray5Path;
  return definition?.projects ? productionPath : filePath;
}

// Isolation par machine (MVP-01.5) : une lecture qui ne répond pas dans ce délai ne retient ni le parc, ni le flux SSE,
// ni la boucle d'alertes. La lecture en cours n'est pas relancée : on attend qu'elle se termine (délais des connecteurs).
export const READ_DEADLINE_MS = 8000;
const unanswered = () => ({ status: 'offline', issue: 'read-timeout', progress: 0, nozzle: null, bed: null, file: '' });

function monitor(readPrinter, deadlineMs = READ_DEADLINE_MS) {
  const cache = new Map();
  function snapshot(machine) {
    let entry = cache.get(machine.id);
    if (!entry) {
      entry = { current: { status: 'connecting', issue: null, progress: 0, nozzle: null, bed: null, file: '' }, next: 0 };
      cache.set(machine.id, entry);
    }
    if (entry.pending && Date.now() - entry.started > deadlineMs) entry.current = unanswered();
    if (!entry.pending && Date.now() >= entry.next) {
      entry.started = Date.now();
      entry.pending = Promise.resolve().then(() => readPrinter(machine)).then(
        (result) => { entry.current = result; },
        (error) => {
          // Machine remplacée pendant le chargement (édition, bobine) : garder le dernier état plutôt qu'un faux hors ligne.
          if (error?.message !== 'machine-removed') entry.current = { status: 'offline', issue: 'connection', progress: 0, nozzle: null, bed: null, file: '' };
        }
      ).finally(() => {
        entry.checkedAt = new Date().toISOString();
        entry.next = Date.now() + (connectorDefinition(machine.kind ?? 'klipper')?.interval ?? 1000);
        entry.pending = null;
      });
    }
    return { ...entry.current, checkedAt: entry.checkedAt ?? null };
  }
  snapshot.forget = (id) => cache.delete(id);
  return snapshot;
}

export function createFabCore({ directory, store: storage = openStore(directory), origin, readPrinter, readOcto, readPrusa, crealityConnect, sendCommand, sendGcode, fetchFiles, readCC2, identifyCC2, readCC1, bambu, ray5, activationToken, networks = discoveryNetworks, scan = scanNetwork, openCamera, oidc: envOidc, oidcFetch, accountAuth = loadAccountAuth(), notify = sendNotification, logLevel = 'debug', eventHeartbeatMs = 15_000, versionFetch, alertIntervalMs = 15_000, pushFetch, ntfyProbe = checkNtfy, ntfyCheckMs = 5 * 60_000, slicer = null, readDeadlineMs = READ_DEADLINE_MS } = {}) {
  const publicUrl = new URL(origin);
  if (!['http:', 'https:'].includes(publicUrl.protocol) || publicUrl.href !== publicUrl.origin + '/') {
    throw new Error('FABCORE_ORIGIN doit contenir une origine HTTP ou HTTPS.');
  }
  const secure = publicUrl.protocol === 'https:';
  const allowedHost = publicUrl.host;
  // Événements SSE (MIG-05) : bus borné ; le magasin observé publie fleet.changed après chaque écriture durable.
  const events = createEventHub();
  const store = observeFleet(storage, events);
  // Écriture attendue avant toute réponse ; base indisponible : 503, état précédent conservé (PostgreSQL, MIG-04).
  const persist = createPersist(store);
  const token = store.state.admin ? null : (activationToken ?? randomBytes(24).toString('base64url'));
  const enrollment = createTotpEnrollment(directory, store, persist);
  const recovery = accountAuth.recovery;
  // MVP-04.3 : client OIDC des variables FABCORE_OIDC_* (prioritaires), sinon des réglages de l'assistant,
  // reconstruit quand ces réglages changent. Récupération locale active : pas d'OIDC.
  const oidcSettings = createOidcSettings(directory, store, persist);
  let storedOidc = { key: null, client: null };
  function currentOidc() {
    if (envOidc || recovery) return envOidc ?? null;
    const stored = store.state.oidcSettings;
    const key = stored ? JSON.stringify(stored) : null;
    if (key !== storedOidc.key) {
      let client = null;
      const settings = key && secure ? oidcSettings.read() : null;
      try { client = settings && createOidcClient(origin, settings, oidcFetch); } catch { client = null; }
      storedOidc = { key, client };
    }
    return storedOidc.client;
  }
  const mode = () => store.state.authMode ?? (secure && currentOidc() ? 'hybrid' : 'local');
  const oidcEnabled = () => Boolean(secure && currentOidc() && store.state.admin && mode() !== 'local');
  const oidcOnly = () => mode() === 'oidc' && !recovery;
  // Règle par compte : Pocket ID, ou mot de passe + 2FA ; le mot de passe seul uniquement sans OIDC ni 2FA.
  // Un compte local devient « lié » à sa première connexion OIDC réussie sous le même identifiant.
  const localAccount = name => store.state.admin?.username === name || (store.state.observers ?? []).some(entry => entry.username === name);
  const oidcLinked = name => oidcEnabled() && (store.state.oidcLinked ?? []).includes(name);
  if (!['local', 'hybrid', 'oidc'].includes(mode())) throw new Error('Invalid auth mode');
  if (recovery && !store.state.admin) throw new Error('Recovery requires an existing administrator');
  if (oidcOnly() && accountAuth.totp) throw new Error('TOTP requires local or hybrid authentication');
  if (store.state.admin && accountAuth.oidc && !recovery && !oidcEnabled()) throw new Error('OIDC required for protected accounts');
  if (oidcOnly() && !oidcEnabled()) throw new Error('OIDC unavailable. Use FABCORE_RECOVERY_CODE for local administrator recovery.');
  const startupActivation = token ? { hash: digest(token), expires: Date.now() + activationAge } : null;
  // Jeton renouvelé par `fabcore setup-token rotate` (MVP-03.2) : il remplace celui du démarrage. Un démarrage
  // émet un nouveau jeton et efface tout jeton renouvelé antérieur ; l'installation terminée efface aussi le fichier.
  if (directory) clearSetupToken(directory);
  const activation = () => {
    const rotated = !store.state.admin && directory ? readSetupToken(directory) : undefined;
    return rotated === undefined ? startupActivation : rotated;
  };
  // Cas d'usage migrés en TypeScript (MIG-04) : comptes, notifications, bobine manuelle.
  const accountService = createAccountService({ store, persist, activation });
  const metadata = createMachineMetadata({ store, persist });
  const sessions = new Map();
  // MVP-04.3 : dernier essai Pocket ID de chaque session administrateur (identité, groupes, rôle obtenu).
  const oidcTests = new Map();
  const attempts = new Map();
  const machineLogs = createMachineLogs({ directory, machines: () => store.state.machines, context: currentRequestId, minLevel: logLevel });
  const diagnostics = createDiagnostics({ journal: machineLogs, context: currentRequestId });
  const audit = createAuditLog({ directory });
  // LAN uniquement (14 décembre 2026) : comptes cloud, jetons, certificats et journaux cloud effacés au démarrage.
  void removeCloudData({ store, persist, directory }).then(({ accounts }) => { if (accounts) diagnostics.record('server', 'cloud-removed'); }, () => diagnostics.record('server', 'cloud-cleanup-failed'));
  diagnostics.record('server', 'started');
  const connectors = createConnectorRegistry({ isCurrent: machine => store.state.machines.includes(machine), directory: resolve(directory ?? '.fabcore'), readPrinter, readOcto, readPrusa, crealityConnect, sendCommand, sendGcode, fetchFiles, readCC2, identifyCC2, readCC1, bambu, ray5, diagnostics, openCamera });
  const snapshot = monitor(async (machine) => {
    const { serial, fingerprint, jobId, ...telemetry } = await connectors.read(machine.kind ?? 'klipper', machine);
    return telemetry;
  }, readDeadlineMs);
  const klipperConfig = createMoonrakerConfig({ encodePath, validOrigin: moonrakerOrigin, multipart, readResponse: readMoonrakerResponse }, fetchFiles ?? fetch);
  const tramming = createMoonrakerTramming({ validOrigin: moonrakerOrigin, readResponse: readMoonrakerResponse }, fetchFiles ?? fetch);
  const trammingCycles = new Map();
  const pendingCommands = new Set();
  const pendingEmergencies = new Set();
  const emergencyGenerations = new Map();
  const pendingUploads = new Set();
  const cc2Tests = new WeakMap();
  const xtoolPairings = new Set();
  const terminalUse = new Map();
  let probes = 0;
  let discoveryActive = false;
  const cameraStreams = new Map();
  // MVP-04.6 : droits changés (machines, groupes, désactivation) : chaque flux caméra ouvert est relu et coupé s'il n'est plus permis.
  const revokeCameraStreams = () => {
    for (const relay of cameraStreams.values()) {
      const machine = store.state.machines.find(entry => entry.id === relay.machineId);
      for (const [res, viewer] of relay.viewers) {
        if (!machine || !watches(sessions.get(viewer.owner), machine)) res.destroy();
      }
    }
  };
  const stopCameraStreams = (sessionId) => {
    // Session révoquée (déconnexion, nouvelle connexion, éviction) : ses flux d'événements sont fermés aussi.
    events.close(subscriber => subscriber.session === sessionId);
    for (const relay of cameraStreams.values()) {
      for (const [res, viewer] of relay.viewers) {
        if (viewer.owner === sessionId) res.destroy();
      }
    }
  };
  function cookie(value, age) {
    return `fabcore_session=${value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${age}${secure ? '; Secure' : ''}`;
  }
  function session(req) {
    const id = req.headers.cookie?.match(/(?:^|;\s*)fabcore_session=([\w-]{43})(?:;|$)/)?.[1];
    if (!id) return null;
    const key = digest(id).toString('hex');
    if (sessions.get(key)?.expires > Date.now()) return key;
    sessions.delete(key);
    return null;
  }
  function newSession(username, role, federated = false) {
    const id = randomBytes(32).toString('base64url');
    for (const [key, entry] of sessions) if (entry.expires <= Date.now()) sessions.delete(key);
    if (sessions.size >= 32) {
      // MVP-12.1 : un compte qui ouvre des sessions en série remplace d'abord les siennes, pas celles des autres.
      const oldest = [...sessions].find(([, entry]) => entry.username === username)?.[0] ?? sessions.keys().next().value;
      sessions.delete(oldest);
      stopCameraStreams(oldest);
    }
    sessions.set(digest(id).toString('hex'), { expires: Date.now() + sessionAge, username, role, federated });
    return cookie(id, sessionAge / 1000);
  }
  // MVP-04.1 · rôle courant : relu pour un compte local (un changement s'applique aux sessions ouvertes),
  // celui du groupe Pocket ID pour une session fédérée. Compte local supprimé : plus de rôle.
  function roleOf(entry) {
    if (!entry) return null;
    // MVP-04.4 : compte désactivé (local ou Pocket ID) : plus aucun rôle, sessions coupées.
    if (entry.federated) return accountService.disabled(entry.username) ? null : entry.role;
    return accountService.localRole(entry.username);
  }
  const actorOf = entry => ({ username: entry?.username ?? '', role: roleOf(entry) ?? 'observer' });
  // Compte sans rôle (désactivé, groupe Pocket ID retiré) : ne voit rien, même entre deux contrôles de session.
  const sees = (entry, machine) => Boolean(entry) && roleOf(entry) !== null && canSee(actorOf(entry), store.state, machine.id);
  // MVP-07.3 : caméra visible (machine visible et caméra non retirée du compte par l'administrateur).
  const watches = (entry, machine) => Boolean(entry) && roleOf(entry) !== null && canWatch(actorOf(entry), store.state, machine.id);
  // MVP-04.2 : `permission` = type de commande (job, start, controls, files) ou `emergency`, toujours permis.
  const operates = (entry, machine, permission) => Boolean(entry) && roleOf(entry) !== null && canOperate(actorOf(entry), store.state, machine.id, permission);
  // Fenêtre d'une minute par clé. Clés libres (identifiant de connexion) : compteurs expirés purgés et nombre borné,
  // une saturation refuse au lieu de grossir la mémoire.
  function withinLimit(route, max = 8) {
    const now = Date.now();
    let bucket = attempts.get(route);
    if (!bucket || bucket.reset <= now) {
      if (attempts.size >= 1024) for (const [key, entry] of attempts) if (entry.reset <= now) attempts.delete(key);
      if (attempts.size >= 1024) return false;
      bucket = { count: 0, reset: now + minute };
      attempts.set(route, bucket);
    }
    return ++bucket.count <= max;
  }
  function requireJson(req, res) {
    if (req.headers.origin !== publicUrl.origin) {
      error(res, 403, 'origin');
      return false;
    }
    if (req.headers['content-type']?.split(';')[0] !== 'application/json') {
      error(res, 415, 'invalid');
      return false;
    }
    return true;
  }
  // Gestionnaires HTTP bruts, branchés par src/http/routes/operations.ts et pages.ts derrière les gardes du socle.
  // Pages et scripts de l'interface : chemin exact, liens directs contrôlés vers les écrans conservés pendant MIG-06.
  async function handleAsset(req, res) {
    const path = req.url;
    if (path === '/app' || path === '/app/' || /^\/app\/assets\/[A-Za-z0-9_.-]+\.(js|css)$/.test(path)) {
      let assets;
      try { assets = await (reactAssets ??= readWebAssets({ fallback: join(resolve(directory ?? '.fabcore'), 'web-dist') })); }
      catch (failure) {
        // Compilation impossible : cause dans le journal du service, page explicite, nouvel essai à la prochaine visite.
        reactAssets = null;
        console.error(`FabCore · interface /app indisponible : ${failure?.code ?? ''} ${String(failure?.message ?? failure).split('\n')[0]}`.trim());
        res.writeHead(503, { 'Content-Type': 'text/html; charset=utf-8', 'Retry-After': '60' });
        return res.end('<!doctype html><meta charset="utf-8"><title>FabCore</title><p>La nouvelle interface n’a pas pu être préparée (voir <code>journalctl -u fabcore</code>). Lancer <code>npm run build:web</code> dans le dossier de FabCore puis réessayer.</p>');
      }
      const asset = assets.get(path);
      if (!asset) return error(res, 404, 'missing');
      res.writeHead(200, { 'Content-Type': asset.type });
      return res.end(asset.body);
    }
    const url = new URL(path, publicUrl);
    const keys = [...url.searchParams.keys()];
    const machineLink = /^[a-f0-9-]{36}$/.test(url.searchParams.get('machine') ?? '') &&
      (keys.length === 1 || (keys.length === 2 && keys.includes('tab') && ['files', 'logs', 'console', 'settings', 'config'].includes(url.searchParams.get('tab'))) ||
        ((keys.length === 2 || (keys.length === 3 && keys.includes('follow') && url.searchParams.get('follow') === '1')) && keys.includes('view') && Boolean(productionPath(url.searchParams.get('view')) || ray5Path(url.searchParams.get('view')))));
    const deepLink = url.pathname === '/' && (machineLink || (keys.length === 1 &&
      ['diagnostics', 'notifications', 'observer', 'add'].includes(url.searchParams.get('screen'))));
    // Interface unique /app : les anciens liens de l'interface historique y sont redirigés.
    let destination = path === '/' ? '/app' : path === '/?auth=oidc-failed' ? '/app#oidc-failed' : null;
    if (deepLink && machineLink) {
      destination = '/app#machine/' + url.searchParams.get('machine');
      if (url.searchParams.has('view')) destination += '/view/' + encodeURIComponent(url.searchParams.get('view')) + (url.searchParams.get('follow') === '1' ? '/follow' : '');
      else if (url.searchParams.has('tab')) destination += '/' + url.searchParams.get('tab');
    }
    if (deepLink && !machineLink) destination = { diagnostics: '/app#diagnostics', notifications: '/app#notifications', observer: '/app#access', add: '/app#machines/add' }[url.searchParams.get('screen')] ?? null;
    if (destination) { res.writeHead(303, { Location: destination }); return res.end(); }
    if (req.method === 'GET' && assets.has(path)) {
      const [type, body] = assets.get(path);
      res.writeHead(200, { 'Content-Type': type });
      return res.end(body);
    }
    return error(res, 404, 'missing');
  }

  async function handleOidc(req, res) {
    const path = req.url;
    const activeSession = session(req);
    const viewer = sessions.get(activeSession);
    const oidc = currentOidc();
    // Connexion d'essai de l'assistant (MVP-04.3) : administrateur, HTTPS et réglages valides, même en mode local.
    const testing = path === '/api/oidc/test';
    if (!secure || !oidc || (!oidcEnabled() && !testing && !path.startsWith('/api/oidc/callback'))) return error(res, 404, 'missing');
    if (testing && roleOf(viewer) !== 'admin') return error(res, 403, 'forbidden');
    const redirect = (destination, cookies) => {
      res.writeHead(303, { Location: destination, 'Set-Cookie': cookies });
      res.end();
    };
    try {
      if (path === '/api/oidc/start' || testing) {
        if (!withinLimit('/api/oidc/start')) return error(res, 429, 'rate');
        const flow = await oidc.begin({ test: testing });
        return redirect(flow.url, flow.cookie);
      }
      const query = new URLSearchParams(path.split('?').slice(1).join('?'));
      const account = await oidc.complete(query, req.headers.cookie);
      if (account?.test) {
        // Résultat montré à l'administrateur qui a lancé l'essai ; aucune session n'est ouverte ni remplacée.
        if (roleOf(viewer) !== 'admin') return redirect('/app#oidc-failed', oidc.clearCookie);
        oidcTests.set(activeSession, { username: account.username, role: account.role, groups: account.groups, subject: account.subject, issuer: oidc.issuer, at: Date.now() });
        return redirect('/app#access-oidc', oidc.clearCookie);
      }
      // Compte Pocket ID associé à l'administrateur local (MVP-04.3) : connexion administrateur, quels que soient ses groupes.
      const link = store.state.oidcAdmin;
      const resolved = account && store.state.admin && link && link.issuer === oidc.issuer && link.subject === account.subject
        ? { username: store.state.admin.username, role: 'admin' } : account?.role ? { username: account.username, role: account.role } : null;
      // Le 2FA personnel protège le mot de passe : il ne bloque pas une connexion déjà vérifiée par le fournisseur.
      if (resolved && oidcEnabled() && !accountService.disabled(resolved.username) && accountAuth.method(resolved.username) !== 'totp') {
        const linked = store.state.oidcLinked ?? [];
        if (localAccount(resolved.username) && !linked.includes(resolved.username)) {
          await persist({ ...store.state, oidcLinked: [...linked, resolved.username] });
        }
        if (activeSession) {
          sessions.delete(activeSession);
          stopCameraStreams(activeSession);
        }
        audit.record({ actor: resolved.username, role: resolved.role, action: 'GET /api/oidc/callback', status: 303, detail: 'kind=oidc', requestId: currentRequestId() });
        return redirect('/', [oidc.clearCookie, newSession(resolved.username, resolved.role, true)]);
      }
      if (path.startsWith('/api/oidc/callback')) audit.record({ actor: null, role: null, action: 'GET /api/oidc/callback', status: 403, outcome: 'refused', ...(account?.username ? { subject: account.username } : {}), detail: 'kind=oidc', requestId: currentRequestId() });
    } catch {
      /* Never expose provider errors. */
      if (path.startsWith('/api/oidc/callback')) audit.record({ actor: null, role: null, action: 'GET /api/oidc/callback', status: 502, detail: 'kind=oidc', requestId: currentRequestId() });
    }
    return redirect('/app#oidc-failed', oidc.clearCookie);
  }

  // MVP-14 : lecture qui précède une commande, un contrôle, le terminal ou un lancement. Rien n'est encore envoyé :
  // une machine injoignable est donc « hors ligne » (refus 409), jamais une erreur interne 500.
  const readBeforeCommand = (connector, machine) => connector.read(machine).catch(() => ({ status: 'offline' }));

  async function handleCamera(req, res) {
    // MVP-07.2 : `?r=…` force une nouvelle requête du navigateur à la reconnexion ; seul le chemin compte.
    const path = new URL(req.url, 'http://fabcore.invalid').pathname;
    const activeSession = session(req);
    const viewer = sessions.get(activeSession);
    const preview = path.match(/^\/api\/machines\/([a-f0-9-]{36})\/camera\/preview(?:\/(side|far|near))?$/);
    const camera = preview ?? path.match(/^\/api\/machines\/([a-f0-9-]{36})\/camera(?:\/(side|far|near))?$/);
    const machine = store.state.machines.find(({ id }) => id === camera[1] && sees(viewer, { id }));
    // MVP-07.3 : caméra retirée de ce compte, machine toujours visible : refus explicite, sans contacter la machine.
    if (machine && connectorDefinition(machine.kind)?.camera && !watches(viewer, machine)) return error(res, 403, 'camera-forbidden');
    const definition = connectorDefinition(machine?.kind);
    if (!definition?.camera) return error(res, 404, 'camera-unsupported');
    if (camera[2] && machine.kind !== 'xtool-m2') return error(res, 404, 'camera-unsupported');
    const cameraView = machine.kind === 'xtool-m2' ? camera[2] ?? 'side' : undefined;
    const streamKey = cameraView ? machine.id + '/' + cameraView : machine.id;
    if (preview && machine.kind === 'xtool-m2' && !cameraStreams.has(streamKey)) {
      const abort = new AbortController();
      const timeout = setTimeout(() => abort.abort(), 15_000);
      res.once('close', () => abort.abort());
      try {
        const connector = await connectors.get(machine.kind);
        const image = await connector.preview(machine, abort.signal, cameraView);
        if (abort.signal.aborted) return error(res, 504, 'camera-unavailable');
        res.writeHead(200, { 'Content-Type': 'image/jpeg' });
        res.end(image);
      } catch {
        if (!res.destroyed) error(res, 502, 'camera-unavailable');
      } finally { clearTimeout(timeout); }
      return;
    }
    const cameraResponse = preview ? cameraPreview(res) : res;
    let relay = cameraStreams.get(streamKey);
    const viewerCount = [...cameraStreams.values()].reduce((count, stream) => count + stream.viewers.size, 0);
    if (viewerCount >= 32 || (!relay && cameraStreams.size >= 8)) return error(res, 429, 'camera-busy');
    if (relay) {
      if (relay.controller.signal.aborted) return error(res, 503, 'camera-unavailable');
      relay.subscribe(cameraResponse, activeSession, viewer.expires);
      return;
    }
    relay = cameraRelay();
    relay.machineId = machine.id;
    cameraStreams.set(streamKey, relay);
    relay.subscribe(cameraResponse, activeSession, viewer.expires);
    const { controller, output } = relay;
    diagnostics.record('camera', 'opening', machine.id);
    let firstFrame = true;
    const onFrame = () => {
      if (firstFrame) diagnostics.record('camera', 'streaming', machine.id);
      firstFrame = false;
      diagnostics.frame(machine.id);
    };
    let failure;
    let failureDetails;
    try {
      const connector = await connectors.get(machine.kind);
      if (!controller.signal.aborted) failure = await connector.camera(machine, output, controller.signal, onFrame, cameraView);
    } catch (cause) {
      failure = 'interrupted';
      if (machine.kind === 'elegoo' && !controller.signal.aborted) failureDetails = cameraInterruptedDetails(cause, firstFrame);
    } finally {
      cameraStreams.delete(streamKey);
      if (failure && !controller.signal.aborted) diagnostics.record('camera', failure, machine.id, failureDetails);
      if (!firstFrame) diagnostics.record('camera', 'closed', machine.id);
      for (const viewerResponse of relay.viewers.keys()) {
        if (controller.signal.aborted || (failure && viewerResponse.headersSent)) viewerResponse.destroy();
        else if (failure) error(viewerResponse, 502, 'camera-unavailable');
        else viewerResponse.end();
      }
    }
    return;
  }

  async function handleKlipperConfig(req, res) {
    const url = new URL(req.url, origin);
    const match = url.pathname.match(/^\/api\/machines\/([a-f0-9-]{36})\/(klipper-config|klipper-restart|klipper-firmware-restart|moonraker-restart)$/);
    const machine = store.state.machines.find(item => item.id === match?.[1]);
    if (!machine || (machine.kind ?? 'klipper') !== 'klipper') return error(res, 404, 'missing');
    if (req.method === 'GET') {
      try {
        const path = url.searchParams.get('path');
        if (path && !configPath(path)) return error(res, 400, 'config-invalid');
        if (path && url.searchParams.get('download') === '1') {
          const file = await klipperConfig.read(machine, path); res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Content-Disposition': 'attachment; filename="' + path.split('/').at(-1) + '"' }); res.end(file.content); return;
        }
        return answer(res, 200, path ? await klipperConfig.read(machine, path) : { files: await klipperConfig.list(machine) });
      } catch (failure) { return error(res, failure.message === 'config-missing' ? 404 : 502, /^config-/.test(failure.message) ? failure.message : 'config-unavailable'); }
    }
    if (!requireJson(req, res)) return;
    if (!withinLimit('klipper-config:' + machine.id)) return error(res, 429, 'rate');
    let data; try { data = await readJson(req, configLimit * 6 + 4096); } catch { return error(res, 400, 'config-invalid'); }
    if (pendingCommands.has(machine.id) || pendingUploads.has(machine.id) || pendingEmergencies.has(machine.id)) return error(res, 409, 'command-busy');
    if (data.confirm !== true) return error(res, 400, 'config-confirm');
    const emergencyGeneration = emergencyGenerations.get(machine.id) ?? 0;
    pendingCommands.add(machine.id);
    const canWrite = () => !res.destroyed && roleOf(sessions.get(session(req))) === 'admin' && store.state.machines.includes(machine) && !pendingEmergencies.has(machine.id) && (emergencyGenerations.get(machine.id) ?? 0) === emergencyGeneration;
    try {
      const result = match[2] === 'moonraker-restart' ? await klipperConfig.restartMoonraker(machine, canWrite) : match[2] === 'klipper-firmware-restart' ? await klipperConfig.firmwareRestart(machine, canWrite) : match[2] === 'klipper-restart' ? await klipperConfig.restart(machine, canWrite) : await klipperConfig.save(machine, data.path, data.content, data.expectedRevision, canWrite);
      snapshot.forget(machine.id);
      return answer(res, 200, result);
    } catch (failure) {
      const code = /^config-|^command-busy$/.test(failure.message) ? failure.message : 'config-unavailable';
      return error(res, ['config-conflict', 'config-state', 'command-busy'].includes(code) ? 409 : ['config-invalid', 'config-confirm'].includes(code) ? 400 : 502, code);
    } finally { pendingCommands.delete(machine.id); }
  }

  // Nivellement 4 points : GET géométrie + dernier résultat ; POST { point: 0..3, confirm } palpe un point.
  // Le 4e point clôt la passe : buse remontée, planéité enregistrée sur la machine. Un point = un envoi, jamais rejoué.
  async function handleTramming(req, res) {
    const match = new URL(req.url, origin).pathname.match(/^\/api\/machines\/([a-f0-9-]{36})\/tramming$/);
    const machine = store.state.machines.find(item => item.id === match?.[1]);
    if (!machine || (machine.kind ?? 'klipper') !== 'klipper') return error(res, 404, 'missing');
    if (req.method === 'GET') {
      try {
        const { available, reason, offset, points } = await tramming.geometry(machine);
        return answer(res, 200, { available, ...(reason ? { reason } : {}), ...(offset ? { offset, points } : {}), last: storedTramming(machine.bedLevel) });
      } catch { return error(res, 502, 'tramming-unavailable'); }
    }
    if (!requireJson(req, res)) return;
    if (!withinLimit('tramming:' + machine.id)) return error(res, 429, 'rate');
    let data; try { data = await readJson(req); } catch { return error(res, 400, 'tramming-invalid'); }
    const index = data.point;
    if (data.confirm !== true || !Number.isInteger(index) || index < 0 || index > 3) return error(res, 400, 'tramming-invalid');
    if (pendingCommands.has(machine.id) || pendingUploads.has(machine.id) || pendingEmergencies.has(machine.id)) return error(res, 409, 'command-busy');
    const emergencyGeneration = emergencyGenerations.get(machine.id) ?? 0;
    pendingCommands.add(machine.id);
    const canWrite = () => !res.destroyed && roleOf(sessions.get(session(req))) === 'admin' && store.state.machines.includes(machine) && !pendingEmergencies.has(machine.id) && (emergencyGenerations.get(machine.id) ?? 0) === emergencyGeneration;
    try {
      if (index === 0) trammingCycles.set(machine.id, []);
      const cycle = trammingCycles.get(machine.id) ?? [];
      if (cycle.length !== index) return error(res, 409, 'tramming-sequence');
      const measure = await tramming.measure(machine, index, canWrite);
      cycle.push(measure); trammingCycles.set(machine.id, cycle);
      diagnostics.record('tramming', 'point-' + (index + 1), machine.id);
      if (index < 3) return answer(res, 200, { measure });
      trammingCycles.delete(machine.id);
      try { await tramming.finish(machine); } catch { /* Mesures acquises ; la remontée de buse n'est pas renvoyée. */ }
      const result = trammingResult(cycle);
      if (result && store.state.machines.includes(machine)) {
        await persist({ ...store.state, machines: store.state.machines.map(item => item === machine ? { ...item, bedLevel: result } : item) });
      }
      return answer(res, 200, { measure, result });
    } catch (failure) {
      const code = /^tramming-|^command-busy$/.test(failure.message) ? failure.message : 'tramming-unavailable';
      if (code !== 'command-busy') trammingCycles.delete(machine.id);
      const status = ['tramming-state', 'command-busy'].includes(code) ? 409 : code === 'tramming-invalid' ? 400 : 502;
      return failure.nativeMessage ? answer(res, status, { error: code, nativeMessage: failure.nativeMessage }) : error(res, status, code);
    } finally { snapshot.forget(machine.id); pendingCommands.delete(machine.id); }
  }

  async function handleCommand(req, res) {
    const path = req.url;
    const activeSession = session(req);
    const viewer = sessions.get(activeSession);
    const command = path.match(/^\/api\/machines\/([a-f0-9-]{36})\/command$/);
    // MVP-04.6 : machine hors portée introuvable avant toute lecture du corps (même réponse qu'une machine absente).
    if (!store.state.machines.some(entry => entry.id === command[1] && sees(viewer, entry))) return error(res, 404, 'missing');
    if (!requireJson(req, res)) return;
    let data;
    try { data = await readJson(req); } catch { return error(res, 400, 'invalid'); }
    const action = data.action;
    if (!['start', 'pause', 'resume', 'stop', 'emergencyStop'].includes(action)) return error(res, 400, 'invalid');
    const machine = store.state.machines.find(({ id }) => id === command[1]);
    if (!machine || !connectorDefinition(machine.kind ?? 'klipper')?.commands || !sees(viewer, machine)) return error(res, 404, 'missing');
    if (!operates(viewer, machine, action === 'emergencyStop' ? 'emergency' : action === 'start' ? 'start' : 'job')) return error(res, 403, 'forbidden');
    if (!connectorDefinition(machine.kind ?? 'klipper').commandActions.includes(action)) return error(res, 400, 'command-unsupported');
    if (['stop', 'start', 'emergencyStop'].includes(action) && data.confirm !== true) return error(res, 400, 'invalid');
    const emergency = action === 'emergencyStop';
    if (pendingEmergencies.has(machine.id) || (!emergency && (pendingCommands.has(machine.id) || pendingUploads.has(machine.id)))) return error(res, 409, 'command-busy');
    if (emergency && !withinLimit('emergency:' + machine.id)) return error(res, 429, 'rate');
    if (emergency) emergencyGenerations.set(machine.id, (emergencyGenerations.get(machine.id) ?? 0) + 1);
    const lock = emergency ? pendingEmergencies : pendingCommands;
    const before = { pause: ['printing'], resume: ['paused'], stop: ['printing', 'paused'], start: ['ready', 'done'] }[action];
    const after = { pause: ['paused'], resume: ['printing'], stop: ['ready', 'done'], start: ['printing'] }[action];
    lock.add(machine.id);
    try {
      const connector = await connectors.get(machine.kind ?? 'klipper');
      if (action === 'emergencyStop') {
        // Admin/CSRF guards run before this handler. No state gate: emergencies also happen during preparation.
        // Exactly one write; all following calls are read-only. Network loss never triggers a resend.
        if (res.destroyed) return;
        if (!session(req)) return error(res, 401, 'sign-in');
        let result;
        try { result = await connector.emergencyStop(machine); }
        catch { result = { outcome: 'unknown' }; }
        if (result.outcome === 'accepted') {
          for (let attempt = 0; attempt < 4; attempt++) {
            try {
              const report = await connector.read(machine);
              if (report.issue === 'moonraker-shutdown') return answer(res, 200, { ...result, outcome: 'confirmed', status: report.status, issue: report.issue });
            } catch { /* Preserve the acknowledged result even when observation fails. */ }
            if (attempt < 3) await delay(350);
          }
        }
        return answer(res, 200, result);
      }
      const current = await readBeforeCommand(connector, machine);
      if (!before.includes(current.status) || (current.transitioning && action !== 'stop')) return error(res, 409, 'command-state');
      if (res.destroyed) return;
      if (!session(req)) return error(res, 401, 'sign-in');
      try {
        if (pendingEmergencies.has(machine.id)) return error(res, 409, 'command-busy');
        // Pause demandée ici : la pause observée ensuite n'est pas une « intervention requise » (MVP-08.1).
        if (action === 'pause') fabcorePauses.set(machine.id, Date.now());
        const prusa = machine.kind === 'prusalink';
        if (prusa && current.jobId === undefined) return error(res, 409, 'command-state');
        const accepted = prusa ? await connector.command(machine, action, current.jobId) : await connector.command(machine, action);
        if (!accepted) return error(res, 502, 'command-rejected');
        // OctoPrint peut rester plusieurs secondes en Pausing. Seules les lectures sont répétées.
        const attempts = machine.kind === 'octoprint' ? 18 : 4;
        const deadline = machine.kind === 'octoprint' ? Date.now() + 6000 : Infinity;
        for (let attempt = 0; attempt < attempts; attempt++) {
          const report = await connector.read(machine), status = report.status;
          if (prusa && report.jobId !== undefined && report.jobId !== current.jobId) break;
          if (prusa && action !== 'stop' && report.jobId === undefined) break;
          if ((after.includes(status) && !report.transitioning) || (machine.kind === 'longer-ray5' && action === 'stop' && status === 'error' && report.nativeState === 'Alarm' && report.spindle === 0 && report.feedRate === 0)) return answer(res, 200, { status });
          if (Date.now() + 350 >= deadline) break;
          if (attempt + 1 < attempts) await delay(350);
        }
      } catch (failure) {
        if (failure.message === 'bambu-authorization') return error(res, 403, 'bambu-authorization');
        /* The request may have reached the printer. Never retry it automatically. */
      }
      return error(res, 504, 'command-unconfirmed');
    } finally {
      snapshot.forget(machine.id);
      lock.delete(machine.id);
    }
  }

  async function handleControls(req, res) {
    const path = req.url;
    const activeSession = session(req);
    const viewer = sessions.get(activeSession);
    const controlsRoute = path.match(/^\/api\/machines\/([a-f0-9-]{36})\/controls$/);
    const machine = store.state.machines.find(entry => entry.id === controlsRoute[1]);
    if (!machine || !connectorDefinition(machine.kind ?? 'klipper')?.controls || !sees(viewer, machine)) return error(res, 404, 'missing');
    if (req.method === 'POST' && !operates(viewer, machine, 'controls')) return error(res, 403, 'forbidden');
    if (req.method === 'POST' && !requireJson(req, res)) return;
    let data;
    if (req.method === 'POST') { try { data = await readJson(req); } catch { return error(res, 400, 'invalid'); } }
    if (req.method === 'POST' && (pendingEmergencies.has(machine.id) || pendingCommands.has(machine.id) || pendingUploads.has(machine.id))) return error(res, 409, 'command-busy');
    if (req.method === 'POST') {
      const now = Date.now(), key = 'controls:' + machine.id;
      const recent = (terminalUse.get(key) ?? []).filter(at => now - at < minute);
      // CC2 (limite de débit du broker) et CC1 (une connexion SDCP par commande) : 2 s minimum entre deux contrôles.
      if (recent.length >= 30 || (recent.length && now - recent.at(-1) < (machine.kind?.startsWith('elegoo') ? 2000 : 500))) return error(res, 429, 'rate');
      terminalUse.set(key, [...recent, now]);
      pendingCommands.add(machine.id);
    }
    let attempted = false;
    try {
      const connector = await connectors.get(machine.kind ?? 'klipper');
      const status = (await readBeforeCommand(connector, machine)).status;
      if (req.method === 'POST' && !(machine.kind === 'longer-ray5' && ['reset','unlock','jog-cancel'].includes(data.action)) && !['ready', 'done', 'printing', 'paused'].includes(status)) return error(res, 409, 'command-state');
      const controls = await connector.control.read(machine);
      if (req.method === 'GET') return answer(res, 200, { ...controls, status });
      const command = validateControl(data, controls);
      if (!command) return error(res, 400, 'control-invalid');
      if (['move', 'home', 'zero', 'laser-pulse'].includes(command.action) && !['ready', 'done'].includes(status)) return error(res, 409, 'command-state');
      if (['printing', 'paused'].includes(status) && ['heat', 'fan', 'speed'].includes(command.action) && data.duringPrint !== true) return error(res, 409, 'control-confirm');
      if (res.destroyed) return;
      if (!session(req)) return error(res, 401, 'sign-in');
      if (pendingEmergencies.has(machine.id)) return error(res, 409, 'command-busy');
      attempted = true;
      const result = await connector.control.execute(machine, command, controls);
      diagnostics.record('controls', result.outcome, machine.id);
      return answer(res, result.outcome === 'rejected' ? 502 : 200, result.outcome === 'rejected' ? { error: 'command-rejected' } : result);
    } catch (failure) {
      if (failure.message === 'bambu-authorization') return error(res, 403, 'bambu-authorization');
      const heaterUnconfirmed = attempted && failure.message === 'heater-unconfirmed';
      diagnostics.record('controls', !attempted ? 'request-failed' : heaterUnconfirmed ? 'heater-unconfirmed' : failure.message === 'command-rejected' ? 'rejected' : 'unconfirmed', machine.id);
      return error(res, !attempted || failure.message === 'command-rejected' ? 502 : 504, !attempted ? 'controls-unavailable' : heaterUnconfirmed ? 'heater-unconfirmed' : failure.message === 'command-rejected' ? 'command-rejected' : 'command-unconfirmed');
    } finally { if (req.method === 'POST') pendingCommands.delete(machine.id); }
  }

  async function handleTerminal(req, res) {
    const path = req.url;
    const activeSession = session(req);
    const viewer = sessions.get(activeSession);
    const terminal = path.match(/^\/api\/machines\/([a-f0-9-]{36})\/gcode$/);
    if (!requireJson(req, res)) return;
    let data;
    try { data = await readJson(req); } catch { return error(res, 400, 'invalid'); }
    const script = typeof data.command === 'string' ? data.command.trim() : '';
    if (!/^[\x20-\x7E]{1,256}$/.test(script)) return error(res, 400, 'invalid');
    const machine = store.state.machines.find(({ id }) => id === terminal[1]);
    if (!machine || !connectorDefinition(machine.kind ?? 'klipper')?.terminal) return error(res, 404, 'missing');
    if (pendingEmergencies.has(machine.id) || pendingCommands.has(machine.id)) return error(res, 409, 'command-busy');
    const now = Date.now();
    const use = terminalUse.get(machine.id);
    const recent = (use ?? []).filter(time => now - time < minute);
    if (recent.length >= 30 || (recent.length && now - recent.at(-1) < 500)) return error(res, 429, 'rate');
    terminalUse.set(machine.id, [...recent, now]);
    pendingCommands.add(machine.id);
    try {
      const connector = await connectors.get(machine.kind ?? 'klipper');
      const { status } = await readBeforeCommand(connector, machine);
      if (status === 'offline') return error(res, 409, 'terminal-offline');
      if ((status === 'printing' || status === 'paused') && !harmlessGcode(script) && data.confirm !== true) {
        return error(res, 409, 'terminal-confirm');
      }
      if (res.destroyed) return;
      if (!session(req)) return error(res, 401, 'sign-in');
      try {
        if (pendingEmergencies.has(machine.id)) return error(res, 409, 'command-busy');
        const result = await connector.gcode(machine, script);
        diagnostics.record('terminal', result.outcome, machine.id);
        return answer(res, 200, result);
      } catch {
        /* La commande a pu atteindre la machine : ne jamais la renvoyer automatiquement. */
        diagnostics.record('terminal', 'unconfirmed', machine.id);
        return error(res, 504, 'command-unconfirmed');
      }
    } finally {
      pendingCommands.delete(machine.id);
    }
  }

  async function handleFiles(req, res) {
    const path = req.url;
    const activeSession = session(req);
    const viewer = sessions.get(activeSession);
    const fileRoute = path.match(/^\/api\/machines\/([a-f0-9-]{36})\/(files|file|print|transfer)(?:\?(.*))?$/);
    const [, id, route, query = ''] = fileRoute;
    const machine = store.state.machines.find(entry => entry.id === id);
    const definition = machine && connectorDefinition(machine.kind ?? 'klipper');
    if (!definition?.files || (route === 'print' && !definition.profile.fileStart) || !sees(viewer, machine)) return error(res, 404, 'missing');
    const files = (await connectors.get(machine.kind ?? 'klipper')).files;
    const validPath = fileValidator(machine.kind, definition);
    const params = new URLSearchParams(query);
    if (req.method === 'GET' && route === 'files') {
      try {
        const list = await files.list(machine);
        // MVP-09.4 : inventaire natif (ou copies FabCore) trié du plus récent, borné et signalé comme tel.
        return answer(res, 200, { files: list.sort((a, b) => (b.modified ?? 0) - (a.modified ?? 0)).slice(0, 300), limit: 300, ...(list.length > 300 ? { truncated: true } : {}) });
      } catch { return error(res, 502, 'files-unavailable'); }
    }
    if (req.method === 'GET' && route === 'file') {
      const target = validPath(params.get('path'));
      if (!target || (/\.(bgcode|bgc)$/i.test(target) && params.get('download') !== '1')) return error(res, 400, 'invalid');
      const controller = new AbortController();
      res.once('close', () => controller.abort());
      if (params.get('canvas') === '1') {
        if (machine.kind !== 'elegoo' || params.has('ams')) return error(res, 400, 'canvas-invalid');
        if (!operates(viewer, machine, 'start')) return error(res, 403, 'forbidden');
        try {
          const plan = await files.canvasPlan(machine, target);
          if (!session(req) || !operates(sessions.get(activeSession), machine, 'start')) return error(res, 403, 'forbidden');
          return answer(res, 200, plan);
        } catch (failure) {
          if (failure.message === 'missing') return error(res, 404, 'missing');
          return error(res, 400, 'canvas-invalid');
        }
      }
      if (params.get('ams') === '1') {
        if (machine.kind !== 'bambu' || !/\.3mf$/i.test(target)) return error(res, 400, 'ams-invalid');
        if (!operates(viewer, machine, 'start')) return error(res, 403, 'forbidden');
        try {
          const entry = await files.project(machine, target, controller.signal);
          const snapshot = await (await connectors.get('bambu')).read(machine);
          return answer(res, 200, p2sPlan(entry.name, entry.bytes, snapshot.filaments));
        } catch (failure) {
          return error(res, 400, ['project-multiple-plates', 'project-no-gcode', 'project-format'].includes(failure.message) ? failure.message : 'ams-invalid');
        }
      }
      let response;
      const download = params.get('download') === '1' ? files.downloadOriginal ?? files.download : files.download;
      try { response = await download.call(files, machine, target, controller.signal); } catch (failure) {
        return error(res, 502, ['project-multiple-plates', 'project-no-gcode', 'project-format'].includes(failure.message) ? failure.message : 'files-unavailable');
      }
      if (!response.ok || !response.body) {
        await response.body?.cancel();
        return response.status === 404 ? error(res, 404, 'missing') : error(res, 502, 'files-unavailable');
      }
      const length = Number(response.headers.get('content-length'));
      if (length > fileLimit) {
        await response.body.cancel();
        return error(res, 413, 'file-too-large');
      }
      const attachment = params.get('download') === '1';
      const filename = target.split('/').at(-1);
      res.writeHead(200, { 'Content-Type': attachment ? 'application/octet-stream' : 'text/plain; charset=utf-8',
        ...(attachment ? { 'Content-Disposition': "attachment; filename*=UTF-8''" + encodeURIComponent(filename).replace(/['()*]/g, char => '%' + char.charCodeAt(0).toString(16).toUpperCase()), 'Cache-Control': 'no-store' } : {}), ...(length > 0 ? { 'Content-Length': String(length) } : {}) });
      let sent = 0;
      try {
        for await (const chunk of response.body) {
          sent += chunk.length;
          if (sent > fileLimit) throw new Error('file too large');
          if (!res.write(chunk)) await once(res, 'drain');
        }
        return res.end();
      } catch { return res.destroy(); }
    }
    // Lancement : type `start` ; envoi, suppression, transfert : type `files`.
    if (!operates(viewer, machine, route === 'print' ? 'start' : 'files')) return error(res, 403, 'forbidden');
    if (req.headers.origin !== publicUrl.origin) return error(res, 403, 'origin');
    if (req.method === 'POST' && route === 'transfer') {
      if (!requireJson(req, res)) return;
      let data;
      try { data = await readJson(req); } catch { return error(res, 400, 'invalid'); }
      const sourcePath = validPath(data.path);
      // Opérateur : destination parmi ses machines attribuées (sinon traitée comme absente).
      const destination = store.state.machines.find(entry => entry.id === data.destination && operates(viewer, entry, 'files'));
      const definition = destination && connectorDefinition(destination.kind ?? 'klipper');
      const destinationPath = fileValidator(destination?.kind, definition);
      const name = data.name;
      if (!sourcePath || data.confirm !== true || !destination || destination.id === machine.id || !definition?.files ||
        (definition.fileFamily ?? 'fdm') !== (connectorDefinition(machine.kind ?? 'klipper').fileFamily ?? 'fdm') || !destinationPath(name) ||
        /\.(bgcode|bgc)$/i.test(sourcePath) !== /\.(bgcode|bgc)$/i.test(name) || name.includes('/') || /\.3mf$/i.test(sourcePath) !== /\.3mf$/i.test(name)) return error(res, 400, 'invalid');
      if ([machine.id, destination.id].some(id => pendingEmergencies.has(id) || pendingUploads.has(id) || pendingCommands.has(id))) return error(res, 409, 'upload-busy');
      pendingUploads.add(machine.id);
      pendingUploads.add(destination.id);
      const controller = new AbortController();
      res.once('close', () => controller.abort());
      try {
        const targetFiles = (await connectors.get(destination.kind ?? 'klipper')).files;
        if ((await targetFiles.list(destination)).some(entry => entry.path === name)) return error(res, 409, 'file-exists');
        const stored = await transferMachineFile({ machine, files }, { machine: destination, files: targetFiles }, sourcePath, name, controller.signal);
        diagnostics.record('files', 'transferred', destination.id);
        return answer(res, 201, { path: stored, destination: destination.id });
      } catch (failure) {
        const known = ['file-too-large', 'missing', 'files-unavailable', 'file-exists', 'file-quota', 'project-format', 'project-multiple-plates', 'project-no-gcode'];
        return error(res, failure.message === 'file-exists' ? 409 : failure.message === 'file-too-large' ? 413 : failure.message === 'missing' ? 404 : 502,
          known.includes(failure.message) ? failure.message : 'upload-failed');
      } finally {
        pendingUploads.delete(machine.id);
        pendingUploads.delete(destination.id);
      }
    }
    if (req.method === 'POST' && route === 'files') {
      const name = params.get('name');
      const size = Number(req.headers['content-length']);
      if (req.headers['content-type'] !== 'application/octet-stream' || !validPath(name) || name.includes('/')) return error(res, 400, 'invalid');
      if (!Number.isSafeInteger(size) || size < 1) return error(res, 411, 'invalid');
      if (size > (machine.kind === 'longer-ray5' ? 16 * 1024 * 1024 : fileLimit)) return error(res, 413, 'file-too-large');
      if (pendingEmergencies.has(machine.id) || pendingUploads.has(machine.id) || pendingCommands.has(machine.id)) return error(res, 409, 'upload-busy');
      pendingUploads.add(machine.id);
      try {
        const stored = await files.upload(machine, name, req, size);
        if (!stored) return error(res, 502, 'upload-rejected');
        diagnostics.record('files', 'uploaded', machine.id);
        return answer(res, 201, { path: stored });
      } catch (failure) {
        if (!res.headersSent) return error(res, 502, ['project-multiple-plates', 'project-no-gcode', 'project-format', 'file-exists', 'file-quota', 'upload-unknown'].includes(failure.message) ? failure.message : 'upload-failed');
        return res.destroy();
      } finally {
        pendingUploads.delete(machine.id);
      }
    }
    if (req.method === 'POST' && route === 'print') {
      if (!requireJson(req, res)) return;
      let data;
      try { data = await readJson(req); } catch { return error(res, 400, 'invalid'); }
      const target = validPath(data.path);
      if (!target || data.confirm !== true) return error(res, 400, 'invalid');
      const canvas = data.filamentMode === 'canvas';
      if (canvas && machine.kind !== 'elegoo') return error(res, 400, 'canvas-invalid');
      const ams = data.filamentMode === 'ams';
      if (ams && (machine.kind !== 'bambu' || !/\.3mf$/i.test(target))) return error(res, 400, 'ams-invalid');
      if (definition.externalFilament && !ams && !canvas && data.filamentMode !== 'external') return error(res, 400, 'filament-confirm');
      if (pendingEmergencies.has(machine.id) || pendingCommands.has(machine.id) || pendingUploads.has(machine.id)) return error(res, 409, 'command-busy');
      pendingCommands.add(machine.id);
      try {
        const connector = await connectors.get(machine.kind ?? 'klipper');
        if (!['ready', 'done'].includes((await readBeforeCommand(connector, machine)).status)) return error(res, 409, 'command-state');
        if (res.destroyed) return;
        if (!session(req)) return error(res, 401, 'sign-in');
        try {
          if (pendingEmergencies.has(machine.id)) return error(res, 409, 'command-busy');
          // Recheck permissions and state after 3MF preparation or CC2 inventory queries.
          const prepare = async entry => {
            const snapshot = await connector.read(machine);
            if (res.destroyed || !session(req) || !store.state.machines.includes(machine) ||
                !operates(sessions.get(activeSession), machine, 'start') || !['ready', 'done'].includes(snapshot.status)) throw new Error('command-state');
            if (ams) return p2sMapping(p2sPlan(entry.name, entry.bytes, snapshot.filaments), data.revision, data.slots);
          };
          let started;
          if (machine.kind === 'elegoo') {
            started = await files.start(machine, target, {
              beforeSend: prepare,
              ...(canvas ? { canvas: { revision: data.revision, slots: data.slots } } : {}),
            });
          } else if (machine.kind === 'bambu') started = await files.start(machine, target, prepare);
          else started = await files.start(machine, target);
          if (!started) return error(res, 502, 'command-rejected');
          diagnostics.record('files', 'print-started', machine.id);
          for (let attempt = 0; attempt < 6; attempt++) {
            const report = await connector.read(machine);
            if (report.status === 'printing' && !report.transitioning) return answer(res, 200, { status: 'printing' });
            if (attempt < 5) await delay(500);
          }
        } catch (failure) {
          if (failure.message === 'bambu-authorization') return error(res, 403, 'bambu-authorization');
          if (failure.message === 'command-state') return error(res, 409, 'command-state');
          if (failure.message === 'missing') return error(res, 404, 'missing');
          if (failure.message === 'files-unavailable') return error(res, 502, 'files-unavailable');
          if (['canvas-invalid', 'ams-invalid', 'project-format', 'project-no-gcode', 'project-multiple-plates'].includes(failure.message)) return error(res, 400, failure.message);
          /* La demande a pu atteindre la machine : ne jamais la renvoyer automatiquement. */
        }
        return error(res, 504, 'command-unconfirmed');
      } finally {
        snapshot.forget(machine.id);
        pendingCommands.delete(machine.id);
      }
    }
    return error(res, 404, 'missing');
  }

  // Repli des requêtes sans route : réponses historiques (405 après contrôle des droits, sinon 404).
  // Flux SSE (ADR 0004) : session obligatoire (garde du socle), reprise par Last-Event-ID, maintien toutes les
  // 15 s, fermeture à l'expiration ou à la révocation de la session ; quatre flux au plus par session.
  function handleEvents(req, res) {
    const key = session(req);
    const entry = key ? sessions.get(key) : null;
    if (!entry) return error(res, 401, 'sign-in');
    let existing = 0;
    events.close(subscriber => { if (subscriber.session === key) existing += 1; return false; });
    let excess = existing - 3;
    events.close(subscriber => subscriber.session === key && excess-- > 0);
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no', Connection: 'keep-alive' });
    res.write('retry: 3000\n\n');
    const subscriber = { session: key, viewer: { get role() { return roleOf(sessions.get(key)) ?? 'observer'; }, sees: machineId => sees(sessions.get(key), { id: machineId }) }, write: frame => res.write(frame), close: () => res.end() };
    const lastEventId = typeof req.headers['last-event-id'] === 'string' && req.headers['last-event-id'].length <= 64 ? req.headers['last-event-id'] : null;
    const unsubscribe = events.subscribe(subscriber, lastEventId);
    void fleetWatcher.tick();
    const heartbeat = setInterval(() => {
      if (!(sessions.get(key)?.expires > Date.now())) return res.end();
      res.write(': ping\n\n');
    }, eventHeartbeatMs);
    res.on('close', () => { clearInterval(heartbeat); unsubscribe(); });
  }

  async function handleFallback(req, res) {
    const path = req.url;
    const activeSession = session(req);
    const viewer = sessions.get(activeSession);
    if (['/api/notifications', '/api/notifications/test', '/api/discovery'].includes(path)) {
      if (!viewer) return error(res, 401, 'sign-in');
      if (roleOf(viewer) !== 'admin') return error(res, 403, 'forbidden');
      return error(res, 405, 'missing');
    }
    if (/^\/api\/machines\/([a-f0-9-]{36})\/(files|file|print|transfer)(?:\?(.*))?$/.test(path)) {
      if (!viewer) return error(res, 401, 'sign-in');
      return handleFiles(req, res);
    }
    return error(res, 404, 'missing');
  }
  // Services d'administration du parc, appelés par src/http/routes/machines.ts. Erreurs : HttpError (code stable).
  // `signal` est annulé quand le client ferme la requête ; `null` signifie alors qu'aucune réponse n'est due.
  const machineAdmin = {
    async write(action, data, { viewer, signal, stillSignedIn }) {
      const existing = store.state.machines.find((machine) => machine.id === data.id);
      if (existing && (pendingEmergencies.has(existing.id) || pendingCommands.has(existing.id))) throw new HttpError(409, 'command-busy');
      if (action === 'delete') {
        if (!existing) throw new HttpError(404, 'missing');
        const machines = store.state.machines.filter((machine) => machine !== existing);
        await persist({ ...store.state, machines, ...withoutMachine(store.state, existing.id) });
        snapshot.forget(existing.id);
        machineLogs.forget(existing.id);
        history.forget(existing.id);
        connectors.forget(existing.kind ?? 'klipper', existing.id, true);
        for (const stream of cameraStreams.values()) {
          if (stream.machineId === existing.id) stream.controller.abort();
        }
        return { status: 200, body: { id: existing.id } };
      }
      if ((action === 'edit' || data.id) && !existing) throw new HttpError(404, 'missing');
      const name = value(data, 'name', 80).trim();
      const kind = data.kind ?? 'klipper';
      if (existing && kind !== (existing.kind ?? 'klipper')) throw new HttpError(400, 'machine-invalid');
      const definition = connectorDefinition(kind);
      const connection = definition?.configure(data, existing);
      if (!name || !connection) throw new HttpError(400, 'machine-invalid');
      const machine = { id: existing?.id ?? randomUUID(), name, kind, ...connection, ...(existing?.manualSpool ? { manualSpool: existing.manualSpool } : {}), ...(existing?.bedLevel && existing.origin === connection.origin ? { bedLevel: existing.bedLevel } : {}) };
      if (kind === 'bambu' && store.state.machines.some(item => item.id !== machine.id && item.kind === 'bambu' && item.serial === machine.serial)) throw new HttpError(409, 'machine-duplicate');
      const testing = action === 'test';
      const pairing = action === 'pair';
      if (pairing) {
        if (kind !== 'xtool-m2') throw new HttpError(400, 'machine-invalid');
        if (xtoolPairings.has(machine.origin)) throw new HttpError(409, 'xtool-pairing-busy');
        if (store.state.machines.some(entry => entry.origin === machine.origin && entry.id !== existing?.id)) {
          throw new HttpError(409, 'machine-duplicate');
        }
        if (!existing && store.state.machines.length >= 8) throw new HttpError(409, 'machine-limit');
      }
      // Adresse déjà dans le parc : refus avant toute sonde, pour ne pas ouvrir une seconde session concurrente (CC2 : même identifiant MQTT).
      if (!existing && store.state.machines.some(entry => entry.origin === machine.origin)) throw new HttpError(409, 'machine-duplicate');
      const cc2TestKey = kind === 'elegoo' && !existing
        ? digest(JSON.stringify([machine.origin, machine.accessCode])).toString('hex')
        : null;
      const previousTest = cc2Tests.get(viewer);
      const verifiedCC2 = !testing && cc2TestKey && previousTest?.key === cc2TestKey && previousTest.expires > Date.now();
      if (verifiedCC2) {
        machine.serial = previousTest.serial;
      } else if (testing || definition.verify) {
        if (probes >= 2) throw new HttpError(429, 'probe-busy');
        probes++;
        if (pairing) xtoolPairings.add(machine.origin);
        try {
          const connector = await connectors.get(kind);
          if (signal.aborted) return null;
          const sameConnection = existing && existing.origin === machine.origin && existing.accessCode === machine.accessCode;
          const result = await connector.probe(machine, { signal, testing, sameConnection, pairing });
          if (signal.aborted) return null;
          if (pairing && !stillSignedIn()) throw new HttpError(401, 'sign-in');
          if (testing) {
            if (cc2TestKey) {
              cc2Tests.delete(viewer);
              if (result.ok && result.serial) {
                cc2Tests.set(viewer, { key: cc2TestKey, serial: result.serial, expires: Date.now() + 60_000 });
              }
            }
            return { status: 200, body: {
              ok: result.ok,
              issue: result.issue ?? (result.ok ? null : 'elegoo-report'),
              ...(result.ok && result.serial ? { serial: result.serial } : {})
            } };
          }
          if (!result.ok) throw new HttpError(422, result.issue ?? 'elegoo-info');
          machine.serial = result.serial;
          if (result.fingerprint) machine.fingerprint = result.fingerprint;
          if (pairing && result.pairingToken) machine.pairingToken = result.pairingToken;
          if (existing && !store.state.machines.includes(existing)) throw new HttpError(409, 'machine-changed');
        } finally {
          probes--;
          if (pairing) xtoolPairings.delete(machine.origin);
        }
      }
      if (store.state.machines.some((entry) => entry.id !== existing?.id &&
          (entry.origin === machine.origin || (machine.serial && entry.kind === kind && entry.serial === machine.serial)))) {
        throw new HttpError(409, 'machine-duplicate');
      }
      if (!existing && store.state.machines.length >= 8) throw new HttpError(409, 'machine-limit');
      const machines = existing ? store.state.machines.map((entry) => entry.id === machine.id ? machine : entry)
        : [...store.state.machines, machine];
      await persist({ ...store.state, machines });
      if (verifiedCC2) cc2Tests.delete(viewer);
      if (existing) {
        snapshot.forget(machine.id);
        connectors.forget(kind, machine.id, existing.origin !== machine.origin || existing.accessCode !== machine.accessCode);
        for (const stream of cameraStreams.values()) {
          if (stream.machineId === machine.id) stream.controller.abort();
        }
      }
      return { status: existing ? 200 : 201, body: { id: machine.id } };
    },
    networks: () => ({ networks: networks().map(({ cidr }) => cidr) }),
    async discover(data, signal) {
      const network = networks().find(({ cidr }) => cidr === data.network);
      if (!network) throw new HttpError(400, 'discovery-network');
      if (discoveryActive) throw new HttpError(429, 'discovery-busy');
      discoveryActive = true;
      try {
        const found = await scan(network, signal, { machines: store.state.machines, readRay5: async machine => (await connectors.get('longer-ray5')).read(machine) });
        if (signal.aborted) return null;
        return { devices: reconcileDiscovery(network, found, store.state.machines) };
      } finally {
        discoveryActive = false;
      }
    }
  };
  // Services des comptes, appelés par src/http/routes/accounts.ts. Erreurs : HttpError (code stable).
  const grant = (username, role) => ({ body: { authenticated: true, username, role }, cookie: newSession(username, role) });
  const accounts = {
    installed: accountService.installed,
    async enrollment(viewer, data) {
      const entry = sessions.get(viewer.session);
      // Session Pocket ID : 2FA possible si un compte local du même nom existe (mot de passe exigé pour l'activer).
      if (!entry || (entry.federated && !localAccount(entry.username)) || recovery || oidcOnly() || accountAuth.method(entry.username) !== 'password') {
        throw new HttpError(403, 'forbidden');
      }
      // Codes de récupération restants (`remaining`) présents seulement avec un 2FA personnel actif.
      const status = () => {
        const remaining = enrollment.remaining(entry.username);
        return { active: enrollment.active(entry.username), ...(remaining === null ? {} : { remaining }), ...(oidcLinked(entry.username) ? { oidc: true } : {}) };
      };
      if (data.action === 'status') return status();
      if (data.action === 'cancel') {
        enrollment.cancel(entry);
        return status();
      }
      if (!withinLimit('totp:' + entry.username)) throw new HttpError(429, 'rate');
      let recoveryCodes;
      if (['begin', 'replace', 'disable', 'codes'].includes(data.action)) {
        try { await accountService.authenticate({ username: entry.username, password: data.password }); }
        catch { throw new HttpError(403, 'credentials'); }
        if (sessions.get(viewer.session) !== entry || entry.expires <= Date.now()) throw new HttpError(401, 'sign-in');
        if (data.action === 'begin') return enrollment.begin(entry);
        if (data.action === 'replace') return enrollment.begin(entry, data.code ?? '');
        // Nouveaux codes de récupération : les anciens sont invalidés, les sessions ouvertes restent valides.
        if (data.action === 'codes') {
          const codes = await enrollment.regenerate(entry, data.code);
          return { ...status(), recoveryCodes: codes };
        }
        await enrollment.disable(entry, data.code);
        securityNotice(entry.username, 'totp-disabled');
      } else if (data.action === 'confirm') {
        recoveryCodes = await enrollment.confirm(entry, data.code);
      } else throw new HttpError(400, 'invalid');
      for (const [key, other] of sessions) {
        if (other !== entry && other.username === entry.username) {
          sessions.delete(key);
          stopCameraStreams(key);
        }
      }
      return { ...status(), ...(recoveryCodes ? { recoveryCodes } : {}) };
    },
    async checkSetup(data) {
      accountService.verifyActivation(data);
      const options = {
        ...(accountAuth.totp ? { totp: true } : {}),
        ...(accountAuth.oidc ? { requiresOidc: true } : {}),
      };
      const oidc = currentOidc();
      if (!secure || !oidc) return { ...options, oidc: 'disabled' };
      try {
        await oidc.check();
      } catch {
        accountService.verifyActivation(data);
        return { ...options, oidc: 'unavailable' };
      }
      accountService.verifyActivation(data);
      return { ...options, oidc: oidc.adminConfigured ? 'ready' : 'observer' };
    },
    async setup(data) {
      accountService.verifyActivation(data);
      const selected = data.authMode;
      if (selected !== undefined && !['local', 'hybrid', 'oidc'].includes(selected)) throw new HttpError(400, 'invalid');
      if (selected === 'oidc' || selected === 'hybrid') {
        const { oidc: status } = await accounts.checkSetup(data);
        if (status !== 'ready' && !(selected === 'hybrid' && status === 'observer')) throw new HttpError(503, 'oidc-unavailable');
      }
      const adminName = typeof data.username === 'string' ? data.username.trim() : '';
      const protectedAdmin = accountAuth.method(adminName);
      const oidc = currentOidc();
      if (accountAuth.oidc && (selected === 'local' || !secure || !oidc)) throw new HttpError(503, 'oidc-unavailable');
      if (protectedAdmin === 'oidc' && !oidc?.adminConfigured) throw new HttpError(503, 'oidc-unavailable');
      if (selected === 'oidc' && accountAuth.totp) throw new HttpError(400, 'invalid');
      const { username, role } = await accountService.setup(data, selected);
      if (directory) clearSetupToken(directory);
      if (selected === 'oidc' || protectedAdmin !== 'password' || recovery) return { body: { authenticated: false }, cookie: cookie('', 0) };
      return grant(username, role);
    },
    async login(data, activeSession) {
      if (oidcOnly()) throw new HttpError(403, 'oidc-required');
      const { username, role } = await accountService.authenticate(data);
      // Ne jamais accorder de session à partir du seul mot de passe d'un compte protégé.
      const verified = recovery
        ? role === 'admin' && accountAuth.recover(data.code)
        : enrollment.active(username)
          ? accountAuth.method(username) !== 'oidc' && await enrollment.verify(username, data.code)
          : accountAuth.verify(username, data.code);
      if (!verified) throw new HttpError(401, 'credentials');
      // Compte lié à Pocket ID sans 2FA : le mot de passe seul ne suffit pas (signalé après un mot de passe correct).
      if (!recovery && !enrollment.active(username) && accountAuth.method(username) === 'password' && oidcLinked(username)) {
        throw new HttpError(403, 'oidc-required');
      }
      if (activeSession) {
        sessions.delete(activeSession);
        stopCameraStreams(activeSession);
      }
      return grant(username, role);
    },
    logout(activeSession) {
      if (activeSession) {
        sessions.delete(activeSession);
        oidcTests.delete(activeSession);
        stopCameraStreams(activeSession);
      }
      return { body: { authenticated: false }, cookie: cookie('', 0) };
    },
    addObserver: data => accountService.addObserver(data),
    users: () => accountService.users(),
    // MVP-04.4 · lien rendu une fois ; e-mail envoyé si SMTP est configuré et l'adresse connue.
    invite: async data => issued(await accountService.invite(data), 'invite'),
    resetLink: async data => issued(await accountService.resetLink(data), 'reset'),
    cancelInvitation: data => accountService.cancelInvitation(data),
    inspectInvitation: data => accountService.inspectInvitation(data),
    acceptInvitation: async data => {
      const result = await accountService.acceptInvitation(data);
      // Mot de passe remplacé : les sessions locales ouvertes de ce compte sont fermées.
      if (result.kind === 'reset') {
        for (const [key, entry] of sessions) if (entry.username === result.username && !entry.federated) sessions.delete(key);
        securityNotice(result.username, 'password-changed');
      }
      return result;
    },
    setDisabled: async data => { const result = await accountService.setDisabled(data); securityNotice(result.username, result.disabled ? 'account-disabled' : 'account-enabled'); revokeCameraStreams(); events.close(subscriber => roleOf(sessions.get(subscriber.session)) === null); events.publish('fleet.changed', { machineId: null }); return result; },
    setPreferences: (viewer, data) => accountService.savePreferences(viewer.username, data),
    removeTotp: async data => { const result = await accountService.removeTotp(data); securityNotice(result.username, 'totp-removed'); return result; },
    setAccess: async data => { const result = await accountService.setAccess(data); revokeCameraStreams(); events.publish('fleet.changed', { machineId: null }); return result; },
    // MVP-04.2 : un groupe modifié ou supprimé change le parc visible des opérateurs concernés.
    groups: () => accountService.groups(),
    saveGroup: async data => { const result = await accountService.saveGroup(data); revokeCameraStreams(); events.publish('fleet.changed', { machineId: null }); return result; },
    deleteGroup: async data => { await accountService.deleteGroup(typeof data.id === 'string' ? data.id : ''); revokeCameraStreams(); events.publish('fleet.changed', { machineId: null }); return { deleted: true }; },
  };
  // Services des notifications, appelés par src/http/routes/notifications.ts.
  // Surveillance de ntfy (MVP-08.5) : vérification périodique et issue des envois réels ; panne signalée aux administrateurs.
  const ntfyOn = () => (store.state.notifications?.ntfy?.mode ?? 'off') !== 'off';
  const ntfyHealth = createNtfyHealth({ onChange: (state, issue) => {
    diagnostics.record('notifications', state === 'failing' ? 'ntfy-failing' : 'ntfy-recovered', null, issue ? { issue } : {});
    if (state === 'failing') void warnAdmins({ kind: 'ntfy-failing', link: new URL('/app#notifications', publicUrl).href });
  } });
  const observeNtfy = async (sending) => {
    let ok = false;
    try { ok = await sending() === true; } catch (failure) { ntfyHealth.observe(false, 'unreachable'); throw failure; }
    ntfyHealth.observe(ok, 'rejected');
    return ok;
  };
  let ntfyProbing = null;
  const probeNtfy = () => ntfyProbing ??= (async () => {
    try {
      const result = await ntfyProbe(store.state.notifications ?? {}, internalNtfy(directory));
      if (result) ntfyHealth.observe(result.ok, result.issue ?? 'unreachable');
    } catch { ntfyHealth.observe(false, 'unreachable'); }
    finally { ntfyProbing = null; }
  })();
  const ntfyTimers = [setTimeout(() => void probeNtfy(), 10_000), setInterval(() => void probeNtfy(), ntfyCheckMs)];
  for (const timer of ntfyTimers) timer.unref?.();
  // Langue des messages envoyés par l'atelier (MVP-08.6) : e-mails, ntfy et push ; français par défaut.
  const messageLang = () => messageLanguage(store.state.notifications?.language);
  const notificationService = createNotificationService({ store, persist, internal: () => internalNtfy(directory),
    send: (channel, config, internal) => {
      const { title, text } = renderMessage({ kind: 'test' }, messageLang(), { email: channel === 'smtp' });
      const send = () => notify(channel, config, internal, { title, message: text });
      return channel === 'ntfy' ? observeNtfy(send) : send();
    }, withinLimit });
  // Avis de sécurité (MVP-08.6) : envoyé au compte concerné s'il a une adresse et si SMTP est actif ; jamais bloquant.
  const securityNotice = (username, event) => {
    const settings = store.state.notifications ?? {};
    const email = store.state.accountEmails?.[username];
    if (!email || settings.smtp?.enabled !== true) return;
    const { title, text } = renderMessage({ kind: 'security', event, username, at: new Date(), link: new URL('/app', publicUrl).href }, messageLang(), { email: true });
    void Promise.resolve().then(() => notify('smtp', { ...settings, smtp: { ...settings.smtp, to: email } }, null, { title, message: text }))
      .then(sent => diagnostics.record('notifications', sent === true ? 'security-mail-sent' : 'security-mail-failed', null, { event }))
      .catch(() => diagnostics.record('notifications', 'security-mail-failed', null, { event }));
  };
  const notificationView = (view) => ({ ...view, status: { ntfy: ntfyHealth.status(ntfyOn()) } });
  // Service de lecture du parc, appelé par la route typée GET /api/machines.
  // Télémétrie d'une machine telle que servie par GET /api/machines (lecture directe ou instantané en cache).
  // Lecture directe (connecteurs `live`) bornée par machine (MVP-01.5) : une session bloquée ne retient pas le reste du parc.
  async function withinDeadline(reading) {
    let timer;
    const late = new Promise(resolve => { timer = setTimeout(() => resolve(unanswered()), readDeadlineMs); timer.unref?.(); });
    try { return await Promise.race([reading, late]); } finally { clearTimeout(timer); }
  }
  async function telemetryOf(machine) {
    if (machine.kind === 'bambu-cloud') return { status: 'offline', issue: 'cloud-removed', progress: 0, nozzle: null, bed: null, file: '' };
    try {
      const telemetry = (connectorDefinition(machine.kind ?? 'klipper')?.live ? await withinDeadline(connectors.read(machine.kind, machine)) : null) ?? snapshot(machine);
      if (!['connecting', 'ready', 'printing', 'paused', 'done', 'offline', 'error'].includes(telemetry?.status)) throw new Error('invalid-telemetry');
      try { await projectService.observeExecution(machine.id, telemetry); } catch { /* A planning storage failure must not hide machine telemetry. */ }
      return telemetry;
    } catch {
      // One failed connector must not hide the rest of the fleet.
      const unavailable = { status: 'offline', issue: 'connection', progress: 0, nozzle: null, bed: null, file: '' };
      try { await projectService.observeExecution(machine.id, unavailable); } catch { /* Keep existing machine supervision available. */ }
      return unavailable;
    }
  }
  // Une seule boucle de lecture pour tous les navigateurs abonnés ; arrêtée sans abonné (MIG-05).
  // Version installée et mise à jour disponible (cache 10 min) ; `versionFetch` remplaçable par les tests.
  const versionService = createVersionService({ root: fileURLToPath(new URL('..', import.meta.url)), ...(versionFetch ? { fetcher: versionFetch } : {}) });
  const fleetWatcher = createFleetWatcher({ hub: events, machines: () => store.state.machines, read: telemetryOf });
  // Centre de notifications (MVP-08.2) : historique des alertes, marque « lu » par compte, signal SSE.
  const alertFeed = createAlertFeed({ directory });
  // Historique (MVP-09.1) : fabrications et événements relevés par la boucle d'alertes, commandes envoyées tirées du journal d'audit.
  const history = createHistory({ directory });
  const historyCommand = (entry) => {
    if (!entry?.machine || entry.outcome !== 'ok') return;
    const machine = store.state.machines.find(item => item.id === entry.machine);
    if (!machine) return;
    const detail = entry.detail ?? '';
    if (entry.action === 'POST /api/machines/:id/command') {
      const action = /(?:^| )action=([A-Za-z]+)/.exec(detail)?.[1];
      if (action) history.command(machine, action, entry.actor);
    } else if (entry.action === 'POST /api/machines/:id/print') {
      history.command(machine, 'print', entry.actor, /(?:^| )path=(.+?)(?= [a-z]+=|$)/.exec(detail)?.[1] ?? null);
    }
  };
  // Bibliothèque de fichiers (MVP-09.2) : dépôt dans FabCore, envoi vers UNE machine, jamais de lancement.
  const library = createLibrary({ directory, fileLimit });
  const libraryWriter = (viewer) => {
    const entry = sessions.get(viewer.session), role = roleOf(entry);
    return role === 'admin' || (role === 'operator' && commandsOf(store.state, viewer.username).includes('files'));
  };
  const libraryList = (viewer) => ({ files: library.list(), limits: library.limits(), canUpload: libraryWriter(viewer) });
  // Slicer local facultatif (MVP-13b) : profils lus à la demande, seulement si le module est configuré.
  const slicerCatalog = slicer ? createSlicerCatalog(slicer.profiles) : null;
  const slicerInstalled = () => slicerCatalog?.available() === true;
  // Travaux de tranchage (MVP-13b.4) : processus isolé, un seul à la fois, dossier `slicer/` des données.
  const slicerJobs = slicer && directory ? createSliceJobs({
    runner: (slicer.runner ?? createSlicerRunner)({ command: slicer.command, directory: join(directory, 'slicer'), memoryLimitMb: slicer.memoryLimitMb, timeoutMs: slicer.timeoutMs }),
    catalog: slicerCatalog, profiles: slicer.profiles, library, directory: join(directory, 'slicer'),
    finished: job => diagnostics.record('files', job.state === 'done' ? 'slice-done' : job.state === 'cancelled' ? 'slice-cancelled' : 'slice-failed'),
  }) : null;
  const slicerService = {
    status: viewer => ({ installed: slicerInstalled(), canSlice: slicerInstalled() && slicerJobs !== null && libraryWriter(viewer), printers: slicerInstalled() ? slicerCatalog.printers() : [] }),
    options(_viewer, printer) {
      if (!slicerInstalled()) throw new HttpError(503, 'slicer-unavailable');
      const options = slicerCatalog.options(printer);
      if (!options) throw new HttpError(404, 'missing');
      return options;
    },
    job: () => ({ job: slicerJobs?.current() ?? null }),
    start(viewer, body) {
      if (!libraryWriter(viewer)) throw new HttpError(403, 'forbidden');
      if (!slicerInstalled() || !slicerJobs) throw new HttpError(503, 'slicer-unavailable');
      const { file, placement, ...settings } = body;
      const job = slicerJobs.start(file, settings, viewer.username, placement);
      diagnostics.record('files', 'slice-started');
      return job;
    },
    cancel(viewer) {
      if (!libraryWriter(viewer)) throw new HttpError(403, 'forbidden');
      if (!slicerJobs) throw new HttpError(404, 'missing');
      return slicerJobs.cancel(viewer.username, roleOf(sessions.get(viewer.session)) === 'admin');
    },
  };
  const libraryService = {
    list: viewer => libraryList(viewer),
    remove(viewer, id) {
      const file = library.get(id);
      if (!libraryWriter(viewer) || (roleOf(sessions.get(viewer.session)) !== 'admin' && file.uploadedBy !== viewer.username)) throw new HttpError(403, 'forbidden');
      try { library.remove(id); } catch (failure) { if (failure instanceof HttpError) throw failure; throw new HttpError(503, 'storage-unavailable'); }
      diagnostics.record('files', 'library-removed');
      return libraryList(viewer);
    },
    async send(viewer, id, body, signal) {
      const entry = sessions.get(viewer.session);
      const { file, stream } = library.open(id);
      // Opérateur : destination parmi ses machines avec le type « fichiers » (sinon traitée comme absente).
      const machine = store.state.machines.find(item => item.id === body.machine && operates(entry, item, 'files'));
      const definition = machine && connectorDefinition(machine.kind ?? 'klipper');
      if (!machine || !definition?.files) throw new HttpError(404, 'missing');
      const valid = fileValidator(machine.kind, definition);
      const name = body.name;
      if ((definition.fileFamily ?? 'fdm') !== file.family || !valid(name) || name.includes('/') ||
        /\.(bgcode|bgc)$/i.test(file.name) !== /\.(bgcode|bgc)$/i.test(name) || /\.3mf$/i.test(file.name) !== /\.3mf$/i.test(name)) throw new HttpError(400, 'invalid');
      if (file.size > (machine.kind === 'longer-ray5' ? 16 * 1024 * 1024 : fileLimit)) throw new HttpError(413, 'file-too-large');
      if (pendingEmergencies.has(machine.id) || pendingUploads.has(machine.id) || pendingCommands.has(machine.id)) throw new HttpError(409, 'upload-busy');
      pendingUploads.add(machine.id);
      const input = stream();
      try {
        const files = (await connectors.get(machine.kind ?? 'klipper')).files;
        if ((await files.list(machine)).some(item => item.path === name)) throw new HttpError(409, 'file-exists');
        signal.throwIfAborted();
        const stored = await files.upload(machine, name, input, file.size);
        if (!stored) throw new HttpError(502, 'upload-rejected');
        diagnostics.record('files', 'library-sent', machine.id);
        history.command(machine, 'send', viewer.username, stored);
        return { path: stored, destination: machine.id };
      } catch (failure) {
        if (failure instanceof HttpError) throw failure;
        const known = ['file-too-large', 'files-unavailable', 'file-exists', 'file-quota', 'project-format', 'project-multiple-plates', 'project-no-gcode', 'upload-unknown'];
        throw new HttpError(failure?.message === 'file-exists' ? 409 : failure?.message === 'file-too-large' ? 413 : 502, known.includes(failure?.message) ? failure.message : 'upload-failed');
      } finally {
        input.destroy();
        pendingUploads.delete(machine.id);
      }
    },
    async upload(req, res) {
      const viewer = sessions.get(session(req));
      if (!viewer || !libraryWriter({ session: session(req), username: viewer.username })) return error(res, 403, 'forbidden');
      if (req.headers.origin !== publicUrl.origin) return error(res, 403, 'origin');
      const params = new URL(req.url, 'http://fabcore.invalid').searchParams;
      const name = params.get('name'), family = params.get('family');
      req[auditBody] = { name: name ?? '' };
      if (req.headers['content-type'] !== 'application/octet-stream' || (family !== null && family !== 'fdm' && family !== 'laser')) return error(res, 415, 'invalid');
      try {
        const file = await library.add({ name, size: Number(req.headers['content-length']), ...(family ? { family } : {}), uploadedBy: viewer.username }, req);
        diagnostics.record('files', 'library-added');
        return answer(res, 201, file);
      } catch (failure) {
        if (!res.headersSent) { req.resume(); return error(res, failure?.statusCode ?? 502, failure instanceof HttpError || failure?.statusCode ? failure.message : 'upload-failed'); }
        return res.destroy();
      }
    },
    async download(req, res) {
      if (!session(req) || roleOf(sessions.get(session(req))) === null) return error(res, 401, 'sign-in');
      const id = req.url.match(/^\/api\/library\/([a-f0-9-]{36})$/)?.[1];
      let opened;
      try { opened = library.open(id ?? ''); } catch { return error(res, 404, 'missing'); }
      const { file, stream } = opened;
      res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': String(file.size), 'Cache-Control': 'no-store',
        'Content-Disposition': "attachment; filename*=UTF-8''" + encodeURIComponent(file.name).replace(/['()*]/g, char => '%' + char.charCodeAt(0).toString(16).toUpperCase()) });
      const input = stream();
      res.once('close', () => input.destroy());
      input.on('error', () => res.destroy());
      input.pipe(res);
    },
  };
  // Même visibilité que les alertes : l'administrateur voit aussi les machines supprimées.
  const historyScope = (viewer) => {
    const entry = sessions.get(viewer.session);
    if (roleOf(entry) === 'admin') return null;
    if (roleOf(entry) === null) return new Set();
    return new Set(store.state.machines.filter(machine => canSee(actorOf(entry), store.state, machine.id)).map(machine => machine.id));
  };
  // Alertes automatiques (MVP-08.1) : boucle permanente, navigateur fermé compris ; canaux ntfy/SMTP configurés.
  // Une alerte n'est montrée qu'aux comptes qui voient sa machine ; une machine supprimée reste visible des administrateurs.
  const alertsFor = (viewer) => {
    const entry = sessions.get(viewer.session);
    return alertFeed.list(viewer.username, machineId => visibleAlert(entry, machineId));
  };
  const fabcorePauses = new Map();
  const visibleAlert = (entry, machineId) => roleOf(entry) === 'admin' || (roleOf(entry) !== null && store.state.machines.some(machine => machine.id === machineId) && canSee(actorOf(entry), store.state, machineId));
  // Réglages d'alertes (MVP-08.3) : fichiers du dossier de données ; une écriture impossible n'est jamais annoncée réussie.
  const saveAlertSetting = (write) => { try { write(); } catch { throw new HttpError(503, 'storage-unavailable'); } };
  // Notifications push (MVP-08.4) : appareils abonnés par compte ; l'alerte suit les droits et les préférences du compte.
  const webPush = createWebPush({ directory, subject: publicUrl.protocol === 'https:' ? publicUrl.origin : 'mailto:fabcore@localhost', ...(pushFetch ? { fetch: pushFetch } : {}) });
  const pushOwner = (viewer) => {
    const entry = sessions.get(viewer.session);
    return entry?.federated ? { username: viewer.username, federated: true, role: viewer.role } : { username: viewer.username };
  };
  const pushRole = (owner) => owner.federated ? (accountService.disabled(owner.username) ? null : owner.role ?? null) : accountService.localRole(owner.username);
  // Avertissement des administrateurs (panne ntfy) : par e-mail si SMTP est actif, et sur leurs appareils push.
  const warnAdmins = async (template) => {
    const settings = store.state.notifications ?? {};
    const short = renderMessage(template, messageLang()), long = renderMessage(template, messageLang(), { email: true });
    const tasks = webPush.owners().filter(owner => pushRole(owner) === 'admin')
      .map(owner => webPush.send(owner.username, { title: short.title, body: short.text, url: '/app#notifications', tag: 'ntfy' }, 'high'));
    if (settings.smtp?.enabled === true) tasks.push(notify('smtp', settings, null, { title: long.title, message: long.text }));
    await Promise.allSettled(tasks);
  };
  const pushReaches = (owner, alert) => {
    const role = pushRole(owner);
    if (!role || !alertFeed.shows(owner.username, alert)) return false;
    return role === 'admin' || (store.state.machines.some(machine => machine.id === alert.machineId) && canSee({ username: owner.username, role }, store.state, alert.machineId));
  };
  const alerts = createAlertMonitor({
    machines: () => store.state.machines.filter(machine => machine.kind !== 'bambu-cloud'),
    read: telemetryOf,
    intervalMs: alertIntervalMs,
    // Température anormale (MVP-08.1) : chauffes et consignes de l'écran Contrôles, lues une fois par minute en impression.
    async heaters(machine) {
      const connector = await connectors.get(machine.kind ?? 'klipper');
      if (!connector?.control?.read) return null;
      const controls = await connector.control.read(machine);
      return Array.isArray(controls?.heaters) ? controls.heaters.map(({ id, current, target }) => ({ id: String(id), current, target })) : null;
    },
    pausedByFabCore: id => Date.now() - (fabcorePauses.get(id) ?? 0) < 2 * 60_000,
    observe: (machine, previous, status, raw) => history.observe(machine, previous, status, raw),
    async deliver(alert) {
      const short = renderMessage({ kind: 'alert', alert }, messageLang());
      const long = renderMessage({ kind: 'alert', alert, link: new URL('/app#machine/' + alert.machineId, publicUrl).href }, messageLang(), { email: true });
      const settings = store.state.notifications ?? {};
      const configuredNtfy = (settings.ntfy?.mode ?? 'off') !== 'off', configuredSmtp = settings.smtp?.enabled === true;
      const owners = webPush.owners();
      if (!configuredNtfy && !configuredSmtp && !owners.length) return null;
      // Réglages d'envoi (MVP-08.3) : type et machine retenus par canal ; push : droits et préférences de chaque compte.
      const useNtfy = configuredNtfy && alertFeed.routes('ntfy', alert), useSmtp = configuredSmtp && alertFeed.routes('smtp', alert);
      const pushTargets = owners.filter(owner => pushReaches(owner, alert));
      if (!useNtfy && !useSmtp && !pushTargets.length) return 'muted';
      const urgency = ['job-error', 'machine-offline', 'temperature-abnormal', 'intervention-required'].includes(alert.kind) ? 'high' : 'normal';
      const push = async () => {
        if (!pushTargets.length) return false;
        const results = await Promise.all(pushTargets.map(owner => webPush.send(owner.username, { title: short.title, body: short.text, url: '/app#machine/' + alert.machineId, tag: alert.kind + ':' + alert.machineId }, urgency)));
        return results.some(result => result.sent > 0);
      };
      const channel = async (name, enabled) => {
        if (!enabled) return false;
        const { title, text } = name === 'smtp' ? long : short;
        const send = () => notify(name, settings, internalNtfy(directory), { title, message: text });
        try { return name === 'ntfy' ? await observeNtfy(send) : await send() === true; } catch { return false; }
      };
      const [ntfy, smtp, pushed] = await Promise.all([channel('ntfy', useNtfy), channel('smtp', useSmtp), push().catch(() => false)]);
      return { ntfy, smtp, push: pushed };
    },
    record: (code, alert, delivery) => {
      diagnostics.record('alerts', code, alert.machineId, { kind: alert.kind });
      history.alert(alert);
      const channels = delivery ? ['ntfy', 'smtp', 'push'].filter(channel => delivery[channel]) : [];
      alertFeed.record(alert, code === 'alert-sent' ? 'sent' : code === 'alert-failed' ? 'failed' : code === 'alert-muted' ? 'muted' : 'unrouted', channels);
      events.publish('alert.created', { machineId: alert.machineId });
    },
  });
  async function listFleet(activeSession) {
    const entry = sessions.get(activeSession);
    const machines = await Promise.all(store.state.machines.filter(machine => sees(entry, machine)).map(async (machine) => {
      const definition = connectorDefinition(machine.kind ?? 'klipper');
      const telemetry = await telemetryOf(machine);
      if (!store.state.machines.includes(machine)) return null;
      diagnostics.status(machine.id, telemetry);
      return {
        id: machine.id, name: machine.name, origin: machine.origin, kind: machine.kind ?? 'klipper', serial: machine.serial,
        model: definition?.model ?? (machine.kind === 'bambu-cloud' ? removedCloud.model : connectorCatalog.klipper.model),
        cameraOpen: [...cameraStreams.values()].some(stream => stream.machineId === machine.id && [...stream.viewers.values()].some(({ owner }) => owner === activeSession)),
        ...telemetry,
        capabilities: machine.kind === 'bambu-cloud' ? removedCloud : machine.kind === 'longer-ray5' && machine.transport === 'esp3d'
          ? { ...connectorCatalog[machine.kind], controls: false, commands: false, commandActions: [], terminal: false }
          : connectorCatalog[machine.kind ?? 'klipper'],
        ...(definition?.camera && !watches(entry, machine) ? { cameraDenied: true } : {}),
        ...(machine.transport ? { transport: machine.transport } : {}),
        ...(machine.kind === 'longer-ray5' ? { httpPort: machine.httpPort, wsPort: machine.wsPort } : {}),
        // MVP-06.1 : début de la fabrication en cours tel que FabCore l'a observé (historique), pour la durée écoulée.
        ...(['printing', 'paused'].includes(telemetry.status) && history.current(machine.id) ? { job: history.current(machine.id) } : {}),
        manualSpool: supportsManualSpool(machine.kind ?? 'klipper') ? manualSpool(machine.manualSpool) : null,
        ...((machine.kind ?? 'klipper') === 'klipper' && storedTramming(machine.bedLevel) ? { bedLevel: storedTramming(machine.bedLevel) } : {})
      };
    }));
    return machines.filter(Boolean);
  }
  // Socle HTTP (MIG-03) : Fastify route toutes les requêtes ; services et gestionnaires ci-dessus.
  async function issued({ token, username, email, expires }, kind) {
    const link = new URL('/app#' + (kind === 'invite' ? 'invite' : 'reset') + '=' + token, publicUrl).href;
    const settings = store.state.notifications ?? {};
    let emailed = false;
    if (email && settings.smtp?.enabled) {
      const { title, text: message } = renderMessage({ kind: kind === 'invite' ? 'invite' : 'reset', username, link }, messageLang(), { email: true });
      try { emailed = await notify('smtp', { ...settings, smtp: { ...settings.smtp, to: email } }, internalNtfy(directory), { title, message }) === true; } catch { emailed = false; }
    }
    return { username, expires, link, emailed };
  }
  const viewerOf = (req) => {
    const key = session(req);
    const entry = key ? sessions.get(key) : null;
    const role = roleOf(entry);
    return entry && role ? { session: key, username: entry.username, role } : null;
  };
  const projectService = createProjectService({ store, persist, readMachine: machine => connectors.read(machine.kind ?? 'klipper', machine), changed: () => events.publish('projects.changed', {}) });
  // MVP-04.3 · assistant Pocket ID : réglages (variables FABCORE_OIDC_* prioritaires), essai, mode, association de l'administrateur.
  const testAge = 10 * minute;
  function oidcView(viewer) {
    const stored = store.state.oidcSettings, current = currentOidc(), link = store.state.oidcAdmin;
    const test = oidcTests.get(viewer.session);
    const env = Boolean(envOidc);
    return {
      source: env ? 'env' : stored ? 'stored' : 'none', secure, redirectUri: oidcRedirect(origin),
      issuer: (env ? current?.issuer : stored?.issuer) ?? null, clientId: env ? null : stored?.clientId ?? null, secretSet: env || Boolean(stored),
      adminGroup: env ? null : stored?.adminGroup ?? null, operatorGroup: env ? null : stored?.operatorGroup ?? null, observerGroup: env ? null : stored?.observerGroup ?? null,
      active: Boolean(secure && current), mode: mode(), adminLinked: Boolean(link && current && link.issuer === current.issuer),
      test: test && Date.now() - test.at < testAge ? { username: test.username, role: test.role, groups: test.groups, at: test.at,
        linkedAdmin: Boolean(link && link.issuer === test.issuer && link.subject === test.subject) } : null,
    };
  }
  function oidcCandidate(data) {
    if (envOidc) throw new HttpError(409, 'oidc-env');
    if (!secure) throw new HttpError(409, 'https-required');
    const candidate = oidcSettings.candidate(data);
    try { validOidcSettings(origin, candidate); } catch { throw new HttpError(400, 'invalid'); }
    return candidate;
  }
  async function oidcReachable(client) {
    try { await client.check(); return true; } catch { return false; }
  }
  const oidcAssistant = {
    view: viewer => oidcView(viewer),
    async check(data) {
      const client = createOidcClient(origin, oidcCandidate(data), oidcFetch);
      return { status: await oidcReachable(client) ? 'ready' : 'unavailable' };
    },
    async save(data, viewer) {
      const candidate = oidcCandidate(data);
      // Connexion Pocket ID déjà active : on n'enregistre que des réglages joignables, pour ne pas couper l'accès.
      if (mode() !== 'local' && !await oidcReachable(createOidcClient(origin, candidate, oidcFetch))) throw new HttpError(503, 'oidc-unavailable');
      // Le mode courant est figé avant d'enregistrer : de nouveaux réglages n'activent jamais Pocket ID d'eux-mêmes.
      if (!store.state.authMode) await persist({ ...store.state, authMode: mode() });
      await oidcSettings.save(candidate);
      return oidcView(viewer);
    },
    async mode(data, viewer) {
      const selected = data.mode;
      if (!['local', 'hybrid', 'oidc'].includes(selected)) throw new HttpError(400, 'invalid');
      if (selected === 'local' && accountAuth.oidc) throw new HttpError(409, 'oidc-required');
      if (selected !== 'local') {
        const current = currentOidc();
        if (!secure || !current || !await oidcReachable(current)) throw new HttpError(503, 'oidc-unavailable');
        if (selected === 'oidc' && accountAuth.totp) throw new HttpError(400, 'invalid');
        // Pocket ID seul : l'administrateur doit avoir prouvé qu'il entre encore (essai récent en administrateur).
        const test = oidcTests.get(viewer.session), link = store.state.oidcAdmin;
        const admin = test && Date.now() - test.at < testAge && test.issuer === current.issuer &&
          (test.role === 'admin' || (link && link.issuer === test.issuer && link.subject === test.subject));
        if (selected === 'oidc' && !admin) throw new HttpError(409, 'oidc-admin-untested');
      }
      await persist({ ...store.state, authMode: selected });
      return oidcView(viewer);
    },
    async linkAdmin(data, viewer) {
      if (data.link === false) {
        const { oidcAdmin: _removed, ...rest } = store.state;
        if (mode() === 'oidc' && !oidcView(viewer).adminGroup && !envOidc) throw new HttpError(409, 'oidc-admin-untested');
        await persist(rest);
        return oidcView(viewer);
      }
      const test = oidcTests.get(viewer.session), current = currentOidc();
      if (data.link !== true || !test || Date.now() - test.at >= testAge || !current || test.issuer !== current.issuer) throw new HttpError(409, 'oidc-admin-untested');
      await persist({ ...store.state, oidcAdmin: { issuer: test.issuer, subject: test.subject } });
      return oidcView(viewer);
    },
  };
  const http = createHttpApp({ allowedHost, origin: publicUrl.origin, limit: withinLimit, viewer: viewerOf, onFailure: () => diagnostics.record('server', 'request-failed'), fallback: handleFallback, audit: entry => historyCommand(audit.record(entry)) }, migratedRoutes({
    accounts,
    projects: { ...projectService, scopeOf: viewer => { const entry = sessions.get(viewer.session); return roleOf(entry) === null ? new Set() : machineScope(actorOf(entry), store.state); } },
    session: { installed: () => Boolean(store.state.admin), oidcEnabled, oidcOnly,
      secondFactor: () => recovery ? 'recovery' : accountAuth.totp || enrollment.any() ? 'totp' : undefined, viewer: viewerOf,
      commands: username => commandsOf(store.state, username), theme: username => accountService.preferences(username).theme },
    diagnostics: { view: () => diagnostics.view(), fleet: () => store.state.machines.map(({ id, name }) => ({ id, name })) },
    audit: { read: query => audit.read(query) },
    history: { read: (viewer, query) => history.read({ ...query, scope: historyScope(viewer) }) },
    library: libraryService,
    slicer: slicerService,
    alerts: {
      list: viewer => alertsFor(viewer),
      markRead: (viewer, upTo) => { alertFeed.markRead(viewer.username, upTo); return alertsFor(viewer); },
      setPreferences: (viewer, filter) => {
        const entry = sessions.get(viewer.session);
        // Couper une machine invisible n'a pas de sens : refusé plutôt qu'ignoré.
        if (!filter.muted.every(id => visibleAlert(entry, id) && store.state.machines.some(machine => machine.id === id))) throw new HttpError(400, 'invalid');
        saveAlertSetting(() => alertFeed.setPreferences(viewer.username, { kinds: alertKinds.filter(kind => filter.kinds.includes(kind)), muted: [...new Set(filter.muted)] }));
        return alertsFor(viewer);
      },
      routing: () => alertFeed.routing(),
      push: {
        status: (viewer) => { try { webPush.refresh(pushOwner(viewer)); } catch { /* relu à la prochaine visite */ } return { publicKey: webPush.publicKey(), devices: webPush.devices(viewer.username) }; },
        subscribe: (viewer, input) => {
          const subscription = pushSubscription(input);
          if (!subscription) throw new HttpError(400, 'invalid');
          let devices;
          saveAlertSetting(() => { devices = webPush.subscribe(pushOwner(viewer), subscription); });
          return { publicKey: webPush.publicKey(), devices };
        },
        unsubscribe: (viewer, removal) => {
          if (!removal.endpoint && !removal.id) throw new HttpError(400, 'invalid');
          let devices;
          saveAlertSetting(() => { devices = webPush.unsubscribe(viewer.username, removal); });
          return { publicKey: webPush.publicKey(), devices };
        },
        test: (viewer) => { const { title, text } = renderMessage({ kind: 'push-test' }, messageLang()); return webPush.send(viewer.username, { title, body: text, url: '/app#alerts', tag: 'test' }); },
      },
      setRouting: (routing) => {
        const clean = channel => ({ kinds: alertKinds.filter(kind => routing[channel].kinds.includes(kind)), muted: [...new Set(routing[channel].muted)] });
        if (![...routing.ntfy.muted, ...routing.smtp.muted].every(id => store.state.machines.some(machine => machine.id === id))) throw new HttpError(400, 'invalid');
        saveAlertSetting(() => alertFeed.setRouting({ ntfy: clean('ntfy'), smtp: clean('smtp') }));
        return alertFeed.routing();
      },
    },
    health: { storage: async () => { await store.check?.(); }, uptimeSeconds: () => process.uptime() },
    fleet: { list: viewer => listFleet(viewer.session) },
    machines: {
      write: (action, data, { viewer, signal, stillSignedIn }) => machineAdmin.write(action, data, { viewer: sessions.get(viewer.session), signal, stillSignedIn }),
      spool: (id, data) => metadata.setManualSpool(id, data),
      networks: () => machineAdmin.networks(),
      catalog: () => ({ connectors: manifests.map(({ id: kind, model, form, port, credentialsRequired: required, profile, capabilities: caps }) => ({
        kind, model, form, port, required, manufacturer: profile.manufacturer, protocol: profile.protocol, authentication: profile.authentication,
        discovery: profile.discovery, maturity: profile.maturity, family: caps.fileFamily,
        capabilities: { camera: caps.camera, commands: caps.commands, files: caps.files, controls: caps.controls, temperatures: caps.temperatures, terminal: caps.terminal, filaments: caps.filaments } })) }),
      discover: (data, signal) => machineAdmin.discover(data, signal)
    },
    notifications: {
      view: () => notificationView(notificationService.view()),
      test: data => notificationService.test(data),
      async save(data) {
        const before = JSON.stringify(store.state.notifications?.ntfy ?? null);
        const next = await notificationService.save(data);
        if (JSON.stringify(store.state.notifications?.ntfy ?? null) !== before) ntfyHealth.reset();
        return notificationView(next);
      },
      async check() {
        if (!withinLimit('/api/notifications/check')) throw new HttpError(429, 'rate');
        await probeNtfy();
        return notificationView(notificationService.view());
      },
    },
    oidcSettings: oidcAssistant,
    logs: {
      machine: id => store.state.machines.find(item => item.id === id) ?? null,
      machineLog: id => machineLogs.read(id)
    },
    events: { stream: handleEvents },
    version: { status: () => versionService.status() },
    operations: { klipperConfig: handleKlipperConfig, tramming: handleTramming, camera: handleCamera, command: handleCommand, controls: handleControls, terminal: handleTerminal, files: handleFiles },
    pages: { asset: handleAsset, oidc: handleOidc }
  }));
  const server = createServer({ requestTimeout: 10_000, headersTimeout: 5_000 }, (req, res) => http.dispatch(req, res));
  server.on('close', () => { slicerJobs?.stop(); for (const timer of ntfyTimers) clearTimeout(timer); fleetWatcher.stop(); alerts.stop(); events.close(() => true); connectors.close(); void http.close(); });
  return { server, token };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const host = process.env.FABCORE_HOST || '127.0.0.1';
  const port = Number(process.env.FABCORE_PORT || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('FABCORE_PORT invalide.');
  const origin = new URL(process.env.FABCORE_ORIGIN || `http://127.0.0.1:${port}`);
  if (origin.protocol !== 'https:' && (
    !['127.0.0.1', '::1'].includes(host) || !['127.0.0.1', '[::1]', 'localhost'].includes(origin.hostname)
  )) throw new Error('Une écoute réseau requiert FABCORE_ORIGIN en HTTPS et un reverse proxy.');
  const logLevel = process.env.FABCORE_LOG_LEVEL || 'debug';
  if (!['debug', 'info', 'warn', 'error'].includes(logLevel)) throw new Error('FABCORE_LOG_LEVEL invalide (debug, info, warn, error).');
  const directory = resolve(process.env.FABCORE_DATA || '.fabcore');
  // PostgreSQL si FABCORE_DATABASE_URL est défini (environnement ou fichier FABCORE_CONFIG, MIG-04), sinon state.json.
  // L'URL n'est jamais journalisée.
  const { loadDatabaseConfig } = await import('../src/config/database.ts');
  let store, database;
  try { database = loadDatabaseConfig(process.env); }
  catch (failure) {
    console.error(`FabCore · configuration invalide (${failure.message}) : vérifier ${failure.variable ?? 'la configuration'}.`);
    process.exit(1);
  }
  if (database) {
    const { openPostgresStore } = await import('../src/persistence/postgres-store.ts');
    try { store = await openPostgresStore({ config: database, directory }); }
    catch (failure) {
      const help = { 'database-import-required': 'base vide alors que state.json existe : lancer fabcore import (simulation), puis fabcore import --apply.', 'database-in-use': 'une autre instance FabCore utilise déjà cette base.', 'database-version': 'PostgreSQL 16 minimum requis.', 'config-ca-unreadable': 'certificat FABCORE_DATABASE_CA_FILE illisible.', 'database-newer-than-code': `base migrée par une version plus récente de FabCore (${failure.message.split(':')[1]}) : revenir à cette version (fabcore update) ou restaurer la sauvegarde d’avant la mise à jour (fabcore rollback, fabcore restore).` };
      console.error(`FabCore · stockage PostgreSQL indisponible : ${help[failure.message.split(':')[0]] ?? failure.message.split('\n')[0]}`);
      process.exit(1);
    }
  }
  // Slicer local facultatif (MVP-13b) : absent sans FABCORE_SLICER_COMMAND.
  const { loadSlicerConfig } = await import('../src/config/slicer.ts');
  let slicer;
  try { slicer = loadSlicerConfig(process.env); }
  catch (failure) {
    console.error(`FabCore · configuration du slicer invalide (${failure.message}) : vérifier ${failure.variable ?? 'la configuration'}.`);
    process.exit(1);
  }
  const accountAuth = loadAccountAuth(process.env.FABCORE_ACCOUNT_AUTH_FILE, process.env.FABCORE_RECOVERY_CODE);
  const recovery = accountAuth.recovery;
  if (recovery) console.warn('FabCore · récupération locale active. Retirez FABCORE_RECOVERY_CODE après intervention.');
  const { server, token } = createFabCore({ directory, ...(store ? { store } : {}), origin,
    oidc: recovery ? null : createOidc(origin), accountAuth, logLevel, slicer });
  if (store) server.on('close', () => { void store.close(); });
  server.listen(port, host, () => {
    console.log(`FabCore · ${origin.origin}`);
    if (token && process.env.FABCORE_HIDE_SETUP_TOKEN !== '1') console.log(`Jeton d’activation (15 min, usage unique) : ${token}`);
  });
}
