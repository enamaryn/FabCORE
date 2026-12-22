// MVP-04.1 / 04.2 · rôles, machines autorisées et types de commande, vérifiés côté serveur
// (jamais seulement par l'interface).
// Administrateur : tout. Observateur : lecture seule de tout le parc. Opérateur : voit les machines que
// l'administrateur lui attribue, une à une (`machineAccess`) ou par groupe (`groupAccess` → `machineGroups`),
// et n'y exécute que les types de commande cochés pour son compte (`commandAccess` ; absent : tous).
// L'arrêt d'urgence reste toujours permis sur une machine attribuée.
// Les attributions sont rangées par identifiant de compte, pour les comptes locaux comme pour les comptes
// Pocket ID, dont le rôle vient alors du groupe OIDC.
import { ServiceError } from './errors.ts';

export type Role = 'admin' | 'operator' | 'observer';
export const roles: readonly Role[] = ['admin', 'operator', 'observer'];
export type MachineAccess = Record<string, string[]>;
export interface Actor { username: string; role: Role }

/**
 * Types de commande attribuables (MVP-04.2) :
 * - `job` : pause, reprise, arrêt de la tâche en cours ;
 * - `start` : lancement d'un fichier ou d'une tâche ;
 * - `controls` : chauffe, ventilateurs, éclairage, vitesse, déplacements, prise d'origine, laser ;
 * - `files` : envoi, suppression et transfert de fichiers.
 * `emergency` (arrêt d'urgence) n'est pas attribuable : toujours permis sur une machine attribuée.
 */
export type CommandKind = 'job' | 'start' | 'controls' | 'files';
export const commandKinds: readonly CommandKind[] = ['job', 'start', 'controls', 'files'];
export type Permission = CommandKind | 'emergency';

export interface MachineGroup { id: string; name: string; machines: string[] }

/** Partie de l'état qui décide des droits d'un opérateur. */
export interface AccessState {
  machineAccess?: MachineAccess;
  groupAccess?: MachineAccess;
  commandAccess?: Record<string, CommandKind[]>;
  machineGroups?: MachineGroup[];
  /** MVP-07.3 : caméras visibles par compte (identifiants de machines) ; absent : toutes celles du compte. */
  cameraAccess?: MachineAccess;
}

/** Machines visibles : `null` pour tout le parc (administrateur, observateur), sinon celles attribuées. */
export function machineScope(actor: Actor, state: AccessState): ReadonlySet<string> | null {
  if (actor.role !== 'operator') return null;
  const scope = new Set(state.machineAccess?.[actor.username] ?? []);
  const groups = new Set(state.groupAccess?.[actor.username] ?? []);
  for (const group of state.machineGroups ?? []) if (groups.has(group.id)) for (const id of group.machines) scope.add(id);
  return scope;
}

export const canSee = (actor: Actor, state: AccessState, machineId: string): boolean =>
  machineScope(actor, state)?.has(machineId) ?? true;

/**
 * MVP-07.3 · caméra d'une machine : l'administrateur voit tout ; un autre compte voit la caméra d'une machine
 * qu'il voit, sauf si l'administrateur a restreint ses caméras à une liste (`cameraAccess`).
 */
export const canWatch = (actor: Actor, state: AccessState, machineId: string): boolean =>
  actor.role === 'admin' || (canSee(actor, state, machineId) && (state.cameraAccess?.[actor.username]?.includes(machineId) ?? true));

/** Caméras restreintes d'un compte, ou `null` : toutes celles de ses machines. */
export const camerasOf = (state: AccessState, username: string): string[] | null => state.cameraAccess?.[username] ?? null;

/** Types de commande d'un opérateur : ceux cochés, ou tous si rien n'est enregistré (comptes MVP-04.1). */
export const commandsOf = (state: AccessState, username: string): readonly CommandKind[] =>
  state.commandAccess?.[username] ?? commandKinds;

/** Écriture sur une machine : administrateur, ou opérateur sur une machine attribuée avec ce type de commande. */
export function canOperate(actor: Actor, state: AccessState, machineId: string, permission: Permission): boolean {
  if (actor.role === 'admin') return true;
  if (actor.role !== 'operator' || !canSee(actor, state, machineId)) return false;
  return permission === 'emergency' || commandsOf(state, actor.username).includes(permission);
}

/** Liste de machines envoyée par l'administrateur : identifiants connus, sans doublon, ordre du parc. */
export function machineList(value: unknown, known: readonly string[]): string[] {
  if (!Array.isArray(value) || value.length > 500 || !value.every(item => typeof item === 'string')) throw new ServiceError(400, 'invalid');
  const wanted = new Set(value as string[]);
  if ([...wanted].some(id => !known.includes(id))) throw new ServiceError(400, 'machine-unknown');
  return known.filter(id => wanted.has(id));
}

/** Groupes envoyés par l'administrateur : groupes existants, sans doublon, ordre des groupes. */
export function groupList(value: unknown, groups: readonly MachineGroup[]): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 100 || !value.every(item => typeof item === 'string')) throw new ServiceError(400, 'invalid');
  const wanted = new Set(value as string[]);
  if ([...wanted].some(id => !groups.some(group => group.id === id))) throw new ServiceError(400, 'group-unknown');
  return groups.filter(group => wanted.has(group.id)).map(group => group.id);
}

/** Types de commande envoyés par l'administrateur ; `undefined` : tous. */
export function commandList(value: unknown): CommandKind[] {
  if (value === undefined) return [...commandKinds];
  if (!Array.isArray(value) || !value.every(item => typeof item === 'string' && (commandKinds as readonly string[]).includes(item))) throw new ServiceError(400, 'invalid');
  return commandKinds.filter(kind => value.includes(kind));
}

/** Retire une machine supprimée de toutes les attributions et de tous les groupes. */
export function withoutMachine(state: AccessState, machineId: string): Pick<AccessState, 'machineAccess' | 'machineGroups' | 'cameraAccess'> {
  const drop = (access: MachineAccess) => Object.fromEntries(Object.entries(access).map(([username, ids]) => [username, ids.filter(id => id !== machineId)]));
  return {
    ...(state.machineAccess ? { machineAccess: drop(state.machineAccess) } : {}),
    // Une liste de caméras vidée reste une restriction (aucune caméra), jamais un retour à « toutes ».
    ...(state.cameraAccess ? { cameraAccess: drop(state.cameraAccess) } : {}),
    ...(state.machineGroups ? { machineGroups: state.machineGroups.map(group => ({ ...group, machines: group.machines.filter(id => id !== machineId) })) } : {}),
  };
}

/** Retire un groupe supprimé de toutes les attributions. */
export function withoutGroup(access: MachineAccess | undefined, groupId: string): MachineAccess | undefined {
  if (!access) return access;
  return Object.fromEntries(Object.entries(access).map(([username, ids]) => [username, ids.filter(id => id !== groupId)]));
}
