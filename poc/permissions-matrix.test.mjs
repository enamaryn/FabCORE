// MVP-04.6 · matrice des permissions contre le vrai serveur : chaque route de l'OpenAPI, sans session, en observateur
// et en opérateur (machine attribuée ou non) ; filtrage des lectures (parc, projets, production) ; coupure des flux
// caméra au retrait d'un droit ou à la désactivation. Une nouvelle route doit entrer dans une liste ci-dessous.
import test from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { createFabCore } from './server.mjs';

// Routes joignables sans session (connexion, installation, invitation, santé, Pocket ID).
const anonymous = new Set(['GET /api/session', 'GET /api/health', 'POST /api/login', 'POST /api/setup', 'POST /api/setup/check',
  'POST /api/invitations/check', 'POST /api/invitations/accept', 'GET /api/oidc/start', 'GET /api/oidc/test', 'GET /api/oidc/callback']);
// Lectures et actions personnelles permises à tout compte connecté.
const everyone = new Set(['GET /api/machines', 'GET /api/events', 'GET /api/version', 'GET /api/projects', 'GET /api/production',
  'POST /api/account/totp', 'POST /api/account/preferences', 'POST /api/logout', 'GET /api/alerts', 'GET /api/history', 'GET /api/library', 'GET /api/library/{id}', 'GET /api/slicer', 'GET /api/slicer/options', 'GET /api/slicer/job', 'POST /api/alerts/read', 'POST /api/alerts/preferences',
  'GET /api/push', 'POST /api/push/subscribe', 'POST /api/push/unsubscribe', 'POST /api/push/test']);
// Lectures d'une machine visible (observateur : tout le parc ; opérateur : ses machines).
const machineReads = new Set(['GET /api/machines/{id}/camera', 'GET /api/machines/{id}/camera/{view}', 'GET /api/machines/{id}/camera/preview',
  'GET /api/machines/{id}/camera/preview/{view}', 'GET /api/machines/{id}/controls', 'GET /api/machines/{id}/files', 'GET /api/machines/{id}/file']);
// Écritures hors machine permises à l'opérateur (bibliothèque MVP-09.2 : dépôt, retrait de ses fichiers, envoi vers ses machines).
const operatorWrites = new Set(['POST /api/library', 'POST /api/library/{id}/delete', 'POST /api/library/{id}/send', 'POST /api/slicer/job', 'POST /api/slicer/job/cancel']);
// Pilotage d'une machine attribuée (opérateur).
const machineWrites = new Set(['POST /api/machines/{id}/command', 'POST /api/machines/{id}/controls', 'POST /api/machines/{id}/files',
  'POST /api/machines/{id}/transfer', 'POST /api/machines/{id}/print']);

