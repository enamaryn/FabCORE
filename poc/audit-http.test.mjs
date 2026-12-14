// MVP-04.5 · journal d'audit contre le vrai serveur : connexions, comptes, commandes, refus ; jamais de mot de passe.
import test from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createFabCore } from './server.mjs';

test('journal d’audit (MVP-04.5) : écritures sensibles tracées, lecture administrateur, aucun secret', async ctx => {
  const directory = await mkdtemp(join(tmpdir(), 'fabcore-audit-'));
  ctx.after(() => rm(directory, { recursive: true, force: true }));
  const origin = 'http://fabcore.test';
  const { server, token } = createFabCore({ directory, origin, activationToken: 'audit-activation-token',
    readPrinter: async () => ({ status: 'ready', nozzle: 20, bed: 20, progress: 0, file: '', issue: null }),
    fetchFiles: async () => Response.json({ result: 'ok' }) });
  ctx.after(() => new Promise(resolve => server.close(resolve)));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const call = (path, body, cookie) => new Promise((resolve, reject) => {
    const req = request(base + path, { method: body === undefined ? 'GET' : 'POST', headers: { Host: 'fabcore.test', Origin: origin, ...(cookie ? { Cookie: cookie } : {}), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) } }, async res => {
      const chunks = []; for await (const chunk of res) chunks.push(chunk);
      const text = Buffer.concat(chunks).toString();
      let parsed = null; try { parsed = JSON.parse(text); } catch { parsed = text; }
      resolve({ status: res.statusCode, headers: res.headers, body: parsed });
    }); req.on('error', reject); req.end(body === undefined ? undefined : JSON.stringify(body));
  });
  const cookieOf = response => response.headers['set-cookie'][0].split(';')[0];
  const admin = cookieOf(await call('/api/setup', { username: 'atelier', password: 'audit-admin-password', token }));
  const machine = (await call('/api/machines', { name: 'Voron', origin: 'http://192.168.1.40:7125' }, admin)).body.id;
  await call('/api/observers', { username: 'lecture', password: 'audit-observer-password' }, admin);
  assert.equal((await call('/api/login', { username: 'lecture', password: 'mauvais-mot-de-passe' })).status, 401);
  const observer = cookieOf(await call('/api/login', { username: 'lecture', password: 'audit-observer-password' }));
  assert.equal((await call(`/api/machines/${machine}/command`, { action: 'pause' }, observer)).status, 403);
  await call(`/api/machines/${machine}/gcode`, { command: 'M115' }, admin);
  await call('/api/setup/check', { token: 'x' });

  assert.equal((await call('/api/audit', undefined, observer)).status, 403, 'lecture réservée à l’administrateur');
  assert.equal((await call('/api/audit')).status, 401);
  const { entries, storage } = (await call('/api/audit', undefined, admin)).body;
  assert.equal(storage, 'file');
  const summary = entries.map(({ actor, action, outcome, subject, machine: target, detail }) => [actor, action, outcome, subject ?? null, target ?? null, detail ?? null]);
  assert.deepEqual(summary.reverse(), [
    [null, 'POST /api/setup', 'ok', 'atelier', null, null],
    ['atelier', 'POST /api/machines', 'ok', null, null, 'name=Voron'],
    ['atelier', 'POST /api/observers', 'ok', 'lecture', null, null],
    [null, 'POST /api/login', 'refused', 'lecture', null, null],
    [null, 'POST /api/login', 'ok', 'lecture', null, null],
    ['lecture', 'POST /api/machines/:id/command', 'refused', null, machine, null], // refusé avant lecture du corps
    ['atelier', 'POST /api/machines/:id/gcode', summary[6][2], null, machine, 'command=M115'],
  ], 'ordre chronologique, vérifications sans effet absentes');

  const filtered = (await call(`/api/audit?outcome=refused&actor=lecture`, undefined, admin)).body.entries;
  assert.deepEqual(filtered.map(entry => entry.action), ['POST /api/machines/:id/command', 'POST /api/login']);
  assert.equal((await call('/api/audit?outcome=perdu', undefined, admin)).status, 400);

  const file = join(directory, 'audit', 'audit.log');
  const content = await readFile(file, 'utf8');
  for (const secret of ['audit-admin-password', 'audit-observer-password', 'mauvais-mot-de-passe', 'audit-activation-token']) assert.ok(!content.includes(secret), `aucun secret : ${secret}`);
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  assert.equal((await stat(join(directory, 'audit'))).mode & 0o777, 0o700);
});
