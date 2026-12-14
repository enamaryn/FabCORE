// MVP-04.1 / 04.2 : l'opérateur pilote ses machines attribuées (le serveur ne lui renvoie que celles-ci), selon les
// types de commande cochés pour son compte (`commands` de la session). L'arrêt d'urgence reste toujours permis.
// Affichage seulement : le serveur vérifie chaque écriture.
export type Role = 'admin' | 'operator' | 'observer';
export type CommandKind = 'job' | 'start' | 'controls' | 'files';
export const commandKinds: readonly CommandKind[] = ['job', 'start', 'controls', 'files'];
export type Permission = CommandKind | 'emergency';

let granted: readonly CommandKind[] | null = null;
/** Types de commande de la session courante (opérateur) ; `undefined` : tous. Appelé par `App` à chaque session lue. */
export function setCommands(commands: readonly CommandKind[] | undefined) { granted = commands ?? null; }

/** Sans `permission` : un pilotage quelconque est possible (administrateur ou opérateur). */
export function canPilot(role: string, permission?: Permission): boolean {
  if (role === 'admin') return true;
  if (role !== 'operator') return false;
  return permission === undefined || permission === 'emergency' || granted === null || granted.includes(permission);
}
