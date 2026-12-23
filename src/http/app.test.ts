import assert from 'node:assert/strict';
import type { IncomingMessage } from 'node:http';
import { test } from 'node:test';
import { createHttpApp, type Viewer } from './app.ts';
import { openApiDocument } from './openapi.ts';
import { migratedRoutes } from './routes/index.ts';

const host = 'fabcore.test';
const viewers: Record<string, Viewer> = {
  admin: { session: 'a', username: 'atelier', role: 'admin' },
  observer: { session: 'o', username: 'lecture', role: 'observer' },
};
const viewer = (request: IncomingMessage) => viewers[String(request.headers.cookie ?? '')] ?? null;
let failures = 0;
let storage: () => Promise<void> = async () => undefined;
function build(view: () => Record<string, unknown> = () => ({ events: [] })) {
  return createHttpApp({ allowedHost: host, origin: 'http://fabcore.test', limit: () => true, viewer, onFailure: () => { failures += 1; } }, migratedRoutes({
    projects: { list: () => ({ version: 1, projects: [], work: [] }), create: async () => { throw new Error('unused'); }, update: async () => { throw new Error('unused'); }, beginExecution: async () => { throw new Error('unused'); }, finishExecution: async () => { throw new Error('unused'); }, observeExecution: async () => { throw new Error('unused'); }, previewReplan: async () => { throw new Error('unused'); }, applyReplan: async () => { throw new Error('unused'); }, saveWork: async () => { throw new Error('unused'); } },
    accounts: { enrollment: async () => ({ active: false }), checkSetup: async () => ({ oidc: 'disabled' as const }), installed: () => true, setup: async () => { throw new Error('unused'); }, login: async () => { throw new Error('unused'); }, logout: () => ({ body: { authenticated: false as const }, cookie: '' }), addObserver: async () => ({ username: 'x' }), users: () => ({ users: [], invitations: [] }), invite: async () => { throw new Error('unused'); }, resetLink: async () => { throw new Error('unused'); }, cancelInvitation: async () => { throw new Error('unused'); }, inspectInvitation: () => { throw new Error('unused'); }, acceptInvitation: async () => { throw new Error('unused'); }, setDisabled: async () => { throw new Error('unused'); }, removeTotp: async () => { throw new Error('unused'); }, setAccess: async () => { throw new Error('unused'); }, groups: () => ({ groups: [] }), saveGroup: async () => { throw new Error('unused'); }, deleteGroup: async () => { throw new Error('unused'); }, setPreferences: async () => { throw new Error('unused'); } },
    session: { installed: () => true, oidcEnabled: () => false, viewer },
    diagnostics: { view, fleet: () => [{ id: 'm1', name: 'P2S' }] },
    audit: { read: () => ({ entries: [], storage: 'memory' }) },
    history: { read: () => ({ entries: [], storage: 'memory' }) },
    library: { list: () => ({ files: [], limits: { fileLimit: 0, quota: 0, used: 0 }, canUpload: false }), remove: () => ({ files: [], limits: { fileLimit: 0, quota: 0, used: 0 }, canUpload: false }), send: async () => ({ path: '', destination: '' }), upload: () => {}, download: () => {} },
    slicer: { status: () => ({ installed: false, canSlice: false, printers: [] }), options: () => { throw new Error('missing'); }, job: () => ({ job: null }), start: () => { throw new Error('missing'); }, cancel: () => { throw new Error('missing'); } },
    alerts: { list: () => ({ alerts: [], unread: 0, preferences: { kinds: [], muted: [] } }), markRead: () => ({ alerts: [], unread: 0, preferences: { kinds: [], muted: [] } }), setPreferences: () => ({ alerts: [], unread: 0, preferences: { kinds: [], muted: [] } }), routing: () => ({ ntfy: { kinds: [], muted: [] }, smtp: { kinds: [], muted: [] } }), setRouting: () => ({ ntfy: { kinds: [], muted: [] }, smtp: { kinds: [], muted: [] } }), push: { status: () => ({ publicKey: '', devices: [] }), subscribe: () => ({ publicKey: '', devices: [] }), unsubscribe: () => ({ publicKey: '', devices: [] }), test: async () => ({ sent: 0, failed: 0 }) } },
    health: { storage: () => storage(), uptimeSeconds: () => 42.7 },
    fleet: { list: async () => [] },
    machines: { write: async () => null, spool: () => ({ manualSpool: null }), networks: () => ({ networks: [] }), catalog: () => ({ connectors: [] }), discover: async () => null },
    oidcSettings: { view: () => { throw new Error('unused'); }, check: async () => { throw new Error('unused'); }, save: async () => { throw new Error('unused'); }, mode: async () => { throw new Error('unused'); }, linkAdmin: async () => { throw new Error('unused'); } },
    notifications: { view: () => ({ ntfy: { mode: 'off' }, smtp: { enabled: false }, internal: null }), save: () => { throw new Error('unused'); }, test: async () => ({ accepted: true as const }), check: async () => ({ ntfy: { mode: 'off' }, smtp: { enabled: false }, internal: null }) },
    events: { stream: () => undefined },
    version: { status: async () => ({ current: null, latest: null, updateAvailable: false, checkedAt: null }) },
    operations: { klipperConfig: () => undefined, tramming: () => undefined, camera: () => undefined, command: () => undefined, controls: () => undefined, terminal: () => undefined, files: () => undefined },
    pages: { asset: () => undefined, oidc: () => undefined },
    logs: { machine: () => null, machineLog: () => '' },
  }));
}
const get = (http: ReturnType<typeof build>, url: string, cookie?: string, requestHost = host) =>
  http.app.inject({ method: 'GET', url, headers: { host: requestHost, ...(cookie ? { cookie } : {}) } });

