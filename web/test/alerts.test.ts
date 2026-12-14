import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApi } from '../src/api.ts';
import { parseRoute } from '../src/route.ts';
import { subscribeFleet, type EventStream } from '../src/events.ts';

const json = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8')) as Record<string, unknown>;

test('centre de notifications : route, appels API et réponse vérifiée', async () => {
  assert.deepEqual(parseRoute('#alerts'), { kind: 'alerts' });
  const calls: Array<[string, string | undefined]> = [];
  const list = { alerts: [{ id: 'x', at: '2026-12-14T18:00:00.000Z', kind: 'job-finished', machineId: 'm', name: 'Voron', file: null, issue: null, delivery: 'sent', channels: ['ntfy'], read: false }], unread: 1 };
  const api = createApi(async (url, init) => { calls.push([String(url), init?.method]); return Response.json(list); });
  assert.deepEqual(await api.alerts(), list);
  await api.markAlertsRead();
  assert.deepEqual(calls, [['/api/alerts', undefined], ['/api/alerts/read', 'POST']]);
  await assert.rejects(createApi(async () => Response.json({})).alerts(), /response/);
});

test('préférences des alertes : compte et routage par canal', async () => {
  const calls: Array<[string, string | undefined, string | undefined]> = [];
  const filter = { kinds: ['job-error'], muted: ['m'] };
  const routing = { ntfy: filter, smtp: { kinds: ['job-finished'], muted: [] } };
  const api = createApi(async (url, init) => {
    calls.push([String(url), init?.method, typeof init?.body === 'string' ? init.body : undefined]);
    return Response.json(String(url).endsWith('routing') ? routing : { alerts: [], unread: 0, preferences: filter });
  });
  assert.deepEqual((await api.setAlertPreferences(filter)).preferences, filter);
  assert.deepEqual(await api.alertRouting(), routing);
  assert.deepEqual(await api.setAlertRouting(routing), routing);
  assert.deepEqual(calls.map(([url, method]) => [url, method]), [['/api/alerts/preferences', 'POST'], ['/api/alerts/routing', undefined], ['/api/alerts/routing', 'POST']]);
  assert.deepEqual(JSON.parse(calls[0]?.[2] ?? '{}'), filter);
  await assert.rejects(createApi(async () => Response.json({ ntfy: {} })).alertRouting(), /response/);
});

test('centre de notifications : relu sur alert.created et après resync, sur la même connexion SSE', () => {
  const listeners = new Map<string, () => void>();
  let opened = 0;
  const stream: EventStream = { readyState: 1, onopen: null, onerror: null, addEventListener: (type, callback) => { listeners.set(type, callback); }, close() {} };
  let alerts = 0, fleet = 0;
  const stop = subscribeFleet({ invalidate: () => { fleet++; }, alert: () => { alerts++; }, open: () => { opened++; return stream; } });
  listeners.get('alert.created')?.();
  listeners.get('resync')?.();
  stop();
  listeners.get('alert.created')?.();
  assert.equal(opened, 1);
  assert.equal(alerts, 2);
  assert.equal(fleet, 1);
});

test('centre de notifications : libellés FR/EN à parité', () => {
  const keys = (value: unknown, prefix = ''): string[] => typeof value === 'object' && value !== null
    ? Object.entries(value).flatMap(([key, child]) => keys(child, prefix + key + '.')) : [prefix];
  assert.deepEqual(keys(json('../locales/en/alerts.json')).sort(), keys(json('../locales/fr/alerts.json')).sort());
  for (const kind of ['job-finished', 'job-error', 'machine-offline', 'machine-online']) assert.ok(((json('../locales/fr/alerts.json').kind) as Record<string, string>)[kind]);
});
