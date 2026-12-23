// MVP-09.2 · bibliothèque de fichiers contre le vrai serveur : dépôt, téléchargement, envoi vers UNE machine sans
// lancement, droits (observateur en lecture, opérateur sur ses machines et ses dépôts), refus explicites.
import test from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createFabCore } from './server.mjs';

test('bibliothèque (MVP-09.2) : dépôt, envoi vers une seule machine sans lancement, droits', async ctx => {
  const directory = await mkdtemp(join(tmpdir(), 'fabcore-library-'));
  ctx.after(() => rm(directory, { recursive: true, force: true }));
  const stored = new Map(), calls = [];
  const fetchFiles = async (url, options) => {
    const { pathname, hostname } = new URL(url);
    calls.push(options.method + ' ' + hostname + pathname);
    if (pathname === '/server/files/list') return Response.json({ result: [...stored].map(([path, text]) => ({ path, size: text.length, modified: 1700000000 })) });
    if (pathname === '/server/files/upload') {
      const form = await new Response(options.body, { headers: { 'Content-Type': options.headers['Content-Type'] } }).formData();
      const file = form.get('file');
      stored.set(file.name, await file.text());
      return Response.json({ item: { path: file.name, root: 'gcodes' }, action: 'create_file' }, { status: 201 });
    }
    return new Response('', { status: 404 });
  };
  const origin = 'http://fabcore.test';
  const { server, token } = createFabCore({ directory, origin, activationToken: 'library-activation-token', fetchFiles, alertIntervalMs: 3_600_000,
    readPrinter: async () => ({ status: 'ready', issue: null, nozzle: 20, bed: 20, progress: 0, file: '' }) });
  ctx.after(() => new Promise(resolve => server.close(resolve)));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const call = (method, path, { body, cookie, type = 'application/json' } = {}) => new Promise((resolve, reject) => {
    const payload = body === undefined ? undefined : Buffer.isBuffer(body) ? body : JSON.stringify(body);
    const req = request(base + path, { method, headers: { Host: 'fabcore.test', Origin: origin, ...(cookie ? { Cookie: cookie } : {}), ...(payload === undefined ? {} : { 'Content-Type': type, 'Content-Length': String(payload.length) }) } }, async res => {
      const chunks = []; for await (const chunk of res) chunks.push(chunk);
      const raw = Buffer.concat(chunks);
      let parsed = null; try { parsed = JSON.parse(raw.toString()); } catch { parsed = null; }
      resolve({ status: res.statusCode, headers: res.headers, body: parsed, raw });
    }); req.on('error', reject); req.end(payload);
  });
  const cookieOf = response => response.headers['set-cookie'][0].split(';')[0];
  const admin = cookieOf(await call('POST', '/api/setup', { body: { username: 'atelier', password: 'library-admin-password', token } }));
  const voron = (await call('POST', '/api/machines', { body: { name: 'Voron', origin: 'http://192.168.1.40:7125' }, cookie: admin })).body.id;
  const prusa = (await call('POST', '/api/machines', { body: { name: 'Prusa', origin: 'http://192.168.1.41:7125' }, cookie: admin })).body.id;
  await call('POST', '/api/observers', { body: { username: 'lecture', password: 'library-observer-password' }, cookie: admin });
  await call('POST', '/api/observers', { body: { username: 'julie', password: 'library-operator-password', role: 'operator', machines: [prusa] }, cookie: admin });
  const observer = cookieOf(await call('POST', '/api/login', { body: { username: 'lecture', password: 'library-observer-password' } }));
  const julie = cookieOf(await call('POST', '/api/login', { body: { username: 'julie', password: 'library-operator-password' } }));
  const upload = (name, content, cookie, query = '') => call('POST', '/api/library?name=' + encodeURIComponent(name) + query, { body: Buffer.from(content), cookie, type: 'application/octet-stream' });

  // Dépôt : administrateur et opérateur ; observateur refusé ; nom, type et doublon contrôlés.
  const cube = await upload('cube.gcode', 'G28\nG1 X10\n', admin);
  assert.equal(cube.status, 201);
  assert.deepEqual([cube.body.name, cube.body.size, cube.body.family, cube.body.uploadedBy], ['cube.gcode', 11, 'fdm', 'atelier']);
  assert.equal((await upload('autre.gcode', 'G28', observer)).status, 403);
  assert.equal((await upload('../evil.gcode', 'G28', admin)).status, 400);
  assert.equal((await upload('notes.txt', 'texte', admin)).status, 400);
  assert.equal((await upload('CUBE.gcode', 'G28', admin)).status, 409);
  assert.equal((await call('POST', '/api/library?name=x.gcode', { body: { a: 1 }, cookie: admin })).status, 415);
  const gear = await upload('gear.gcode', 'G28\n', julie);
  assert.equal(gear.status, 201);
  assert.equal((await upload('plaque.nc', 'G0 X0', admin)).body.family, 'laser');

  // Liste et téléchargement pour tout compte connecté ; dépôt réservé.
  const list = (await call('GET', '/api/library', { cookie: observer })).body;
  assert.deepEqual(list.files.map(file => file.name).sort(), ['cube.gcode', 'gear.gcode', 'plaque.nc']);
  assert.equal(list.canUpload, false);
  assert.equal((await call('GET', '/api/library', { cookie: julie })).body.canUpload, true);
  assert.equal((await call('GET', '/api/library')).status, 401);
  const download = await call('GET', '/api/library/' + cube.body.id, { cookie: observer });
  assert.equal(download.status, 200);
  assert.equal(download.raw.toString(), 'G28\nG1 X10\n');
  assert.match(download.headers['content-disposition'], /cube\.gcode/);

  // Envoi vers UNE machine, confirmation exigée ; rien n'est lancé.
  const send = (id, body, cookie = admin) => call('POST', `/api/library/${id}/send`, { body, cookie });
  assert.equal((await send(cube.body.id, { machine: voron, name: 'cube.gcode' })).status, 400, 'confirmation requise');
  assert.equal((await send(cube.body.id, { machines: [voron, prusa], name: 'cube.gcode', confirm: true })).status, 400, 'jamais plusieurs machines');
  const sent = await send(cube.body.id, { machine: voron, name: 'cube.gcode', confirm: true });
  assert.equal(sent.status, 201);
  assert.deepEqual(sent.body, { path: 'cube.gcode', destination: voron });
  assert.equal(stored.get('cube.gcode'), 'G28\nG1 X10\n');
  assert.ok(!calls.some(call => call.includes('/printer/print/start')), 'aucun lancement');
  assert.equal((await send(cube.body.id, { machine: voron, name: 'cube.gcode', confirm: true })).status, 409, 'nom déjà présent sur la machine');
  // Fichier laser vers une imprimante : refusé.
  const laser = list.files.find(file => file.name === 'plaque.nc');
  assert.equal((await send(laser.id, { machine: voron, name: 'plaque.nc', confirm: true })).status, 400);

  // Opérateur : seulement ses machines ; ne retire que ses propres dépôts.
  assert.equal((await send(gear.body.id, { machine: voron, name: 'gear.gcode', confirm: true }, julie)).status, 404);
  assert.equal((await send(gear.body.id, { machine: prusa, name: 'gear.gcode', confirm: true }, julie)).status, 201);
  assert.equal((await call('POST', `/api/library/${cube.body.id}/delete`, { body: {}, cookie: julie })).status, 403);
  assert.equal((await call('POST', `/api/library/${gear.body.id}/delete`, { body: {}, cookie: observer })).status, 403);
  const removed = await call('POST', `/api/library/${gear.body.id}/delete`, { body: {}, cookie: julie });
  assert.equal(removed.status, 200);
  assert.deepEqual(removed.body.files.map(file => file.name).sort(), ['cube.gcode', 'plaque.nc']);
  assert.equal((await call('GET', '/api/library/' + gear.body.id, { cookie: admin })).status, 404);
  assert.equal((await readdir(join(directory, 'library'))).filter(name => name.endsWith('.bin')).length, 2);

  // Modèle 3D source (MVP-13b.2) : STL lu au dépôt, jamais envoyé tel quel vers une machine ; STL abîmé refusé.
  const stl = Buffer.alloc(84 + 50 * 2); stl.writeUInt32LE(2, 80);
  const model = await upload('support.stl', stl, julie);
  assert.equal(model.status, 201);
  assert.deepEqual(model.body.model, { format: 'stl', triangles: 2, objects: 1, slicedPlates: 0, sliceable: true, embeddedScripts: false });
  assert.equal((await upload('abime.stl', Buffer.from('solid rien'), admin)).body.error, 'model-unreadable');
  assert.equal((await upload('laser.stl', stl, admin, '&family=laser')).status, 400);
  assert.equal((await send(model.body.id, { machine: prusa, name: 'support.stl', confirm: true }, julie)).status, 400, 'un modèle doit être tranché avant l\u2019envoi');
  assert.equal((await readdir(join(directory, 'library'))).filter(name => name.endsWith('.part')).length, 0, 'aucun dépôt partiel gardé');

  // Envoi tracé dans l'historique (MVP-09.1) avec son auteur.
  const events = (await call('GET', '/api/history?kind=command', { cookie: admin })).body.entries;
  assert.deepEqual(events.map(entry => [entry.command, entry.actor, entry.machineId]).sort(), [['send', 'atelier', voron], ['send', 'julie', prusa]].sort());
});