test('socle HTTP : en-têtes de sécurité, refus d’hôte et format d’erreur du POC', async () => {
  const http = build();
  await http.ready;
  const session = await get(http, '/api/session');
  assert.equal(session.statusCode, 200);
  assert.equal(session.headers['cache-control'], 'no-store');
  assert.equal(session.headers['x-content-type-options'], 'nosniff');
  assert.equal(session.headers['referrer-policy'], 'no-referrer');
  assert.match(String(session.headers['content-security-policy']), /frame-ancestors 'none'/);
  // Aperçu caméra React : image JPEG lue en blob ; seules les images y ont droit, pas les scripts.
  assert.match(String(session.headers['content-security-policy']), /img-src 'self' blob:;/);
  assert.doesNotMatch(String(session.headers['content-security-policy']), /script-src[^;]*blob:/);
  assert.match(String(session.headers['content-type']), /^application\/json; charset=utf-8/);
  assert.deepEqual(session.json(), { installed: true, authenticated: false, username: null });
  const wrongHost = await get(http, '/api/session', undefined, 'evil.test');
  assert.equal(wrongHost.statusCode, 421);
  assert.deepEqual(wrongHost.json(), { error: 'host' });
  assert.equal(wrongHost.headers['cache-control'], 'no-store', 'en-têtes posés même en refus');
  assert.deepEqual((await get(http, '/api/session', 'observer')).json(), { installed: true, authenticated: true, username: 'lecture', role: 'observer' });
  await http.close();
});

test('socle HTTP : garde administrateur et erreur interne sans détail', async () => {
  const http = build(() => { throw new Error('secret-path /var/lib/fabcore'); });
  await http.ready;
  assert.deepEqual((await get(http, '/api/diagnostics')).json(), { error: 'sign-in' });
  assert.equal((await get(http, '/api/diagnostics')).statusCode, 401);
  const observer = await get(http, '/api/diagnostics', 'observer');
  assert.equal(observer.statusCode, 403);
  assert.deepEqual(observer.json(), { error: 'forbidden' });
  const failed = await get(http, '/api/diagnostics', 'admin');
  assert.equal(failed.statusCode, 500);
  assert.deepEqual(failed.json(), { error: 'internal' }, 'aucun message interne exposé');
  assert.equal(failures, 1, 'erreur interne signalée au diagnostic');
  await http.close();
});

test('socle HTTP : le diagnostic conserve tout le contenu produit et la liste du parc', async () => {
  const http = build(() => ({ events: [{ area: 'server', code: 'started' }], counters: { mqtt: 2 } }));
  await http.ready;
  assert.deepEqual((await get(http, '/api/diagnostics', 'admin')).json(), {
    events: [{ area: 'server', code: 'started' }], counters: { mqtt: 2 }, fleet: [{ id: 'm1', name: 'P2S' }],
  });
  await http.close();
});

