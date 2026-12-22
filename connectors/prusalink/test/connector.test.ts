import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createPrusaLinkServices, type PrusaLinkFetch, type PrusaLinkPorts } from '../src/index.ts';

const machine = { origin: 'http://192.168.1.41', apiKey: 'prusa-test-key' };
const ports: PrusaLinkPorts = {
  readResponse: response => response.json() as Promise<unknown>,
  validOrigin: origin => origin.startsWith('http://192.168.') ? origin : null,
  filePath: path => typeof path === 'string' && /^[a-zA-Z0-9_/-]+[.]gcode$/.test(path) ? path : null,
  encodePath: path => path.split('/').map(encodeURIComponent).join('/'),
};
const api = createPrusaLinkServices(ports);
const replies = (routes: Record<string, Response | ((method: string) => Response)>, calls: string[] = []): PrusaLinkFetch => async (url, options) => {
  const method = options.method ?? 'GET';
  calls.push(`${method} ${new URL(url).pathname}`);
  assert.equal(options.redirect, 'error');
  assert.equal((options.headers as Record<string, string>)['X-Api-Key'], machine.apiKey);
  const route = routes[new URL(url).pathname];
  if (!route) throw new Error('unexpected ' + url);
  return typeof route === 'function' ? route(method) : route.clone();
};

test('PrusaLink typé : statut, détails du fichier facultatifs et refus d’accès', async () => {
  const printing = await api.readPrusaLink(machine, { fetcher: replies({
    '/api/v1/status': Response.json({ printer: { state: 'PRINTING', temp_nozzle: 215.5, temp_bed: 60 }, job: { progress: 33.4 } }),
    '/api/v1/job': Response.json({ file: { display_name: 'Benchy.gcode' } }),
  }) });
  assert.deepEqual(printing, { status: 'printing', issue: null, nozzle: 215.5, bed: 60, progress: 33, file: 'Benchy.gcode' });
  const noDetails = await api.readPrusaLink(machine, { fetcher: replies({
    '/api/v1/status': Response.json({ printer: { state: 'PAUSED' }, job: { progress: 'x' } }),
    '/api/v1/job': () => { throw new Error('reset'); },
  }) });
  assert.deepEqual(noDetails, { status: 'paused', issue: null, nozzle: null, bed: null, progress: 0, file: '' });
  assert.equal((await api.readPrusaLink(machine, { fetcher: replies({ '/api/v1/status': new Response(null, { status: 401 }) }) })).issue, 'prusalink-access');
  assert.equal((await api.readPrusaLink(machine, { fetcher: replies({ '/api/v1/status': Response.json({ printer: { state: 'ATTENTION' } }) }) })).issue, 'prusalink-printer-error');
  assert.equal((await api.readPrusaLink(machine, { fetcher: replies({ '/api/v1/status': Response.json({ printer: { state: 'NEW' } }) }) })).issue, 'prusalink-response');
});

test('PrusaLink typé : commande ciblée sur la tâche courante, sans renvoi', async () => {
  const calls: string[] = [];
  let status = 204;
  const ops = api.createPrusaOperations(replies({
    '/api/v1/job': Response.json({ id: 12 }),
    '/api/v1/job/12': () => new Response(null, { status }),
    '/api/v1/job/12/pause': () => new Response(null, { status }),
  }, calls));
  assert.equal(await ops.command(machine, 'stop'), true);
  assert.equal(await ops.command(machine, 'pause'), true);
  assert.deepEqual(calls, ['GET /api/v1/job', 'DELETE /api/v1/job/12', 'GET /api/v1/job', 'PUT /api/v1/job/12/pause']);
  status = 500;
  await assert.rejects(ops.command(machine, 'pause'), /command-unconfirmed/);
  assert.equal(calls.filter(call => call.startsWith('PUT')).length, 2, 'aucun renvoi après une erreur serveur');
  assert.equal(await ops.command(machine, 'home'), false);
  const idle = api.createPrusaOperations(replies({ '/api/v1/job': Response.json({}) }, calls));
  const before = calls.length;
  assert.equal(await idle.command(machine, 'pause'), false, 'pas de tâche, pas de commande');
  assert.equal(calls.length, before + 1);
});

test('PrusaLink typé : inventaire des stockages disponibles et téléchargement limité à la machine', async () => {
  const ops = api.createPrusaOperations(replies({
    '/api/v1/storage': Response.json({ storage_list: [{ path: '/usb/', available: true }, { path: '/local', available: false }, { path: '../x' }] }),
    '/api/v1/files/usb/': Response.json({ children: [{ name: 'cube', type: 'PRINT_FILE', size: 7, m_timestamp: 3 }, { name: 'parts', type: 'FOLDER' }, { name: 'a/b', type: 'PRINT_FILE' }] }),
    '/api/v1/files/usb/parts/': Response.json({ children: [] }),
    '/api/v1/files/usb/cube': Response.json({ refs: { download: 'http://evil.example/usb/cube' } }),
  }));
  assert.deepEqual(await ops.files.list(machine), [], 'les noms sans extension G-code reconnue sont ignorés');
  await assert.rejects(ops.files.download(machine, 'usb/cube'), /invalid-download/, 'jamais de téléchargement hors de la machine');
});