test('matrice des permissions (MVP-04.6) : toutes les routes, lectures filtrées, flux caméra coupés au retrait d’un droit', { timeout: 60_000 }, async ctx => {
  const directory = await mkdtemp(join(tmpdir(), 'fabcore-matrix-'));
  ctx.after(() => rm(directory, { recursive: true, force: true }));
  const origin = 'http://fabcore.test';
  const cameras = [];
  const { server, token } = createFabCore({ directory, origin, activationToken: 'matrix-activation-token',
    readPrinter: async () => ({ status: 'ready', nozzle: 20, bed: 20, progress: 0, file: '', issue: null }),
    readCC2: async () => ({ serial: 'CC2MATRIX', issue: null, status: 'ready', nozzle: 25, bed: 24, progress: 0, file: '' }),
    identifyCC2: async () => ({ serial: 'CC2MATRIX' }),
    openCamera: async () => {
      const input = new PassThrough(); input.statusCode = 200; input.headers = { 'content-type': 'multipart/x-mixed-replace; boundary=frame' };
      input.write('frame'); cameras.push(input); return input;
    },
    fetchFiles: async () => Response.json({ result: 'ok' }) });
  ctx.after(() => new Promise(resolve => { server.closeAllConnections?.(); server.close(resolve); }));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const call = (method, path, body, cookie) => new Promise(resolve => {
    const req = request(base + path, { method, headers: { Host: 'fabcore.test', Origin: origin, ...(cookie ? { Cookie: cookie } : {}), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) } }, res => {
      const chunks = [];
      res.on('error', () => {});
      // Flux (caméra, événements) : le statut suffit, la connexion est fermée aussitôt.
      if (/event-stream|multipart/.test(res.headers['content-type'] ?? '')) { res.destroy(); resolve({ status: res.statusCode, headers: res.headers, body: null }); return; }
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => { const text = Buffer.concat(chunks).toString(); let parsed = text; try { parsed = JSON.parse(text); } catch { /* texte */ } resolve({ status: res.statusCode, headers: res.headers, body: parsed }); });
    });
    req.setTimeout(5000, () => req.destroy());
    req.on('error', () => resolve({ status: 'error' }));
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
  const cookieOf = response => response.headers['set-cookie'][0].split(';')[0];
  const admin = cookieOf(await call('POST', '/api/setup', { username: 'atelier', password: 'matrix-admin-password', token }));
  const a = (await call('POST', '/api/machines', { name: 'A', origin: 'http://192.168.1.40:7125' }, admin)).body.id;
  const b = (await call('POST', '/api/machines', { name: 'B', origin: 'http://192.168.1.41:7125' }, admin)).body.id;
  const c = (await call('POST', '/api/machines', { kind: 'elegoo', host: '192.168.1.53', accessCode: 'ExampleCode', name: 'CC2' }, admin)).body.id;
  assert.ok(a && b && c);
  await call('POST', '/api/observers', { username: 'lecture', password: 'matrix-observer-password' }, admin);
  await call('POST', '/api/observers', { username: 'julie', password: 'matrix-operator-password', role: 'operator', machines: [a, c] }, admin);
  const login = async (username, password) => cookieOf(await call('POST', '/api/login', { username, password }));
  const observer = await login('lecture', 'matrix-observer-password');
  const operator = await login('julie', 'matrix-operator-password');

  const spec = JSON.parse(await readFile(new URL('../docs/api/openapi.json', import.meta.url), 'utf8'));
  const routes = Object.entries(spec.paths).flatMap(([path, methods]) => Object.keys(methods).map(method => `${method.toUpperCase()} ${path}`));
  assert.ok(routes.length > 70, 'toutes les routes publiées');
  const uuid = '00000000-0000-4000-8000-000000000000';
  const fill = (path, machine) => path.replace('{id}', path.startsWith('/api/machines/') ? machine : uuid)
    .replace('{executionId}', uuid).replace('{workId}', uuid).replace('{view}', 'side').replace('{action}', 'devices');
  const denied = [];
  for (const route of routes) {
    if (route === 'POST /api/logout') continue; // vérifiée à part : elle fermerait la session
    const [method, path] = route.split(' ');
    const body = method === 'POST' ? {} : undefined;
    const machineRoute = path.startsWith('/api/machines/{id}');
    // Sans session : 401, sauf routes publiques.
    const none = await call(method, fill(path, b), body);
    const signIn = none.status === 401 && none.body?.error === 'sign-in';
    if (anonymous.has(route) ? signIn : none.status !== 401) denied.push(`${route} sans session : ${none.status}`);
    if (anonymous.has(route)) continue;
    // Observateur : lectures seulement.
    const seen = (await call(method, fill(path, b), body, observer)).status;
    const readable = everyone.has(route) || machineReads.has(route);
    if (readable ? [401, 403].includes(seen) : seen !== 403) denied.push(`${route} observateur : ${seen}`);
    // Opérateur sur une machine non attribuée : introuvable ou interdit, jamais traité.
    const other = (await call(method, fill(path, b), body, operator)).status;
    if (machineRoute ? ![403, 404].includes(other) : (everyone.has(route) || operatorWrites.has(route) ? [401, 403].includes(other) : other !== 403)) denied.push(`${route} opérateur hors portée : ${other}`);
    // Opérateur sur sa machine : lectures et pilotage admis (la requête vide est refusée par validation, pas par les droits).
    if (machineRoute) {
      const own = (await call(method, fill(path, a), body, operator)).status;
      const allowed = machineReads.has(route) || machineWrites.has(route);
      if (allowed ? [401, 403].includes(own) : own !== 403) denied.push(`${route} opérateur sur sa machine : ${own}`);
    }
  }
  assert.deepEqual(denied, [], 'droits attendus sur chaque route');

  // Lectures filtrées : parc, projets et production de l'opérateur limités à ses machines.
  assert.deepEqual((await call('GET', '/api/machines', undefined, operator)).body.machines.map(machine => machine.id).sort(), [a, c].sort());
  for (const machineId of [a, b, null]) assert.equal((await call('POST', '/api/production/work', { title: 'Travail ' + (machineId ?? 'libre'), ...(machineId ? { machineId } : {}) }, admin)).status, 200);
  const titles = async cookie => (await call('GET', '/api/production', undefined, cookie)).body.work.map(work => work.title).sort();
  assert.deepEqual(await titles(admin), ['Travail ' + a, 'Travail ' + b, 'Travail libre'].sort());
  assert.deepEqual(await titles(observer), await titles(admin), 'observateur : tout le planning');
  assert.deepEqual(await titles(operator), ['Travail ' + a, 'Travail libre'].sort(), 'opérateur : travaux de ses machines et travaux libres');
  assert.deepEqual((await call('GET', '/api/projects', undefined, operator)).body.work.map(work => work.title).sort(), ['Travail ' + a, 'Travail libre'].sort());

  // Flux caméra ouverts : coupés dès que la machine est retirée de l'opérateur, ou le compte désactivé.
  const stream = cookie => new Promise((resolve, reject) => {
    // Coupure attendue : l'erreur « aborted » de la réponse est la fin normale du flux ici.
    const client = request(base + `/api/machines/${c}/camera`, { headers: { Host: 'fabcore.test', Cookie: cookie } }, res => { res.on('error', () => {}); resolve(res); });
    client.on('error', reject); client.end();
  });
  const closed = res => new Promise(resolve => { if (res.destroyed) resolve(); else res.once('close', resolve); });
  const watched = await stream(operator);
  assert.equal(watched.statusCode, 200);
  // Un second spectateur rejoint le relais à la prochaine limite d'image.
  const joining = stream(observer);
  await new Promise(resolve => setTimeout(resolve, 50));
  cameras.at(-1).write('\r\n--frame\r\nContent-Type: image/jpeg\r\n\r\nimage');
  const looking = await joining;
  assert.equal(looking.statusCode, 200);
  assert.equal((await call('POST', '/api/users/access', { username: 'julie', role: 'operator', machines: [a] }, admin)).status, 200);
  await closed(watched);
  assert.equal(looking.destroyed, false, 'observateur : son flux continue');
  assert.equal((await call('GET', `/api/machines/${c}/camera`, undefined, operator)).status, 404);
  assert.equal((await call('POST', '/api/users/disabled', { username: 'lecture', disabled: true }, admin)).status, 200);
  await closed(looking);
  assert.equal((await call('GET', '/api/machines', undefined, observer)).status, 401, 'compte désactivé : session refusée');

  // Déconnexion : permise à tout compte, ferme la session.
  assert.equal((await call('POST', '/api/logout', {}, operator)).status, 200);
  assert.equal((await call('GET', '/api/machines', undefined, operator)).status, 401);
  for (const camera of cameras) camera.destroy();
});
