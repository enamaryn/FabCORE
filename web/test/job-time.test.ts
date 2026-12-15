// MVP-06.1 : durée écoulée et temps restant estimé, sans valeur inventée quand les données manquent.
import test from 'node:test';
import assert from 'node:assert/strict';
import { formatDuration, jobTime } from '../src/job-time.ts';

const now = Date.parse('2026-12-15T12:00:00Z');
const job = (minutes: number, approximate = false) => ({ startedAt: new Date(now - minutes * 60_000).toISOString(), approximate });

test('écoulé depuis le début observé, restant proportionnel à la progression', () => {
  assert.deepEqual(jobTime({ status: 'printing', job: job(30), progress: 25 }, now), { elapsed: 1800, approximate: false, remaining: 5400 });
  // En pause : écoulé seulement, la projection n'a pas de sens.
  assert.deepEqual(jobTime({ status: 'paused', job: job(30), progress: 25 }, now), { elapsed: 1800, approximate: false, remaining: null });
});

test('aucune estimation sans progression fiable ni début exact', () => {
  assert.equal(jobTime({ status: 'printing', job: job(10), progress: 2 }, now)?.remaining, null, 'départ et chauffe');
  assert.equal(jobTime({ status: 'printing', job: job(10), progress: 50, progressKnown: false }, now)?.remaining, null);
  assert.equal(jobTime({ status: 'printing', job: job(10), progress: null }, now)?.remaining, null);
  assert.deepEqual(jobTime({ status: 'printing', job: job(10, true), progress: 50 }, now), { elapsed: 600, approximate: true, remaining: null });
});

test('rien hors fabrication, sans début ou avec une date incohérente', () => {
  assert.equal(jobTime({ status: 'ready', job: job(10), progress: 50 }, now), null);
  assert.equal(jobTime({ status: 'printing', progress: 50 }, now), null);
  assert.equal(jobTime({ status: 'printing', job: { startedAt: 'demain', approximate: false }, progress: 50 }, now), null);
  assert.equal(jobTime({ status: 'printing', job: job(-10), progress: 50 }, now), null);
});

test('durées lisibles', () => {
  assert.deepEqual([formatDuration(42), formatDuration(720), formatDuration(7500)], ['42 s', '12 min', '2 h 05']);
});
