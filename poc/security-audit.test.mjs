// MVP-12.1 · audit de sécurité contre le vrai serveur : chaque écriture de l'OpenAPI refusée sans origine exacte
// (CSRF), hôte inconnu refusé (rebinding DNS), en-têtes de sécurité sur pages, API et erreurs, aucun secret renvoyé
// par une lecture, aucune mise à niveau WebSocket. Une nouvelle route est couverte d'office par l'OpenAPI.
import test from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createFabCore } from './server.mjs';

test('audit de sécurité (MVP-12.1) : CSRF, hôte, en-têtes, secrets, WebSocket', { timeout: 60_000 }, async ctx => {
  const directory = await mkdtemp(join(tmpdir(), 'fabcore-audit-'));
  ctx.after(() => rm(directory, { recursive: true, force: true }));
  const origin = 'http://fabcore.test';
  const { server, token } = createFabCore({ directory, origin, activationToken: 'audit-activation-token',
    readPrinter: async () => ({ status: 'ready', nozzle: 20, bed: 20, progress: 0, file: '', issue: null }),
    fetchFiles: async () => Response.json({ result: 'ok' }), versionFetch: async () => { throw new Error('offline'); } });
  ctx.after(() => new Promise(resolve => { server.closeAllConnections?.(); server.close(resolve); }));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const call = (method, path, { body, headers = {} } = {}) => new Promise(resolve => {
    const req = request(base + path, { method, headers: { Host: 'fabcore.test', ...headers, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) } }, res => {
      const chunks = [];
      res.on('error', () => {});
      if (/event-stream|multipart/.test(res.headers['content-type'] ?? '')) { res.destroy(); resolve({ status: res.statusCode, headers: res.headers, text: '' }); return; }
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => { const text = Buffer.concat(chunks).toString(); let parsed; try { parsed = JSON.parse(text); } catch { /* texte */ } resolve({ status: res.statusCode, headers: res.headers, text, body: parsed }); });
    });
    req.setTimeout(5000, () => req.destroy());
    req.on('error', () => resolve({ status: 'error', headers: {}, text: '' }));
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
  const setup = await call('POST', '/api/setup', { body: { username: 'atelier', password: 'audit-admin-password', token }, headers: { Origin: origin } });
  const admin = setup.headers['set-cookie'][0].split(';')[0];
  const write = (path, body) => call('POST', path, { body, headers: { Origin: origin, Cookie: admin } });

  // Secrets enregistrés : clé API machine, jeton ntfy, mot de passe SMTP.
  const secrets = ['AuditApiKey0123456789', 'AuditNtfySecret42', 'AuditSmtpSecret42', 'audit-admin-password'];
  const machine = (await write('/api/machines', { name: 'Klipper', origin: 'http://192.168.1.40:7125', apiKey: secrets[0] })).body.id;
  assert.ok(machine);
  assert.equal((await write('/api/notifications', {
    ntfy: { mode: 'external', url: 'https://ntfy.example.com', topic: 'atelier-audit', auth: 'bearer', secret: secrets[1] },
    smtp: { enabled: true, host: 'smtp.example.com', port: 465, tls: 'tls', from: 'atelier@example.com', to: 'equipe@example.com', auth: true, username: 'atelier', secret: secrets[2] },
  })).status, 200);

  const spec = JSON.parse(await readFile(new URL('../docs/api/openapi.json', import.meta.url), 'utf8'));
  const uuid = '00000000-0000-4000-8000-000000000000';
  const fill = path => path.replace('{id}', path.startsWith('/api/machines/') ? machine : uuid)
    .replace('{executionId}', uuid).replace('{workId}', uuid).replace('{view}', 'side').replace('{action}', 'devices');
  const failures = [];
  for (const [path, methods] of Object.entries(spec.paths)) {
    for (const method of Object.keys(methods).map(name => name.toUpperCase())) {
      const route = `${method} ${path}`;
      if (method !== 'GET') {
        // CSRF : session administrateur valide, mais origine absente ou étrangère.
        for (const requestOrigin of [undefined, 'http://evil.test', 'https://fabcore.test']) {
          const response = await call(method, fill(path), { body: {}, headers: { Cookie: admin, ...(requestOrigin ? { Origin: requestOrigin } : {}) } });
          if (response.status !== 403 || response.body?.error !== 'origin') failures.push(`${route} origine ${requestOrigin ?? 'absente'} : ${response.status}`);
        }
        continue;
      }
      // Lectures : aucun secret dans la réponse (flux et téléchargements exclus).
      if (/camera|events|download|oidc\/(start|test|callback)/.test(path)) continue;
      const response = await call('GET', fill(path), { headers: { Cookie: admin } });
      const leaked = secrets.filter(secret => response.text.includes(secret));
      if (leaked.length) failures.push(`${route} renvoie un secret`);
    }
  }
  assert.deepEqual(failures, [], 'écritures protégées et lectures sans secret');
  assert.ok(Object.keys(spec.paths).length > 60, 'toutes les routes publiées');

  // Rebinding DNS : un hôte inconnu est refusé avant toute route, même avec une session.
  for (const path of ['/api/machines', '/app', `/api/machines/${machine}/camera`]) {
    assert.equal((await call('GET', path, { headers: { Host: 'evil.test', Cookie: admin } })).status, 421, path);
  }

  // En-têtes de sécurité : pages, API, erreurs et routes inconnues.
  for (const path of ['/app', '/api/session', '/api/machines', '/api/inconnue', '/inconnue']) {
    const { headers } = await call('GET', path, { headers: { Cookie: admin } });
    assert.match(headers['content-security-policy'] ?? '', /default-src 'self'.*frame-ancestors 'none'/, path);
    assert.equal(headers['x-content-type-options'], 'nosniff', path);
    assert.equal(headers['referrer-policy'], 'no-referrer', path);
    assert.match(headers['cache-control'] ?? '', /no-store/, path);
  }

  // Cookie de session : HttpOnly, SameSite=Strict, jamais lisible par le script de la page.
  assert.match(setup.headers['set-cookie'][0], /HttpOnly; SameSite=Strict/);

  // Aucun point WebSocket : une demande de mise à niveau n'aboutit jamais.
  const upgraded = await new Promise(resolve => {
    const req = request(base + '/api/events', { headers: { Host: 'fabcore.test', Cookie: admin, Connection: 'Upgrade', Upgrade: 'websocket',
      'Sec-WebSocket-Version': '13', 'Sec-WebSocket-Key': 'dGhlIHNhbXBsZSBub25jZQ==', Origin: origin } });
    req.on('upgrade', (_res, socket) => { socket.destroy(); resolve(true); });
    req.on('response', res => { res.destroy(); resolve(false); });
    req.on('error', () => resolve(false));
    req.setTimeout(3000, () => { req.destroy(); resolve(false); });
    req.end();
  });
  assert.equal(upgraded, false, 'aucune connexion WebSocket acceptée');
});
