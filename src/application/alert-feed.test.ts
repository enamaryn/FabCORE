import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { alertKinds, createAlertFeed } from './alert-feed.ts';
import { writeFileSync, mkdirSync } from 'node:fs';
import type { Alert } from './alerts.ts';

const alert = (machineId: string, at: string, kind: Alert['kind'] = 'job-finished'): Alert => ({ kind, machineId, name: 'Machine ' + machineId, file: null, issue: null, at });

test('centre de notifications : non lues par compte, filtre des machines, reprise après redémarrage', ctx => {
  const directory = mkdtempSync(join(tmpdir(), 'fabcore-alert-feed-'));
  ctx.after(() => rmSync(directory, { recursive: true, force: true }));
  let clock = '2026-12-14T18:00:10.000Z';
  const feed = createAlertFeed({ directory, now: () => new Date(clock) });
  feed.record(alert('a', '2026-12-14T18:00:01.000Z'), 'sent', ['ntfy']);
  feed.record(alert('b', '2026-12-14T18:00:02.000Z', 'job-error'), 'unrouted');
  const all = () => true;
  assert.deepEqual(feed.list('admin', all).alerts.map(entry => [entry.machineId, entry.delivery, entry.read]), [['b', 'unrouted', false], ['a', 'sent', false]]);
  assert.equal(feed.list('admin', all).unread, 2);
  assert.equal(feed.list('julie', id => id === 'a').unread, 1, 'opérateur : seulement ses machines');
  assert.deepEqual(feed.list('julie', id => id === 'a').alerts.map(entry => entry.machineId), ['a']);

  feed.markRead('admin');
  assert.equal(feed.list('admin', all).unread, 0);
  assert.equal(feed.list('julie', all).unread, 2, 'la marque est propre au compte');
  feed.markRead('julie', '2026-12-14T18:00:01.000Z');
  assert.deepEqual(feed.list('julie', all).alerts.map(entry => entry.read), [false, true]);

  clock = '2026-12-14T18:01:00.000Z';
  feed.record(alert('a', '2026-12-14T18:00:30.000Z', 'machine-offline'), 'failed');
  const restarted = createAlertFeed({ directory });
  assert.deepEqual(restarted.list('admin', all).alerts.map(entry => [entry.kind, entry.read]), [['machine-offline', false], ['job-error', true], ['job-finished', true]]);
  assert.equal(restarted.list('julie', all).unread, 2);
  assert.doesNotMatch(readFileSync(join(directory, 'alerts', 'alerts.log'), 'utf8'), /@|secret/);
});

test('centre de notifications : sans dossier, historique en mémoire seulement', () => {
  const feed = createAlertFeed();
  feed.record(alert('a', '2026-12-14T18:00:01.000Z'), 'sent', ['smtp']);
  assert.deepEqual(feed.list('admin', () => true).alerts[0]?.channels, ['smtp']);
  feed.markRead('admin', 'pas une date');
  assert.equal(feed.list('admin', () => true).unread, 0, 'date invalide : maintenant');
});

test('préférences (MVP-08.3) : affichage par compte, envoi par canal, relus après redémarrage', ctx => {
  const directory = mkdtempSync(join(tmpdir(), 'fabcore-alert-prefs-'));
  ctx.after(() => rmSync(directory, { recursive: true, force: true }));
  const feed = createAlertFeed({ directory });
  feed.record(alert('a', '2026-12-14T18:00:01.000Z'), 'sent', ['ntfy']);
  feed.record(alert('b', '2026-12-14T18:00:02.000Z', 'machine-offline'), 'sent', ['ntfy']);
  const all = () => true;
  assert.deepEqual(feed.list('julie', all).preferences, { kinds: alertKinds, muted: [] }, 'par défaut : tout');
  feed.setPreferences('julie', { kinds: ['job-finished'], muted: ['b'] });
  assert.deepEqual(feed.list('julie', all).alerts.map(entry => entry.machineId), ['a']);
  assert.equal(feed.list('julie', all).unread, 1);
  assert.equal(feed.list('admin', all).alerts.length, 2, 'les préférences sont propres au compte');

  assert.equal(feed.routes('ntfy', { kind: 'job-error', machineId: 'a' }), true);
  feed.setRouting({ ntfy: { kinds: ['job-error'], muted: [] }, smtp: { kinds: ['job-finished', 'job-error'], muted: ['a'] } });
  assert.equal(feed.routes('ntfy', { kind: 'job-finished', machineId: 'a' }), false);
  assert.equal(feed.routes('smtp', { kind: 'job-finished', machineId: 'a' }), false, 'machine coupée');
  assert.equal(feed.routes('smtp', { kind: 'job-finished', machineId: 'b' }), true);

  const restarted = createAlertFeed({ directory });
  assert.deepEqual(restarted.preferences('julie'), { kinds: ['job-finished'], muted: ['b'] });
  assert.deepEqual(restarted.routing().smtp, { kinds: ['job-finished', 'job-error'], muted: ['a'] });
});

test('préférences : formes invalides refusées', async () => {
  const { alertFilter } = await import('./alert-feed.ts');
  assert.equal(alertFilter({ kinds: ['inconnu'], muted: [] }), null);
  assert.equal(alertFilter({ kinds: [], muted: ['../x'] }), null);
  assert.equal(alertFilter('x'), null);
  assert.deepEqual(alertFilter({ kinds: ['machine-online', 'job-finished'], muted: ['m', 'm'] }), { kinds: ['job-finished', 'machine-online'], muted: ['m'] });
});

test('préférences enregistrées avant MVP-08.1 complet : nouveaux types retenus, choix ultérieurs conservés', ctx => {
  const directory = mkdtempSync(join(tmpdir(), 'fabcore-alert-upgrade-'));
  ctx.after(() => rmSync(directory, { recursive: true, force: true }));
  mkdirSync(join(directory, 'alerts'));
  writeFileSync(join(directory, 'alerts', 'preferences.json'), JSON.stringify({ julie: { kinds: ['job-error'], muted: [] } }));
  writeFileSync(join(directory, 'alerts', 'routing.json'), JSON.stringify({ ntfy: { kinds: ['job-finished'], muted: [] }, smtp: { kinds: [], muted: [] } }));
  const feed = createAlertFeed({ directory });
  assert.deepEqual(feed.preferences('julie').kinds, ['job-error', 'temperature-abnormal', 'intervention-required']);
  assert.deepEqual(feed.routing().ntfy.kinds, ['job-finished', 'temperature-abnormal', 'intervention-required']);
  feed.setPreferences('julie', { kinds: ['job-error'], muted: [] });
  feed.setRouting({ ntfy: { kinds: ['job-finished'], muted: [] }, smtp: { kinds: [], muted: [] } });
  const restarted = createAlertFeed({ directory });
  assert.deepEqual(restarted.preferences('julie').kinds, ['job-error'], 'choix enregistré après la mise à jour : conservé');
  assert.deepEqual(restarted.routing().smtp.kinds, []);
});
