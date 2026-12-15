// MVP-09.1 · historique persistant contre le vrai serveur : fabrication suivie par la boucle serveur sans navigateur
// ouvert, commande envoyée tirée du journal d'audit, filtres et droits de l'opérateur.
import test from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { createFabCore } from './server.mjs';

test('historique (MVP-09.1) : fabrications, événements et commandes, filtrés selon les droits', async ctx => {
  const directory = await mkdtemp(join(tmpdir(), 'fabcore-history-'));
  ctx.after(() => rm(directory, { recursive: true, force: true }));
  const origin = 'http://fabcore.test';
  const status = { '192.168.1.40': 'ready', '192.168.1.41': 'ready' };
  const hostOf = machine => new URL(machine.origin ?? machine.url ?? 'http://192.168.1.40').hostname;
  const { server, token } = createFabCore({ directory, origin, activationToken: 'history-activation-token', alertIntervalMs: 20,
    readPrinter: async machine => { const value = status[hostOf(machine)] ?? 'ready'; return { status: value, issue: null, nozzle: 210, bed: 60, progress: value === 'done' ? 100 : 40, file: 'cube.gcode' }; },
    sendCommand: async (machine, action) => { if (action === 'pause') status[hostOf(machine)] = 'paused'; return true; },
    notify: async () => true });
  ctx.after(() => new Promise(resolve => server.close(resolve)));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const call = (path, body, cookie) => new Promise((resolve, reject) => {
    const req = request(base + path, { method: body === undefined ? 'GET' : 'POST', headers: { Host: 'fabcore.test', Origin: origin, ...(cookie ? { Cookie: cookie } : {}), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) } }, async res => {
      const chunks = []; for await (const chunk of res) chunks.push(chunk);
      let parsed = null; try { parsed = JSON.parse(Buffer.concat(chunks).toString()); } catch { parsed = null; }
      resolve({ status: res.statusCode, body: parsed, headers: res.headers });
    }); req.on('error', reject); req.end(body === undefined ? undefined : JSON.stringify(body));
  });
  const until = async (check, label) => { for (let i = 0; i < 400 && !(await check()); i++) await delay(10); assert.ok(await check(), label); };
  const admin = (await call('/api/setup', { username: 'atelier', password: 'history-admin-password', token })).headers['set-cookie'][0].split(';')[0];
  const voron = (await call('/api/machines', { name: 'Voron', origin: 'http://192.168.1.40:7125' }, admin)).body.id;
  const prusa = (await call('/api/machines', { name: 'Prusa', origin: 'http://192.168.1.41:7125' }, admin)).body.id;
  assert.equal((await call('/api/observers', { username: 'julie', password: 'history-operator-password', role: 'operator', machines: [prusa] }, admin)).status, 201);
  const julie = (await call('/api/login', { username: 'julie', password: 'history-operator-password' })).headers['set-cookie'][0].split(';')[0];
  const jobs = async (cookie = admin, query = '') => (await call('/api/history?type=job' + query, undefined, cookie)).body.entries;

  assert.equal((await call('/api/history')).status, 401);
  assert.equal((await call('/api/history?from=pas-une-date', undefined, admin)).status, 400);
  assert.equal((await call('/api/history?limit=0', undefined, admin)).status, 400);

  // Laisser la boucle voir les deux machines disponibles, puis lancer une fabrication sur chacune.
  await delay(150);
  status['192.168.1.40'] = 'printing'; status['192.168.1.41'] = 'printing';
  await until(async () => (await jobs()).length === 2, 'deux fabrications en cours');
  assert.deepEqual((await jobs()).map(job => job.outcome), ['running', 'running']);
  // MVP-06.1 : le parc expose le début observé de la fabrication en cours, pour la durée écoulée.
  const listed = (await call('/api/machines', undefined, admin)).body.machines.find(machine => machine.id === voron);
  const running = (await jobs()).find(job => job.machineId === voron);
  assert.deepEqual(listed.job, { startedAt: running.startedAt, approximate: false });

  // Pause envoyée par FabCore : tracée comme commande avec son auteur.
  assert.equal((await call('/api/machines/' + prusa + '/command', { action: 'pause', confirm: true }, admin)).status, 200);
  await until(async () => (await call('/api/history?kind=command', undefined, admin)).body.entries.length === 1, 'commande tracée');
  const [command] = (await call('/api/history?kind=command', undefined, admin)).body.entries;
  assert.deepEqual([command.machineId, command.command, command.actor], [prusa, 'pause', 'atelier']);

  status['192.168.1.40'] = 'done';
  await until(async () => (await jobs()).some(job => job.outcome === 'finished'), 'fabrication terminée');
  const finished = (await jobs(admin, '&outcome=finished'))[0];
  assert.deepEqual([finished.machineId, finished.name, finished.file, finished.progress, typeof finished.durationS], [voron, 'Voron', 'cube.gcode', 100, 'number']);
  assert.equal((await jobs(admin, '&machine=' + prusa)).length, 1);

  // Opérateur : seulement la Prusa, filtre sur une autre machine sans effet.
  const visible = (await call('/api/history', undefined, julie)).body.entries;
  assert.ok(visible.length > 0);
  assert.ok(visible.every(entry => entry.machineId === prusa));
  assert.equal((await jobs(julie, '&machine=' + voron)).length, 0);

  // Alerte de fin : aussi dans l'historique des événements.
  await until(async () => (await call('/api/history?kind=alert', undefined, admin)).body.entries.some(entry => entry.alert === 'job-finished'), 'alerte de fin tracée');
});