test('PrusaLink refuse une tâche disparue, remplacée, terminée ou incompatible avec la commande', async () => {
  for (const job of [null, { id: -1 }, { id: 8 }, { id: 7, state: 'PAUSED' }, { id: 7, state: 'FINISHED' }]) {
    const calls: string[] = [];
    const ops = api.createPrusaOperations(replies({ '/api/v1/job': job ? Response.json(job) : new Response(null, { status: 204 }) }, calls));
    assert.equal(await ops.command(machine, 'pause', 7), false);
    assert.deepEqual(calls, ['GET /api/v1/job']);
  }
  const changed = await api.readPrusaLink(machine, { fetcher: replies({
    '/api/v1/status': Response.json({ printer: { state: 'PRINTING' }, job: { id: 7 } }),
    '/api/v1/job': Response.json({ id: 8, file: { name: 'other.gcode' } }),
  }) });
  assert.equal(changed.status, 'connecting');
  assert.equal(changed.file, '');
});

test('PrusaLink accepte les deux formats de téléchargement et refuse toute autre ressource', async () => {
  for (const download of ['/api/files/local/part.gcode/raw', '/local/part.gcode', '/local/other.gcode', 'http://example.org/local/part.gcode', '/api/v1/job']) {
    const calls: string[] = [];
    const { files } = api.createPrusaOperations(replies({
      '/api/v1/files/local/part.gcode': Response.json({ refs: { download } }),
      [download]: new Response('G4'),
    }, calls));
    if (download.startsWith('/api/files/') || download === '/local/part.gcode') {
      assert.equal(await (await files.download(machine, 'local/part.gcode')).text(), 'G4');
    } else {
      await assert.rejects(files.download(machine, 'local/part.gcode'), /invalid-download/);
      assert.equal(calls.length, 1);
    }
  }
});

test('PrusaLink filtre les dossiers et supports et ne démarre pas après envoi', async () => {
  const calls: string[] = [];
  const { files } = api.createPrusaOperations(replies({
    '/api/v1/storage': Response.json({ storage_list: [
      { path: '/usb', available: true, read_only: true }, { path: '/local', available: true, read_only: false, free_space: 1 },
    ] }),
    '/api/v1/files/usb/': Response.json({ children: [{ name: '..', type: 'FOLDER' }, { name: 'fake.gcode', type: 'FIRMWARE' }] }),
    '/api/v1/files/local/': Response.json({ children: [{ name: 'real.gcode', type: 'PRINT_FILE', size: 'invalid' }] }),
  }, calls));
  assert.deepEqual(await files.list(machine), [{ path: 'local/real.gcode', size: null, modified: null, storage: 'internal' }]);
  assert.equal(await files.upload(machine, 'part.gcode', 'G4', 2), null);
  assert.equal(await files.start(machine, '../part.gcode'), false);
  assert.equal(await files.upload(machine, 'dir/part.gcode', 'G4', 2), null);
  assert.equal(calls.some(call => !call.startsWith('GET ')), false);
});

test('PrusaLink ne répète pas un envoi dont le résultat est inconnu', async () => {
  for (const failure of ['network', 'server']) {
    let uploads = 0;
    const { files } = api.createPrusaOperations(async (url, options) => {
      if (url.endsWith('/storage')) return Response.json({ storage_list: [{ path: '/local', available: true, read_only: false }] });
      uploads++;
      assert.equal(options.method, 'PUT');
      if (failure === 'network') throw new TypeError('connection lost');
      return new Response(null, { status: 503 });
    });
    await assert.rejects(files.upload(machine, 'part.gcode', 'G4', 2), /upload-unknown/);
    assert.equal(uploads, 1);
  }
});

test('PrusaLink (MVP-06.1) : time_printing et time_remaining de /api/v1/status, en secondes', async () => {
  const read = (state: string, job: Record<string, unknown>) => api.readPrusaLink(machine, { fetcher: replies({
    '/api/v1/status': Response.json({ printer: { state }, job: { progress: 40, ...job } }),
    '/api/v1/job': Response.json({ file: { display_name: 'Benchy.gcode' } }),
  }) });
  const printing = await read('PRINTING', { time_printing: 526, time_remaining: 520 });
  assert.equal(printing.elapsedSeconds, 526); assert.equal(printing.remainingSeconds, 520);
  const finished = await read('FINISHED', { time_printing: 526, time_remaining: 0 });
  assert.equal('elapsedSeconds' in finished || 'remainingSeconds' in finished, false, 'rien hors fabrication');
  assert.equal('remainingSeconds' in await read('PAUSED', { time_printing: 10, time_remaining: 99e9 }), false, 'valeur aberrante ignorée');
});
