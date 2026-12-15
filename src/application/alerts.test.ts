import assert from 'node:assert/strict';
import test from 'node:test';
import { alertMessage, createAlertMonitor, type Alert } from './alerts.ts';
import type { MachineRecord } from './state-store.ts';

function bench(initial: Record<string, Record<string, unknown>>, { channels = true } = {}) {
  const machines = Object.keys(initial).map(id => ({ id, name: 'Machine ' + id, kind: 'klipper' }) as unknown as MachineRecord);
  const telemetry = { ...initial };
  const sent: Alert[] = [];
  const traces: string[] = [];
  let refuse = false;
  const monitor = createAlertMonitor({
    machines: () => machines,
    read: async machine => { const value = telemetry[machine.id]; if (value === undefined) throw new Error('down'); return value; },
    deliver: async alert => { if (!channels) return null; sent.push(alert); return { ntfy: !refuse, smtp: false }; },
    record: (code, alert) => traces.push(code + ':' + alert.kind),
    intervalMs: 3_600_000, offlineReads: 2, now: () => new Date('2026-12-14T18:00:00Z'),
  });
  return { machines, telemetry, sent, traces, monitor, refuse: (value: boolean) => { refuse = value; } };
}

test('alertes : fin de fabrication seulement sur « done », jamais au démarrage ni sur un retour à « ready »', async ctx => {
  const { telemetry, sent, monitor } = bench({ a: { status: 'done' }, b: { status: 'printing', file: 'cube.gcode' } });
  ctx.after(() => monitor.stop());
  await monitor.tick();
  assert.equal(sent.length, 0, 'premier relevé = référence');
  telemetry.b = { status: 'done', file: 'cube.gcode' };
  await monitor.tick();
  assert.deepEqual(sent.map(alert => [alert.kind, alert.machineId, alert.file]), [['job-finished', 'b', 'cube.gcode']]);
  await monitor.tick();
  assert.equal(sent.length, 1, 'une seule alerte par fin');
  telemetry.b = { status: 'printing' }; await monitor.tick();
  telemetry.b = { status: 'ready' }; await monitor.tick();
  assert.equal(sent.length, 1, 'retour à disponible : pas une fin confirmée');
});

test('alertes : erreur une fois par épisode, code natif sûr conservé', async ctx => {
  const { telemetry, sent, monitor } = bench({ a: { status: 'printing' } });
  ctx.after(() => monitor.stop());
  await monitor.tick();
  telemetry.a = { status: 'error', issue: 'heater.extruder', file: 'x.gcode' };
  await monitor.tick(); await monitor.tick();
  telemetry.a = { status: 'error', issue: 'Bad <b>' }; await monitor.tick();
  assert.deepEqual(sent.map(alert => [alert.kind, alert.issue]), [['job-error', 'heater.extruder']]);
  telemetry.a = { status: 'ready' }; await monitor.tick();
  telemetry.a = { status: 'error', issue: 'Bad <b>' }; await monitor.tick();
  assert.deepEqual(sent.map(alert => alert.issue), ['heater.extruder', null], 'code non sûr jamais transmis');
});

test('alertes : hors ligne après plusieurs relevés, puis retour en ligne ; jamais pour une machine jamais vue en ligne', async ctx => {
  const { telemetry, sent, monitor } = bench({ a: { status: 'ready' }, b: { status: 'offline' } });
  ctx.after(() => monitor.stop());
  await monitor.tick();
  delete telemetry.a; // lecture en échec = hors ligne
  await monitor.tick();
  assert.equal(sent.length, 0, 'une micro-coupure ne suffit pas');
  await monitor.tick(); await monitor.tick(); await monitor.tick();
  assert.deepEqual(sent.map(alert => [alert.kind, alert.machineId]), [['machine-offline', 'a']]);
  telemetry.a = { status: 'printing' };
  await monitor.tick();
  assert.deepEqual(sent.map(alert => alert.kind), ['machine-offline', 'machine-online']);
  telemetry.a = { status: 'offline' }; await monitor.tick();
  telemetry.a = { status: 'ready' }; await monitor.tick();
  assert.equal(sent.length, 2, 'coupure brève sans alerte de déconnexion : pas d’alerte de retour');
  assert.ok(sent.every(alert => alert.machineId !== 'b'));
});

