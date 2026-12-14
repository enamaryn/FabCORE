// Retrait des comptes cloud constructeur (décision du 14 décembre 2026 : FabCore en LAN uniquement).
// Au premier démarrage du nouveau code — après la sauvegarde `avant-mise-a-jour` de `fabcore update` —
// les comptes, leurs jetons chiffrés, la clé `cloud-secret.key`, les certificats Bambu et les journaux cloud
// sont effacés. Les machines Bambu Cloud restent listées, hors ligne, à reconfigurer en LAN.
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import type { FabCoreState, StateStore } from './state-store.ts';

export const cloudLeftovers = ['cloud-secret.key', 'cloud-logs', 'bambu-application-credentials'] as const;

/** Rien à faire : aucun compte ni machine liée. Les fichiers sont retirés à chaque démarrage s'ils réapparaissent. */
const clean = (state: FabCoreState) => !state.cloudAccounts?.length && state.machines.every(machine => machine.cloudAccountId === undefined);

export async function removeCloudData({ store, persist, directory }: { store: StateStore; persist(next: FabCoreState): Promise<void>; directory?: string | undefined }) {
  let accounts = 0;
  if (!clean(store.state)) {
    accounts = store.state.cloudAccounts?.length ?? 0;
    // Deux écritures : machines détachées d'abord (clé étrangère PostgreSQL), comptes ensuite.
    if (store.state.machines.some(machine => machine.cloudAccountId !== undefined)) {
      await persist({ ...store.state, machines: store.state.machines.map(({ cloudAccountId: _removed, ...machine }) => machine) });
    }
    if (accounts) await persist({ ...store.state, cloudAccounts: [] });
  }
  // Fichiers effacés seulement une fois l'état écrit : une base indisponible laisse tout en place pour le prochain démarrage.
  if (directory) for (const name of cloudLeftovers) rmSync(join(directory, name), { recursive: true, force: true });
  return { accounts };
}
