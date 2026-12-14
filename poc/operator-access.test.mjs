// MVP-04.1 · rôle opérateur contre le vrai serveur : machines attribuées seulement, pilotage, refus administrateur.
import test from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createFabCore } from './server.mjs';

test('opérateur (MVP-04.1) : voit et pilote ses machines, rien ailleurs ; droits relus à chaque requête', async ctx => {
  const directory = await mkdtemp(join(tmpdir(), 'fabcore-operator-'));
  ctx.after(() => rm(directory, { recursive: true, force: true }));
  const sent = [];
  const origin = 'http://fabcore.test';
  const { server, token } = createFabCore({ directory, origin, activationToken: 'operator-activation-token',
    readPrinter: async () => ({ status: 'ready', nozzle: 20, bed: 20, progress: 0, file: '', issue: null }),
    fetchFiles: async (url, options) => {
      if (url.endsWith('/list')) return Response.json({ result: { objects: ['extruder', 'fan', 'toolhead', 'gcode_move'] } });
      if (url.endsWith('/query')) return Response.json({ result: { status: { extruder: { temperature: 20, target: 0 }, fan: { speed: 0.1 }, toolhead: { homed_axes: 'xyz', position: [0, 0, 0], axis_minimum: [0, 0, 0], axis_maximum: [200, 200, 200] }, gcode_move: { gcode_position: [0, 0, 0] } } } });
      sent.push(new URL(url).host + ' ' + JSON.parse(options.body).script);
      return Response.json({ result: 'ok' });
    } });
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
  const admin = cookieOf(await call('/api/setup', { username: 'atelier', password: 'operator-admin-password', token }));
  const a = (await call('/api/machines', { name: 'Voron', origin: 'http://192.168.1.40:7125' }, admin)).body.id;
  const b = (await call('/api/machines', { name: 'Ender', origin: 'http://192.168.1.41:7125' }, admin)).body.id;

  assert.deepEqual((await call('/api/observers', { username: 'julie', password: 'operator-test-password', role: 'pilote' }, admin)).body, { error: 'invalid' });
  assert.deepEqual((await call('/api/observers', { username: 'julie', password: 'operator-test-password', role: 'operator', machines: ['00000000-0000-4000-8000-000000000000'] }, admin)).body, { error: 'machine-unknown' });
  assert.equal((await call('/api/observers', { username: 'julie', password: 'operator-test-password', role: 'operator', machines: [a] }, admin)).status, 201);
  await call('/api/observers', { username: 'lecture', password: 'observer-test-password' }, admin);
  const login = await call('/api/login', { username: 'julie', password: 'operator-test-password' });
  assert.deepEqual(login.body, { authenticated: true, username: 'julie', role: 'operator' });
  const julie = cookieOf(login);
  const observer = cookieOf(await call('/api/login', { username: 'lecture', password: 'observer-test-password' }));

  assert.deepEqual((await call('/api/machines', undefined, julie)).body.machines.map(machine => machine.id), [a], 'parc limité aux machines attribuées');
  assert.equal((await call('/api/machines', undefined, observer)).body.machines.length, 2, 'observateur : tout le parc en lecture');
  assert.deepEqual((await call('/api/users', undefined, admin)).body.users, [
    { username: 'julie', role: 'operator', local: true, machines: [a] },
    { username: 'lecture', role: 'observer', local: true, machines: [] },
  ]);
  assert.equal((await call('/api/users', undefined, julie)).status, 403);

  const heat = { action: 'heat', id: 'nozzle', value: 200, confirm: true };
  assert.equal((await call(`/api/machines/${a}/controls`, heat, julie)).body.outcome, 'executed', 'chauffe sur sa machine');
  assert.equal((await call(`/api/machines/${b}/controls`, undefined, julie)).status, 404, 'autre machine : introuvable');
  assert.equal((await call(`/api/machines/${b}/controls`, heat, julie)).status, 404);
  assert.equal((await call(`/api/machines/${a}/controls`, heat, observer)).status, 403);
  assert.deepEqual(sent, ['192.168.1.40:7125 SET_HEATER_TEMPERATURE HEATER=extruder TARGET=200'], 'seule la commande autorisée part');
  assert.equal((await call(`/api/machines/${a}/command`, { action: 'pause' }, julie)).status, 409, 'commande admise, refusée par l’état');
  assert.equal((await call(`/api/machines/${b}/command`, { action: 'pause' }, julie)).status, 404);
  assert.equal((await call(`/api/machines/${a}/command`, { action: 'pause' }, observer)).status, 403);
  for (const path of [`/api/machines/${a}/gcode`, `/api/machines/${a}/klipper-config`, `/api/machines/${a}/tramming`]) {
    assert.equal((await call(path, path.endsWith('gcode') ? { command: 'M115' } : undefined, julie)).status, 403, `réservé à l’administrateur : ${path}`);
  }
  assert.equal((await call(`/api/machines/${a}/logs`, undefined, julie)).status, 403);
  assert.equal((await call(`/api/machines/${b}/camera/preview`, undefined, julie)).status, 404, 'caméra d’une autre machine');
  assert.equal((await call(`/api/machines/${b}/files`, undefined, julie)).status, 404, 'fichiers d’une autre machine');
  assert.equal((await call(`/api/machines/${a}/transfer`, { path: 'piece.gcode', destination: b, confirm: true }, julie)).status, 400, 'transfert vers une machine non attribuée refusé');
  assert.equal((await call('/api/machines', { name: 'Autre', origin: 'http://192.168.1.42:7125' }, julie)).status, 403, 'ajout de machine réservé');

  assert.deepEqual((await call('/api/users/access', { username: 'atelier', machines: [] }, admin)).body, { error: 'admin-access' });
  assert.deepEqual((await call('/api/users/access', { username: 'julie', role: 'operator', machines: [b] }, admin)).body, { username: 'julie', role: 'operator', local: true, machines: [b] });
  assert.deepEqual((await call('/api/machines', undefined, julie)).body.machines.map(machine => machine.id), [b], 'nouvelle attribution appliquée à la session ouverte');
  assert.deepEqual((await call('/api/users/access', { username: 'pocket', role: 'operator', machines: [a] }, admin)).body, { username: 'pocket', role: null, local: false, machines: [a] }, 'compte Pocket ID : machines par identifiant');
  assert.equal((await call('/api/users/access', { username: 'julie', role: 'observer', machines: [] }, admin)).status, 200);
  assert.equal((await call('/api/session', undefined, julie)).body.role, 'observer', 'rôle relu : session rétrogradée');
  assert.equal((await call(`/api/machines/${b}/controls`, heat, julie)).status, 403);
  assert.equal((await call('/api/machines/delete', { id: a }, admin)).status, 200);
  const users = (await call('/api/users', undefined, admin)).body.users;
  assert.deepEqual(users.find(user => user.username === 'pocket')?.machines ?? [], [], 'machine supprimée retirée des attributions');
});