test('alertes : refus du fournisseur et absence de canal tracés, sans renvoi', async ctx => {
  const first = bench({ a: { status: 'printing' } });
  ctx.after(() => first.monitor.stop());
  await first.monitor.tick();
  first.refuse(true);
  first.telemetry.a = { status: 'done' };
  await first.monitor.tick(); await first.monitor.tick();
  assert.deepEqual(first.traces, ['alert-failed:job-finished']);
  const second = bench({ a: { status: 'printing' } }, { channels: false });
  ctx.after(() => second.monitor.stop());
  await second.monitor.tick();
  second.telemetry.a = { status: 'done' };
  await second.monitor.tick();
  assert.deepEqual(second.traces, ['alert-unrouted:job-finished']);
});

test('alertes : messages lisibles sans secret', () => {
  const alert: Alert = { kind: 'job-error', machineId: 'a', name: 'Voron', file: 'cube.gcode', issue: 'heater', at: '' };
  assert.deepEqual(alertMessage(alert), { title: 'FabCore - Voron : erreur', text: 'Voron signale une erreur (cube.gcode).\nCode : heater' });
  assert.match(alertMessage({ ...alert, kind: 'machine-offline', file: null, issue: null }).text, /ne répond plus/);
});

test('alertes : température anormale après avoir atteint la consigne, une fois par épisode, pas pendant la chauffe', async ctx => {
  const machines = [{ id: 'v', name: 'Voron', kind: 'klipper' } as unknown as MachineRecord];
  let status = 'printing';
  let heaters = [{ id: 'nozzle', current: 25, target: 215 }, { id: 'bed', current: 25, target: 60 }];
  const sent: Alert[] = [];
  let reads = 0;
  const monitor = createAlertMonitor({
    machines: () => machines, read: async () => ({ status, file: 'cube.gcode' }), heaterEvery: 1, heaterReads: 2,
    heaters: async () => { reads++; return heaters; }, deliver: async alert => { sent.push(alert); return { ntfy: true, smtp: false }; },
    intervalMs: 3_600_000,
  });
  ctx.after(() => monitor.stop());
  await monitor.tick();
  assert.equal(reads, 0, 'premier relevé : référence, aucune lecture des chauffes');
  await monitor.tick(); await monitor.tick(); await monitor.tick();
  assert.equal(sent.length, 0, 'chauffe en cours : consigne jamais atteinte');
  heaters = [{ id: 'nozzle', current: 213, target: 215 }, { id: 'bed', current: 60, target: 60 }];
  await monitor.tick();
  heaters = [{ id: 'nozzle', current: 180, target: 215 }, { id: 'bed', current: 60, target: 60 }];
  await monitor.tick();
  assert.equal(sent.length, 0, 'un seul écart : pas encore');
  await monitor.tick();
  assert.deepEqual(sent.map(alert => [alert.kind, alert.issue, alert.heater]), [['temperature-abnormal', 'temperature-nozzle', { id: 'nozzle', current: 180, target: 215 }]]);
  await monitor.tick();
  assert.equal(sent.length, 1, 'une alerte par épisode');
  assert.match(alertMessage(sent[0]!).text, /la buse s’écarte de sa consigne pendant la fabrication \(cube\.gcode\) \(180 °C pour 215 °C\)/);
  // Nouvelle consigne : repart de zéro ; hors impression : rien n'est lu.
  heaters = [{ id: 'nozzle', current: 180, target: 240 }, { id: 'bed', current: 60, target: 60 }];
  await monitor.tick(); await monitor.tick(); await monitor.tick();
  assert.equal(sent.length, 1);
  status = 'ready';
  const before = reads;
  await monitor.tick();
  assert.equal(reads, before);
});

test('alertes : intervention requise sur une pause non demandée par FabCore', async ctx => {
  let ours = false;
  const machines = [{ id: 'c', name: 'CC2', kind: 'elegoo-cc2' } as unknown as MachineRecord];
  let status = 'printing';
  const sent: Alert[] = [];
  const monitor = createAlertMonitor({ machines: () => machines, read: async () => ({ status }), pausedByFabCore: () => ours,
    deliver: async alert => { sent.push(alert); return { ntfy: true, smtp: false }; }, intervalMs: 3_600_000 });
  ctx.after(() => monitor.stop());
  await monitor.tick();
  status = 'paused'; await monitor.tick();
  assert.deepEqual(sent.map(alert => alert.kind), ['intervention-required']);
  await monitor.tick();
  status = 'printing'; await monitor.tick();
  ours = true; status = 'paused'; await monitor.tick();
  assert.equal(sent.length, 1, 'pause demandée par FabCore : pas d’alerte');
  assert.match(alertMessage(sent[0]!, 'en').title, /CC2: intervention required/);
});
