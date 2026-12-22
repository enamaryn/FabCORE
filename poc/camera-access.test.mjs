// MVP-07.3 · caméras permises par compte, contre le vrai serveur : refus explicite (403 camera-forbidden) sans
// contacter la machine, `cameraDenied` dans le parc, flux ouvert coupé au retrait, retour à « toutes » avec `null`,
// nettoyage à la suppression d'une machine. MVP-07.2 : `?r=` (nouvel essai du navigateur) est accepté.
import test from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { createFabCore } from './server.mjs';

test('caméras par compte (MVP-07.3) : refus, parc, coupure du flux, retour à toutes, suppression de machine', { timeout: 30_000 }, async ctx => {
  const directory = await mkdtemp(join(tmpdir(), 'fabcore-camera-access-'));
  ctx.after(() => rm(directory, { recursive: true, force: true }));
  const origin = 'http://fabcore.test';
  const cameras = [];
  const serialOf = machine => 'CC2' + String(machine.origin ?? machine.host).replace(/\W/g, '');
  const { server, token } = createFabCore({ directory, origin, activationToken: 'camera-activation-token',
    readCC2: async machine => ({ serial: serialOf(machine), issue: null, status: 'ready', nozzle: 25, bed: 24, progress: 0, file: '' }),
    identifyCC2: async machine => ({ serial: serialOf(machine) }),
    openCamera: async () => {
      const input = new PassThrough(); input.statusCode = 200; input.headers = { 'content-type': 'multipart/x-mixed-replace; boundary=frame' };
      input.write('frame'); cameras.push(input); return input;
    } });
  ctx.after(() => new Promise(resolve => { server.closeAllConnections?.(); server.close(resolve); }));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const call = (method, path, body, cookie) => new Promise(resolve => {
    const req = request(base + path, { method, headers: { Host: 'fabcore.test', Origin: origin, ...(cookie ? { Cookie: cookie } : {}), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) } }, res => {
      const chunks = [];
      res.on('error', () => {});
      if (/multipart/.test(res.headers['content-type'] ?? '')) { res.destroy(); resolve({ status: res.statusCode, body: null }); return; }
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => { const text = Buffer.concat(chunks).toString(); let parsed = text; try { parsed = JSON.parse(text); } catch { /* texte */ } resolve({ status: res.statusCode, headers: res.headers, body: parsed }); });
    });
    req.on('error', () => resolve({ status: 'error' }));
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
  const cookieOf = response => response.headers['set-cookie'][0].split(';')[0];
  const admin = cookieOf(await call('POST', '/api/setup', { username: 'atelier', password: 'camera-admin-password', token }));
  const one = (await call('POST', '/api/machines', { kind: 'elegoo', host: '192.168.1.53', accessCode: 'ExampleCode', name: 'CC2 A' }, admin)).body.id;
  const two = (await call('POST', '/api/machines', { kind: 'elegoo', host: '192.168.1.54', accessCode: 'ExampleCode', name: 'CC2 B' }, admin)).body.id;
  assert.ok(one && two);
  await call('POST', '/api/observers', { username: 'lecture', password: 'camera-observer-password' }, admin);
  const observer = cookieOf(await call('POST', '/api/login', { username: 'lecture', password: 'camera-observer-password' }));
  const denied = async cookie => Object.fromEntries((await call('GET', '/api/machines', undefined, cookie)).body.machines.map(machine => [machine.id, machine.cameraDenied ?? false]));
  const access = cameras => call('POST', '/api/users/access', { username: 'lecture', role: 'observer', ...(cameras === undefined ? {} : { cameras }) }, admin);

  // Par défaut : toutes les caméras des machines visibles.
  assert.deepEqual(await denied(observer), { [one]: false, [two]: false });
  assert.equal((await call('GET', '/api/users', undefined, admin)).body.users.find(user => user.username === 'lecture').cameras, null);
  assert.equal((await access(['00000000-0000-4000-8000-000000000000'])).body.error, 'machine-unknown');

  const restricted = await access([one]);
  assert.equal(restricted.status, 200);
  assert.deepEqual(restricted.body.cameras, [one]);
  assert.deepEqual(await denied(observer), { [one]: false, [two]: true }, 'machine toujours visible, caméra signalée non permise');
  assert.deepEqual(await denied(admin), { [one]: false, [two]: false }, 'administrateur : toutes les caméras');
  const opened = cameras.length;
  const refused = await call('GET', `/api/machines/${two}/camera/preview`, undefined, observer);
  assert.deepEqual([refused.status, refused.body.error], [403, 'camera-forbidden']);
  assert.equal((await call('GET', `/api/machines/${two}/camera`, undefined, observer)).status, 403);
  assert.equal(cameras.length, opened, 'aucune connexion à la machine pour un refus');
  assert.deepEqual((await access(undefined)).body.cameras, [one], 'champ absent : caméras inchangées');

  // Flux permis (avec `?r=` de reconnexion), puis coupé dès que la caméra est retirée du compte.
  const live = await new Promise((resolve, reject) => {
    const client = request(base + `/api/machines/${one}/camera?r=3`, { headers: { Host: 'fabcore.test', Cookie: observer } }, res => { res.on('error', () => {}); resolve(res); });
    client.on('error', reject); client.end();
  });
  assert.equal(live.statusCode, 200);
  assert.equal((await access([])).status, 200);
  await new Promise(resolve => { if (live.destroyed) resolve(); else live.once('close', resolve); });
  assert.deepEqual(await denied(observer), { [one]: true, [two]: true }, 'liste vide : aucune caméra');

  // `null` : retour à toutes les caméras.
  assert.equal((await access(null)).body.cameras, null);
  assert.equal((await call('GET', `/api/machines/${two}/camera`, undefined, observer)).status, 200);

  // Suppression d'une machine : retirée des listes de caméras, la restriction reste une restriction.
  await access([two]);
  assert.equal((await call('POST', '/api/machines/delete', { id: two }, admin)).status, 200);
  assert.deepEqual((await call('GET', '/api/users', undefined, admin)).body.users.find(user => user.username === 'lecture').cameras, []);
  for (const camera of cameras) camera.destroy();
});
