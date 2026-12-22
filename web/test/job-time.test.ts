// MVP-06.1 : durée écoulée et temps restant estimé, sans valeur inventée quand les données manquent.
import test from 'node:test';
import assert from 'node:assert/strict';
import { formatDuration, jobTime } from '../src/job-time.ts';

const now = Date.parse('2026-12-15T12:00:00Z');
const job = (minutes: number, approximate = false) => ({ startedAt: new Date(now - minutes * 60_000).toISOString(), approximate });

test('écoulé depuis le début observé, restant proportionnel à la progression', () => {
  assert.deepEqual(jobTime({ status: 'printing', job: job(30), progress: 25 }, now), { elapsed: 1800, approximate: false, remaining: 5400, estimated: true });
  // En pause : écoulé seulement, la projection n'a pas de sens.
  assert.deepEqual(jobTime({ status: 'paused', job: job(30), progress: 25 }, now), { elapsed: 1800, approximate: false, remaining: null, estimated: false });
});

test('aucune estimation sans progression fiable ni début exact', () => {
  assert.equal(jobTime({ status: 'printing', job: job(10), progress: 2 }, now)?.remaining, null, 'départ et chauffe');
  assert.equal(jobTime({ status: 'printing', job: job(10), progress: 50, progressKnown: false }, now)?.remaining, null);
  assert.equal(jobTime({ status: 'printing', job: job(10), progress: null }, now)?.remaining, null);
  assert.deepEqual(jobTime({ status: 'printing', job: job(10, true), progress: 50 }, now), { elapsed: 600, approximate: true, remaining: null, estimated: false });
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

test('durées données par la machine prioritaires, prolongées depuis le relevé pendant l’impression', () => {
  const checkedAt = new Date(now - 60_000).toISOString();
  // OctoPrint / PrusaLink : écoulé et restant natifs, relevés il y a une minute.
  assert.deepEqual(jobTime({ status: 'printing', job: job(10, true), progress: 50, elapsedSeconds: 3000, remainingSeconds: 1200, checkedAt }, now),
    { elapsed: 3060, approximate: false, remaining: 1140, estimated: false });
  // En pause, les valeurs relevées restent telles quelles.
  assert.deepEqual(jobTime({ status: 'paused', progress: 50, elapsedSeconds: 3000, remainingSeconds: 1200, checkedAt }, now),
    { elapsed: 3000, approximate: false, remaining: 1200, estimated: false });
  // Bambu : restant natif, écoulé observé par FabCore ; aucun restant négatif.
  assert.deepEqual(jobTime({ status: 'printing', job: job(30), progress: 25, remainingSeconds: 30, checkedAt }, now),
    { elapsed: 1800, approximate: false, remaining: 0, estimated: false });
  // Bambu sans début observé : restant seul.
  assert.deepEqual(jobTime({ status: 'printing', progress: 25, remainingSeconds: 600 }, now), { elapsed: null, approximate: false, remaining: 600, estimated: false });
  // Klipper : écoulé natif (exact même si FabCore a vu la fabrication en cours de route), restant estimé d'après lui.
  assert.deepEqual(jobTime({ status: 'printing', job: job(5, true), progress: 50, elapsedSeconds: 1200, checkedAt: new Date(now).toISOString() }, now),
    { elapsed: 1200, approximate: false, remaining: 1200, estimated: true });
  // Valeurs incohérentes ignorées ; relevé daté du futur non prolongé.
  assert.equal(jobTime({ status: 'printing', progress: 50, elapsedSeconds: -1, remainingSeconds: Number.NaN }, now), null);
  assert.equal(jobTime({ status: 'printing', progress: 50, elapsedSeconds: 100, checkedAt: 'hier' }, now)?.elapsed, 100);
  assert.equal(jobTime({ status: 'ready', progress: 50, elapsedSeconds: 100, remainingSeconds: 100 }, now), null);
});
