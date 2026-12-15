import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHistory, type HistoryJob, type HistoryEvent } from './history.ts';

const clock = () => {
  let time = Date.parse('2026-12-15T10:00:00Z');
  return { now: () => new Date(time), advance: (seconds: number) => { time += seconds * 1000; } };
};

test('historique : une fabrication suivie du début à la fin, issues terminée, échouée, arrêtée', () => {
  const { now, advance } = clock();
  const history = createHistory({ now });
  const voron = { id: 'v', name: 'Voron' };
  history.observe(voron, undefined, 'ready', {});
  history.observe(voron, 'ready', 'printing', { file: 'cube.gcode', progress: 1 });
  advance(600);
  history.observe(voron, 'printing', 'paused', { file: 'cube.gcode', progress: 40 });
  history.observe(voron, 'paused', 'printing', { file: 'cube.gcode', progress: 41 });
  const running = history.read({ type: 'job' }).entries as HistoryJob[];
  assert.deepEqual(running.map(job => [job.outcome, job.file, job.progress]), [['running', 'cube.gcode', 41]]);
  advance(600);
  history.observe(voron, 'printing', 'done', { file: 'cube.gcode', progress: 100 });
  // Arrêt : retour à « disponible » sans fin signalée.
  history.observe(voron, 'done', 'printing', { file: 'gear.gcode', progress: 0 });
  advance(60);
  history.observe(voron, 'printing', 'ready', {});
  // Erreur.
  history.observe(voron, 'ready', 'printing', { file: 'clip.gcode' });
  history.observe(voron, 'printing', 'error', { file: 'clip.gcode' });
  const jobs = history.read({ type: 'job' }).entries as HistoryJob[];
  assert.deepEqual(jobs.map(job => [job.file, job.outcome, job.durationS]), [['clip.gcode', 'failed', 0], ['gear.gcode', 'cancelled', 60], ['cube.gcode', 'finished', 1200]]);
  assert.equal(jobs[2]!.progress, 100);
  assert.equal(jobs[2]!.approximate, undefined);
  const events = history.read({ type: 'event' }).entries as HistoryEvent[];
  assert.deepEqual(events.slice(-3).map(event => [event.kind, event.from, event.status]), [['status', 'paused', 'printing'], ['status', 'printing', 'paused'], ['status', 'ready', 'printing']]);
  assert.deepEqual(history.read({ type: 'job', outcome: 'cancelled' }).entries.map(entry => (entry as HistoryJob).file), ['gear.gcode']);
  assert.deepEqual(history.read({ type: 'job', text: 'CUBE' }).entries.map(entry => (entry as HistoryJob).file), ['cube.gcode']);
});

test('historique : coupure, redémarrage de FabCore, droits, pagination et fichier', ctx => {
  const directory = mkdtempSync(join(tmpdir(), 'fabcore-history-'));
  ctx.after(() => rmSync(directory, { recursive: true, force: true }));
  const { now, advance } = clock();
  const first = createHistory({ directory, now });
  const voron = { id: 'v', name: 'Voron' }, prusa = { id: 'p', name: 'Prusa' };
  // Déjà en cours au démarrage : début approximatif.
  first.observe(voron, undefined, 'printing', { file: 'big.gcode', progress: 30 });
  first.observe(prusa, undefined, 'ready', {});
  // Hors ligne : la fabrication reste ouverte, aucune ligne d'état.
  first.observe(voron, 'printing', 'offline', {});
  first.alert({ kind: 'machine-offline', machineId: 'v', name: 'Voron', file: null, at: now().toISOString() });
  first.command(prusa, 'pause', 'atelier');
  assert.ok(readFileSync(join(directory, 'history', 'running.json'), 'utf8').includes('big.gcode'));

  // Redémarrage : la fabrication ouverte est reprise ; retrouvée disponible après la coupure, issue inconnue.
  advance(3600);
  const second = createHistory({ directory, now });
  assert.equal((second.read({ type: 'job' }).entries[0] as HistoryJob).outcome, 'running');
  second.observe(voron, undefined, 'ready', {});
  const [job] = second.read({ type: 'job' }).entries as HistoryJob[];
  assert.deepEqual([job!.outcome, job!.approximate, job!.durationS], ['interrupted', true, 3600]);

  // Opérateur limité à la Prusa.
  assert.deepEqual(second.read({ scope: new Set(['p']) }).entries.map(entry => [entry.machineId, entry.type === 'event' ? entry.command : null]), [['p', 'pause']]);
  assert.equal(second.read({ scope: new Set() }).entries.length, 0);
  // Pagination par date et filtre par type d'événement.
  const all = second.read({});
  assert.equal(all.storage, 'file');
  const page = second.read({ limit: 1 });
  assert.equal(page.entries.length, 1);
  const older = second.read({ before: page.entries[0]!.at });
  assert.ok(older.entries.every(entry => entry.at < page.entries[0]!.at));
  assert.deepEqual(second.read({ kind: 'alert' }).entries.map(entry => (entry as HistoryEvent).alert), ['machine-offline']);
  // Machine supprimée : sa fabrication ouverte est close, l'historique reste.
  second.observe(prusa, 'ready', 'printing', { file: 'part.gcode' });
  second.forget('p');
  assert.equal((second.read({ machine: 'p', type: 'job' }).entries[0] as HistoryJob).outcome, 'interrupted');
});