test('socle HTTP : chaîne de requête refusée hors routes prévues, repli et mode brut', async () => {
  const fallbacks: string[] = [];
  let failures = 0;
  const http = createHttpApp({ allowedHost: host, origin: 'http://fabcore.test', limit: () => true, viewer, onFailure: () => { failures += 1; },
    fallback: (request, response) => { fallbacks.push(`${request.method} ${request.url}`); response.writeHead(405, { 'Content-Type': 'application/json; charset=utf-8' }); response.end('{"error":"missing"}'); } }, [
    (app, guards) => {
      app.route({ method: 'POST', url: '/flux', config: { query: true }, onRequest: guards.raw(async (request, response) => {
        const chunks: Buffer[] = [];
        for await (const chunk of request) chunks.push(chunk as Buffer);
        response.writeHead(201, { 'Content-Type': 'text/plain' });
        response.end(`${Buffer.concat(chunks).length} ${request.url}`);
      }, request => guards.admin(request)), handler: async () => undefined });
      app.get('/casse', { onRequest: guards.raw(() => { throw new Error('/var/lib/secret'); }) }, async () => undefined);
    },
  ]);
  await http.ready;
  assert.deepEqual([(await get(http, '/casse?x=1')).statusCode, (await get(http, '/casse?x=1')).json()], [404, { error: 'missing' }], 'requête non prévue : 404 comme le POC');
  const unknown = await http.app.inject({ method: 'POST', url: '/inconnue', headers: { host, 'content-type': 'application/json' }, payload: '{' });
  assert.equal(unknown.statusCode, 405, 'repli avant lecture du corps invalide');
  assert.equal(unknown.headers['cache-control'], 'no-store', 'en-têtes posés sur le repli');
  assert.deepEqual(fallbacks, ['POST /inconnue']);
  const denied = await http.app.inject({ method: 'POST', url: '/flux?name=a', headers: { host, cookie: 'observer', 'content-type': 'application/octet-stream' }, payload: 'G28' });
  assert.deepEqual([denied.statusCode, denied.json()], [403, { error: 'forbidden' }], 'garde appliquée avant le gestionnaire brut');
  const streamed = await http.app.inject({ method: 'POST', url: '/flux?name=a', headers: { host, cookie: 'admin', 'content-type': 'application/octet-stream' }, payload: Buffer.alloc(70_000) });
  assert.deepEqual([streamed.statusCode, streamed.body], [201, '70000 /flux?name=a'], 'corps brut intact, au-delà de la limite JSON');
  assert.equal(streamed.headers['x-content-type-options'], 'nosniff');
  const broken = await get(http, '/casse');
  assert.deepEqual([broken.statusCode, broken.json()], [500, { error: 'internal' }], 'erreur interne sans détail');
  assert.equal(failures, 1);
  await http.close();
});

test('OpenAPI : servi aux sessions valides et identique au document versionné', async () => {
  const http = build();
  await http.ready;
  assert.equal((await get(http, '/api/openapi.json')).statusCode, 401);
  const served = (await get(http, '/api/openapi.json', 'observer')).json() as { paths: Record<string, unknown> };
  assert.ok(['/api/session', '/api/diagnostics', '/api/machines'].every(path => path in served.paths));
  assert.equal('/api/openapi.json' in served.paths, false, 'route interne masquée');
  await http.close();
  const document = await openApiDocument() as { openapi: string; components: { schemas: Record<string, unknown> } };
  assert.equal(document.openapi, '3.1.0');
  assert.ok(document.components.schemas.ErrorBody);
});

test('santé (MVP-03.5) : publique, sans donnée, lisible quel que soit l’hôte, 503 si le stockage ne répond pas', async t => {
  const http = build();
  await http.ready;
  t.after(() => { storage = async () => undefined; });
  const ok = await get(http, '/api/health', undefined, '127.0.0.1:3000');
  assert.equal(ok.statusCode, 200, 'exception au 421 : supervision locale');
  assert.equal(ok.headers['cache-control'], 'no-store');
  assert.deepEqual(ok.json(), { status: 'ok', checks: { storage: 'ok' }, uptimeSeconds: 42 });
  assert.equal((await http.app.inject({ method: 'HEAD', url: '/api/health', headers: { host } })).statusCode, 200);
  assert.equal((await get(http, '/api/health?x=1', undefined, 'evil.test')).statusCode, 421, 'seule l’adresse exacte échappe au contrôle d’hôte');
  assert.equal((await get(http, '/api/session', undefined, '127.0.0.1:3000')).statusCode, 421);
  storage = async () => { throw new Error('storage-unavailable'); };
  const down = await get(http, '/api/health');
  assert.equal(down.statusCode, 503);
  assert.deepEqual(down.json(), { status: 'degraded', checks: { storage: 'unavailable' }, uptimeSeconds: 42 });
});
