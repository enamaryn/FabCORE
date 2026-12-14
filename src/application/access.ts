// MVP-04.1 · rôles et machines autorisées, vérifiés côté serveur (jamais seulement par l'interface).
// Administrateur : tout. Opérateur : voit et pilote les seules machines que l'administrateur lui attribue
// (pilotage, transfert et lancement de fichiers, caméras). Observateur : lecture seule de tout le parc.
// Les machines attribuées sont rangées par identifiant de compte (`machineAccess`), pour les comptes locaux
// comme pour les comptes Pocket ID, dont le rôle vient alors du groupe OIDC.
import { ServiceError } from './errors.ts';

export type Role = 'admin' | 'operator' | 'observer';
export const roles: readonly Role[] = ['admin', 'operator', 'observer'];
export type MachineAccess = Record<string, string[]>;
export interface Actor { username: string; role: Role }

/** Machines visibles : `null` pour tout le parc (administrateur, observateur), sinon celles attribuées. */
export function machineScope(actor: Actor, access: MachineAccess | undefined): ReadonlySet<string> | null {
  if (actor.role !== 'operator') return null;
  return new Set(access?.[actor.username] ?? []);
}

export const canSee = (actor: Actor, access: MachineAccess | undefined, machineId: string): boolean =>
  machineScope(actor, access)?.has(machineId) ?? true;

/** Pilotage, transfert, lancement : administrateur, ou opérateur sur une machine attribuée. */
export const canOperate = (actor: Actor, access: MachineAccess | undefined, machineId: string): boolean =>
  actor.role === 'admin' || (actor.role === 'operator' && canSee(actor, access, machineId));

/** Liste de machines envoyée par l'administrateur : identifiants connus, sans doublon, ordre du parc. */
export function machineList(value: unknown, known: readonly string[]): string[] {
  if (!Array.isArray(value) || value.length > 500 || !value.every(item => typeof item === 'string')) throw new ServiceError(400, 'invalid');
  const wanted = new Set(value as string[]);
  if ([...wanted].some(id => !known.includes(id))) throw new ServiceError(400, 'machine-unknown');
  return known.filter(id => wanted.has(id));
}

/** Retire une machine supprimée de toutes les attributions. */
export function withoutMachine(access: MachineAccess | undefined, machineId: string): MachineAccess | undefined {
  if (!access) return access;
  return Object.fromEntries(Object.entries(access).map(([username, ids]) => [username, ids.filter(id => id !== machineId)]));
}
