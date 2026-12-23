import type { OidcAdminLink, StoredOidcSettings } from './oidc-settings.ts';
import type { ProjectBoard } from '../domain/projects.ts';
import type { CommandKind, MachineAccess, MachineGroup } from './access.ts';
import { ServiceError } from './errors.ts';

// Port de persistance de l'état d'installation (ADR 0003) : implémenté par `poc/store.mjs` (JSON) et
// `src/persistence/postgres-store.ts` (PostgreSQL, MIG-04). L'état reste lu en mémoire, de façon synchrone ;
// `save` remplace l'instantané complet et ne se résout qu'une fois l'écriture durable.

/** Compte local ; `role` absent : observateur (MVP-04.1 : opérateur). */
export type Account = { username: string; salt: string; hash: string; role?: 'operator' };
export type MachineRecord = { id: string; name: string; kind?: string; origin: string; [field: string]: unknown };
export type CloudAccountRecord = { id: string; provider: string; name: string; [field: string]: unknown };

/** Jeton à usage unique : invitation (création de compte) ou réinitialisation du mot de passe. */
export interface Invitation {
  hash: string; kind: 'invite' | 'reset'; username: string; email?: string; role?: 'observer' | 'operator';
  machines?: string[]; groups?: string[]; commands?: CommandKind[]; expires: number;
}
export type Theme = 'dark' | 'light' | 'system';
export type AccountPreferences = { theme?: Theme };

export type FabCoreState = {
  version: 1;
  admin: Account | null;
  totpEnrollments?: { username: string; sealed: string; counter: number; recovery?: string[] }[];
  authMode?: 'local' | 'hybrid' | 'oidc';
  /** Comptes locaux déjà connectés par OIDC : mot de passe seul refusé sans 2FA (mode hybride). */
  oidcLinked?: string[];
  /** Comptes locaux autres que l'administrateur : observateurs et opérateurs. */
  observers?: Account[];
  /** MVP-04.1 · machines attribuées par identifiant de compte (opérateurs locaux ou Pocket ID). */
  machineAccess?: MachineAccess;
  /** MVP-04.2 : groupes de machines, groupes attribués et types de commande par compte (absent : tous). */
  machineGroups?: MachineGroup[];
  groupAccess?: MachineAccess;
  commandAccess?: Record<string, CommandKind[]>;
  /** MVP-07.3 : caméras visibles par compte ; absent : toutes celles de ses machines. */
  cameraAccess?: MachineAccess;
  /** MVP-04.3 : réglages Pocket ID de l'assistant (secret chiffré par oidc.key) et compte associé à l'administrateur. */
  oidcSettings?: StoredOidcSettings;
  oidcAdmin?: OidcAdminLink;
  /** MVP-04.4 : invitations et liens de réinitialisation en attente (empreinte du jeton), comptes désactivés, adresses e-mail. */
  invitations?: Invitation[];
  disabledAccounts?: string[];
  accountEmails?: Record<string, string>;
  /** MVP-01.7 : préférences d'affichage par compte, suivies sur tous ses appareils. */
  accountPreferences?: Record<string, AccountPreferences>;
  machines: MachineRecord[];
  /** Comptes cloud constructeur d'avant le 14 décembre 2026 : lus pour l'import et la purge, plus jamais utilisés. */
  cloudAccounts?: CloudAccountRecord[];
  notifications?: Record<string, unknown>;
  projectBoard?: ProjectBoard;
};

export interface StateStore {
  readonly state: FabCoreState;
  /** Remplace l'état ; rejette `storage-unavailable` si l'écriture échoue, l'état précédent restant en vigueur. */
  save(next: FabCoreState): void | Promise<void>;
  close?(): Promise<void>;
  /** Santé (MVP-03.5) : rejette si le stockage ne répond pas. */
  check?(): Promise<void>;
}

/** Écrit l'état ; base indisponible : 503 `storage-unavailable`, état précédent conservé par le magasin. */
export function createPersist(store: StateStore): (next: FabCoreState) => Promise<void> {
  return async next => {
    try { await store.save(next); }
    catch (failure) {
      if ((failure as Error).message === 'storage-unavailable') throw new ServiceError(503, 'storage-unavailable');
      throw failure;
    }
  };
}
