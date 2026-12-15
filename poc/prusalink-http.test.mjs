import { request } from 'node:http';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createFabCore } from './server.mjs';
import { readPrusaLink } from './prusalink.mjs';

test('PrusaLink via HTTP FabCore · transfert binaire, téléchargement, lancement et commandes liées au travail', async ctx => {
  let state = 'IDLE', stored, replaced = false;
  const writes = [];
  const path = 'usb/test file.bgcode', resource = '/api/v1/files/usb/test%20file.bgcode';
  const fetcher = async (url, options) => {
    const { pathname } = new URL(url);
    const method = options.method ?? 'GET';
    assert.equal(options.headers['X-Api-Key'], 'test-prusa');
    assert.equal(options.redirect, 'error');
    if (method !== 'GET') writes.push(method + ' ' + pathname);
    if (pathname === '/api/v1/status') return Response.json({ printer: { state }, job: state === 'IDLE' ? null : { id: 9 } });
    if (pathname === '/api/v1/job') return Response.json({ id: replaced ? 10 : 9, state });
    if (pathname === '/api/v1/storage') return Response.json({ storage_list: [{ path: '/usb', available: true, read_only: false }] });
    if (pathname === '/api/v1/files/usb/') return Response.json({ children: [{ type: 'PRINT_FILE', name: 'test file.bgcode', size: stored.length }] });
    if (pathname === resource && method === 'PUT') {
      assert.equal(options.headers.Overwrite, '?0');
      assert.equal(options.headers['Print-After-Upload'], '?0');
      if (stored) return new Response(null, { status: 409 });
      stored = Buffer.from(await new Response(options.body).arrayBuffer());
      assert.equal(Number(options.headers['Content-Length']), stored.length);
      return new Response(null, { status: 201 });
    }
    if (pathname === resource && method === 'GET') return Response.json({ refs: { download: '/api/files/usb/test%20file.bgcode/raw' } });
    if (pathname === '/api/files/usb/test%20file.bgcode/raw') return new Response(stored);
    if (pathname === resource && method === 'POST') state = 'PRINTING';
    else if (pathname === '/api/v1/job/9/pause' && method === 'PUT') state = 'PAUSED';
    else if (pathname === '/api/v1/job/9/resume' && method === 'PUT') state = 'PRINTING';
    else if (pathname === '/api/v1/job/9' && method === 'DELETE') state = 'IDLE';
    else throw new Error('unexpected request');
    return new Response(null, { status: 204 });
  };
  const directory = await mkdtemp(join(tmpdir(), 'fabcore-prusa-'));
  ctx.after(() => rm(directory, { recursive: true, force: true }));
  const origin = 'http://127.0.0.1';
  const { server, token } = createFabCore({ origin, directory, activationToken: 'prusa-test',
    fetchFiles: fetcher, readPrusa: machine => readPrusaLink(machine, { fetcher }) });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  ctx.after(() => new Promise(resolve => server.close(resolve)));
  const base = origin + ':' + server.address().port;
  let cookie = '';
  const call = (route, body) => new Promise((resolve, reject) => {
    const req = request(base + route, {
      method: body ? 'POST' : 'GET', headers: { Host: '127.0.0.1', origin, cookie, 'Content-Type': Buffer.isBuffer(body) ? 'application/octet-stream' : 'application/json' },
    }, res => resolve(new Response(res, { status: res.statusCode, headers: res.headers })));
    req.on('error', reject);
    req.end(Buffer.isBuffer(body) ? body : JSON.stringify(body));
  });
  const setup = await call('/api/setup', { token, username: 'admin', password: 'long-prusa-password' });
  cookie = setup.headers.get('set-cookie').split(';')[0];
  const { id } = await (await call('/api/machines', { name: 'Test', origin: 'http://192.168.1.40', kind: 'prusalink', apiKey: 'test-prusa' })).json();
  const root = '/api/machines/' + id, upload = root + '/files?name=test%20file.bgcode';
  const bytes = Buffer.from([71, 67, 68, 69, 0, 255]);
  assert.deepEqual(await (await call(upload, bytes)).json(), { path });
  assert.equal(state, 'IDLE');
  assert.equal((await (await call(upload, bytes)).json()).error, 'file-exists');
  assert.equal((await (await call(root + '/files')).json()).files[0].path, path);
  const file = root + '/file?path=' + encodeURIComponent(path);
  assert.equal((await call(file)).status, 400);
  assert.deepEqual(Buffer.from(await (await call(file + '&download=1')).arrayBuffer()), bytes);
  assert.equal((await call(root + '/print', { path })).status, 400);
  assert.equal((await call(root + '/print', { path, confirm: true })).status, 200);
  const command = action => call(root + '/command', { action, confirm: true });
  assert.equal((await command('pause')).status, 200);
  assert.equal((await command('resume')).status, 200);
  replaced = true;
  assert.equal((await command('stop')).status, 409);
  replaced = false;
  assert.equal((await command('stop')).status, 200);
  assert.deepEqual(writes, ['PUT ' + resource, 'PUT ' + resource, 'POST ' + resource, 'PUT /api/v1/job/9/pause', 'PUT /api/v1/job/9/resume', 'DELETE /api/v1/job/9']);
});
