import { createTypedConnectorRegistry } from '../../src/application/connectors.ts';
import { readers } from './reports.mjs';

export const kinds = Object.freeze(Object.keys(readers));
export const scenarios = Object.freeze(['cycle', 'disconnect', 'fault', 'lost-response']);

// Le banc reproduit les événements locaux. Les commandes explicites passent par le registre
// de l’application. Un profil inconnu ne doit jamais ouvrir de connexion réelle.
export function createSimulator(kind, now = () => new Date(), machineId = crypto.randomUUID()) {
  if (!Object.hasOwn(readers, kind)) throw new Error('simulator.unknown');
  let phase = 'ready', progress = 0, offline = false, loseNext = false, closed = false;
  const received = [];
  const machine = { id: machineId };
  const requireOpen = () => { if (closed) throw new Error('simulator.closed'); };
  const adapter = {
    read() {
      const file = ['printing', 'paused', 'done'].includes(phase) ? filename : '';
      return readers[kind]({ phase, progress, file, offline });
    },
    command(_, action) {
      if (offline) return false;
      if (action === 'pause' && phase === 'printing') phase = 'paused';
      else if (action === 'resume' && phase === 'paused') phase = 'printing';
      else if (action === 'stop' && ['paused', 'printing'].includes(phase)) {
        phase = 'ready';
        progress = 0;
      } else return false;
      received.push(action);
      if (loseNext) {
        loseNext = false;
        throw new Error('simulated-lost-response');
      }
      return true;
    }
  };
  const registry = createTypedConnectorRegistry({}, {
    get: key => !closed && key === kind ? adapter : null,
    close() { closed = true; }
  }, now);
  const filename = registry.manifest(kind).capabilities.fileFamily === 'laser' ? 'demo.nc' : 'demo.gcode';
  const connector = registry.connector(kind);
  return {
    read() { requireOpen(); return connector.read(machine); },
    // L’état local est indépendant des commandes disponibles sur le modèle.
    set(state, percent = 0) {
      requireOpen();
      if (!['ready', 'printing', 'paused', 'done', 'error'].includes(state) ||
          !Number.isFinite(percent) || percent < 0 || percent > 100) throw new Error('simulator.invalid-state');
      phase = state;
      progress = state === 'done' ? 100 : ['printing', 'paused'].includes(state) ? percent : 0;
    },
    disconnect() { requireOpen(); offline = true; },
    reconnect() { requireOpen(); offline = false; },
    loseNextResponse() { requireOpen(); loseNext = true; },
    command(action, id) { requireOpen(); return connector.command(machine, action, id); },
    received: () => [...received],
    close: () => registry.close()
  };
}

export async function replay(kind, scenario = 'cycle') {
  if (!scenarios.includes(scenario)) throw new Error('simulator.unknown-scenario');
  let tick = 0;
  const id = '00000000-0000-4000-8000-' + String(kinds.indexOf(kind) + 1).padStart(12, '0');
  const sim = createSimulator(kind, () => new Date(Date.UTC(2026, 0, 1, 0, 0, tick++)), id);
  const samples = [];
  async function sample(event, result) {
    samples.push({ kind, scenario, event, ...await sim.read(), ...(result ? { outcome: result.outcome } : {}) });
  }
  try {
    await sample('idle');
    sim.set('printing', 25);
    await sample('local-start');
    if (scenario === 'disconnect') {
      sim.disconnect();
      await sample('disconnect');
      sim.set('printing', 60);
      sim.reconnect();
      await sample('reconnect');
    } else if (scenario === 'fault') {
      sim.set('error');
      await sample('fault');
      sim.set('ready');
      await sample('local-reset');
      return samples;
    } else {
      if (scenario === 'lost-response') sim.loseNextResponse();
      await sample('pause', await sim.command('pause', '00000000-0000-4000-8000-000000000101'));
      // La reprise locale reste possible même si le profil ne la propose pas à distance.
      sim.set('printing', 65);
      await sample('local-resume');
    }
    sim.set('done');
    await sample('finish');
    return samples;
  } finally { sim.close(); }
}
