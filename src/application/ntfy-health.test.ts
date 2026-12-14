import test from 'node:test';
import assert from 'node:assert/strict';
import { createNtfyHealth } from './ntfy-health.ts';

test('surveillance ntfy : deux échecs de suite avant « en panne », une alerte par épisode, retour signalé', () => {
  const changes: Array<[string, string | null]> = [];
  let clock = Date.parse('2026-12-14T20:00:00Z');
  const health = createNtfyHealth({ now: () => new Date(clock += 1000), onChange: (state, issue) => changes.push([state, issue]) });
  assert.equal(health.status(true).state, 'unknown');
  assert.equal(health.status(false).state, 'off');
  health.observe(true);
  assert.equal(health.status(true).state, 'ok');
  health.observe(false);
  assert.equal(health.status(true).state, 'ok', 'un seul échec : pas encore en panne');
  assert.equal(health.status(true).issue, 'unreachable');
  health.observe(false, 'rejected');
  health.observe(false);
  assert.deepEqual(changes, [['failing', 'rejected']]);
  const failing = health.status(true);
  assert.equal(failing.state, 'failing');
  assert.ok(failing.lastSuccess! < failing.lastFailure!);
  health.observe(true);
  assert.deepEqual(changes, [['failing', 'rejected'], ['ok', null]]);
  assert.equal(health.status(true).issue, null);
  health.reset();
  assert.deepEqual(health.status(true), { state: 'unknown', checkedAt: null, lastSuccess: null, lastFailure: null, issue: null });
});
