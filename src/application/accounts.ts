// Comptes locaux (MIG-04) : activation de l'administrateur, vérification des identifiants, observateurs et
// opérateurs (MVP-04.1) avec leurs machines attribuées, groupes de machines et types de commande (MVP-04.2).
// Hachage scrypt (sel 16 octets, clé 64 octets), comparaison à temps constant. Les sessions restent côté HTTP.
import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { camerasOf, commandKinds, commandList, commandsOf, groupList, machineList, withoutGroup, type CommandKind, type MachineAccess, type MachineGroup, type Role } from './access.ts';
import { ServiceError } from './errors.ts';
import type { AccountPreferences, FabCoreState, Invitation, StateStore, Theme } from './state-store.ts';
const themes: readonly Theme[] = ['dark', 'light', 'system'];
type Grants = { machines: string[]; groups: string[]; commands: CommandKind[] };

const derive = promisify(scrypt) as (password: string, salt: string, length: number) => Promise<Buffer>;
export const digest = (secret: string): Buffer => createHash('sha256').update(secret).digest();
export type { Role } from './access.ts';
/** Jeton d'activation à usage unique : empreinte SHA-256 et échéance (ms). */
export type Activation = { hash: Buffer; expires: number } | null;
type Input = Record<string, unknown>;

const field = (data: Input, key: string, max: number) => typeof data[key] === 'string' && data[key].length <= max ? data[key] : '';
const credentials = (data: Input) => ({ username: field(data, 'username', 40).trim(), password: field(data, 'password', 128) });

/** Empreinte scrypt d'un mot de passe (sel aléatoire), commune au serveur et à la récupération locale (`fabcore account`). */
export async function account(password: string) {
  const salt = randomBytes(16).toString('hex');
  return { salt, hash: (await derive(password, salt, 64)).toString('hex') };
}

export function createAccountService({ store, persist, activation, now = () => Date.now() }: {
  store: StateStore; persist: (next: FabCoreState) => Promise<void>;
  /** Jeton courant ; une fonction est relue à chaque contrôle (rotation par `fabcore setup-token rotate`). */
  activation: Activation | (() => Activation); now?: () => number;
}) {
  // MVP-04.4 · invitations, désactivation, adresses e-mail.
  const invites = () => (store.state.invitations ?? []).filter(entry => entry.expires > now());
  const disabled = (username: string) => (store.state.disabledAccounts ?? []).includes(username);
  const taken = (username: string, except?: Invitation) => store.state.admin?.username === username ||
    (store.state.observers ?? []).some(entry => entry.username === username) || invites().some(entry => entry !== except && entry.kind === 'invite' && entry.username === username);
  const profile = (username: string) => ({ ...(store.state.accountEmails?.[username] ? { email: store.state.accountEmails[username] } : {}), disabled: disabled(username),
    totp: (store.state.totpEnrollments ?? []).some(entry => entry.username === username) });
  function mail(value: unknown) {
    if (value === undefined || value === '') return null;
    if (typeof value !== 'string' || value.length > 254 || !/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(value.trim())) throw new ServiceError(400, 'email');
    return value.trim();
  }
  function ticketOf(data: Input): Invitation {
    const token = field(data, 'token', 64);
    if (!/^[\w-]{32}$/.test(token)) throw new ServiceError(410, 'expired');
    const hash = digest(token);
    const found = invites().find(entry => timingSafeEqual(Buffer.from(entry.hash, 'hex'), hash));
    if (!found) throw new ServiceError(410, 'expired');
    return found;
  }
  // MVP-04.2 · attributions d'un compte : machines une à une, groupes de machines, types de commande.
  const grants = (username: string) => ({
    machines: store.state.machineAccess?.[username] ?? [], groups: store.state.groupAccess?.[username] ?? [], commands: [...commandsOf(store.state, username)],
    cameras: camerasOf(store.state, username),
  });
  /** MVP-07.3 · caméras d'un compte : `undefined` inchangé, `null` toutes celles de ses machines, sinon la liste cochée. */
  function withCameras(state: FabCoreState, username: string, value: unknown): Pick<FabCoreState, 'cameraAccess'> {
    if (value === undefined) return {};
    const next = { ...state.cameraAccess };
    if (value === null) delete next[username];
    else next[username] = machineList(value, state.machines.map(machine => machine.id));
    return state.cameraAccess || value !== null ? { cameraAccess: next } : {};
  }
  const request = (data: Input) => ({
    machines: data.machines === undefined ? [] : machineList(data.machines, store.state.machines.map(machine => machine.id)),
    groups: groupList(data.groups, store.state.machineGroups ?? []), commands: commandList(data.commands),
  });
  /** Nouvelles attributions d'un compte ; `null` (observateur) les efface. Tous les types cochés : rien n'est stocké. */
  const withGrants = (username: string, granted: Grants | null) => withGrantsIn(store.state, username, granted);
  function withGrantsIn(state: FabCoreState, username: string, granted: Grants | null) {
    const put = (map: MachineAccess | undefined, value: string[] | undefined) => {
      const next = { ...map };
      if (value?.length) next[username] = value; else delete next[username];
      return next;
    };
    const commands = { ...state.commandAccess };
    if (granted && granted.commands.length < commandKinds.length) commands[username] = granted.commands; else delete commands[username];
    return {
      ...(state.machineAccess || granted?.machines.length ? { machineAccess: put(state.machineAccess, granted?.machines) } : {}),
      ...(state.groupAccess || granted?.groups.length ? { groupAccess: put(state.groupAccess, granted?.groups) } : {}),
      ...(state.commandAccess || commands[username] ? { commandAccess: commands } : {}),
    };
  }
  const current = () => typeof activation === 'function' ? activation() : activation;
  let pendingSetup: Promise<void> | undefined;
  const requireUninstalled = () => {
    if (store.state.admin) throw new ServiceError(409, 'installed');
  };
  function verifyActivation(data: Input) {
    requireUninstalled();
    const ticket = current();
    if (!ticket || ticket.expires <= now()) throw new ServiceError(410, 'expired');
    if (!timingSafeEqual(digest(field(data, 'token', 128).trim()), ticket.hash)) throw new ServiceError(403, 'token');
    return ticket;
  }
  return {
    verifyActivation,
    installed: () => Boolean(store.state.admin),
    /** Création de l'administrateur avec le jeton affiché au premier démarrage. */
    async setup(data: Input, mode?: FabCoreState['authMode']): Promise<{ username: string; role: 'admin' }> {
      const ticket = verifyActivation(data);
      const { username, password } = credentials(data);
      if (username.length < 3 || password.length < 12) throw new ServiceError(400, 'credentials');
      // Garder le verrou jusqu'à l'écriture durable, même avec un magasin asynchrone.
      while (pendingSetup) await pendingSetup.catch(() => {});
      requireUninstalled();
      if (ticket.expires <= now()) throw new ServiceError(410, 'expired');
      pendingSetup = (async () => {
        const created = await account(password);
        requireUninstalled();
        if (ticket.expires <= now()) throw new ServiceError(410, 'expired');
        await persist({ ...store.state, ...(mode ? { authMode: mode } : {}), admin: { username, ...created } });
      })();
      try {
        await pendingSetup;
        return { username, role: 'admin' };
      } finally {
        pendingSetup = undefined;
      }
    },
    /** Identifiants valides → rôle ; sinon 401 `credentials`, avec un calcul scrypt même pour un compte inconnu. */
    async authenticate(data: Input): Promise<{ username: string; role: Role }> {
      const { username, password } = credentials(data);
      const admin = store.state.admin;
      if (!admin || !password) throw new ServiceError(401, 'credentials');
      const other = username === admin.username ? undefined : (store.state.observers ?? []).find(entry => entry.username === username);
      const found = username === admin.username ? admin : other;
      const hash = await derive(password, found?.salt ?? admin.salt, 64);
      if (!found || !timingSafeEqual(hash, Buffer.from(found.hash, 'hex'))) throw new ServiceError(401, 'credentials');
      if (disabled(username)) throw new ServiceError(403, 'account-disabled');
      return { username, role: found === admin ? 'admin' : other?.role ?? 'observer' };
    },
    /** Rôle courant d'un compte local (relu à chaque requête : un changement s'applique aux sessions ouvertes). */
    localRole(username: string): Role | null {
      if (store.state.admin?.username === username) return 'admin';
      if (disabled(username)) return null;
      const found = (store.state.observers ?? []).find(entry => entry.username === username);
      return found ? found.role ?? 'observer' : null;
    },
    /** Comptes locaux (hors administrateur) et identifiants Pocket ID ayant des machines attribuées. */
    users() {
      const state = store.state, local = state.observers ?? [];
      const names = [...new Set([...Object.keys(state.machineAccess ?? {}), ...Object.keys(state.groupAccess ?? {}), ...Object.keys(state.commandAccess ?? {}), ...Object.keys(state.cameraAccess ?? {})])]
        .filter(username => !local.some(entry => entry.username === username) && username !== state.admin?.username);
      return { users: [
        ...local.map(entry => ({ username: entry.username, role: entry.role ?? 'observer' as const, local: true, ...grants(entry.username), ...profile(entry.username) })),
        ...names.map(username => ({ username, role: null, local: false, ...grants(username), ...profile(username) })),
      ], invitations: (state.invitations ?? []).filter(entry => entry.expires > now())
        .map(({ username, email, kind, role, expires }) => ({ username, ...(email ? { email } : {}), kind, ...(role ? { role } : {}), expires })) };
    },
    /** MVP-01.7 : thème du compte, enregistré côté serveur pour le retrouver sur tous ses appareils. */
    preferences(username: string): AccountPreferences {
      const theme = store.state.accountPreferences?.[username]?.theme;
      return theme && themes.includes(theme) ? { theme } : {};
    },
    async savePreferences(username: string, data: Input): Promise<AccountPreferences> {
      if (!themes.includes(data.theme as Theme)) throw new ServiceError(400, 'invalid');
      const theme = data.theme as Theme;
      const current = store.state.accountPreferences ?? {};
      if (current[username]?.theme !== theme) await persist({ ...store.state, accountPreferences: { ...current, [username]: { ...current[username], theme } } });
      return { theme };
    },
    /** Rôle d'un compte local, machines, groupes et types de commande d'un opérateur (local ou Pocket ID), caméras visibles (MVP-07.3). */
    async setAccess(data: Input) {
      const username = field(data, 'username', 40).trim();
      if (username.length < 3 || /\s/.test(username)) throw new ServiceError(400, 'invalid');
      if (username === store.state.admin?.username) throw new ServiceError(400, 'admin-access');
      const observers = store.state.observers ?? [];
      const local = observers.find(entry => entry.username === username);
      const role = data.role === undefined ? local?.role ?? (local ? 'observer' : undefined) : data.role;
      if (local && role !== 'observer' && role !== 'operator') throw new ServiceError(400, 'invalid');
      if (!local && data.role !== undefined && data.role !== 'operator') throw new ServiceError(400, 'invalid');
      const granted = role === 'observer' ? null : request(data);
      await persist({
        ...store.state, ...withGrants(username, granted), ...withCameras(store.state, username, data.cameras),
        ...(local ? { observers: observers.map(entry => entry.username !== username ? entry
          : role === 'operator' ? { ...entry, role: 'operator' as const } : { username: entry.username, salt: entry.salt, hash: entry.hash }) } : {}),
      });
      return { username, role: local ? role as Role : null, local: Boolean(local), ...grants(username), ...profile(username) };
    },
    async addObserver(data: Input): Promise<{ username: string }> {
      const { username, password } = credentials(data);
      if (username.length < 3 || password.length < 12) throw new ServiceError(400, 'credentials');
      if (data.role !== undefined && data.role !== 'observer' && data.role !== 'operator') throw new ServiceError(400, 'invalid');
      const operator = data.role === 'operator';
      const granted = operator ? request(data) : null;
      const created = await account(password);
      const latest = store.state.observers ?? [];
      if (taken(username)) throw new ServiceError(409, 'observer-duplicate');
      if (latest.length + invites().length >= 16) throw new ServiceError(409, 'observer-limit');
      await persist({ ...store.state, observers: [...latest, { username, ...created, ...(operator ? { role: 'operator' as const } : {}) }], ...withGrants(username, granted) });
      return { username };
    },
    /**
     * MVP-04.4 · invitation : compte observateur ou opérateur créé quand l'invité choisit son mot de passe.
     * Le jeton (24 octets) n'est conservé que par son empreinte ; il expire après 72 h. Rendu une fois à l'appelant
     * (lien à transmettre ou e-mail).
     */
    async invite(data: Input): Promise<{ token: string; username: string; email: string | null; expires: number }> {
      const username = field(data, 'username', 40).trim();
      if (username.length < 3 || /\s/.test(username)) throw new ServiceError(400, 'credentials');
      const email = mail(data.email);
      if (data.role !== undefined && data.role !== 'observer' && data.role !== 'operator') throw new ServiceError(400, 'invalid');
      const role = data.role === 'operator' ? 'operator' as const : 'observer' as const;
      const granted = role === 'operator' ? request(data) : null;
      if (taken(username)) throw new ServiceError(409, 'observer-duplicate');
      if ((store.state.observers ?? []).length + invites().length >= 16) throw new ServiceError(409, 'observer-limit');
      const token = randomBytes(24).toString('base64url'), expires = now() + 72 * 3600_000;
      await persist({ ...store.state, invitations: [...invites(), { hash: digest(token).toString('hex'), kind: 'invite', username, ...(email ? { email } : {}), role,
        ...(granted ? { machines: granted.machines, groups: granted.groups, commands: granted.commands } : {}), expires }] });
      return { token, username, email, expires };
    },
    /** Lien de réinitialisation du mot de passe d'un compte local autre que l'administrateur (24 h). */
    async resetLink(data: Input): Promise<{ token: string; username: string; email: string | null; expires: number }> {
      const username = field(data, 'username', 40).trim();
      if (username === store.state.admin?.username) throw new ServiceError(400, 'admin-access');
      if (!(store.state.observers ?? []).some(entry => entry.username === username)) throw new ServiceError(404, 'missing');
      const token = randomBytes(24).toString('base64url'), expires = now() + 24 * 3600_000;
      const email = store.state.accountEmails?.[username] ?? null;
      await persist({ ...store.state, invitations: [...invites().filter(entry => !(entry.kind === 'reset' && entry.username === username)),
        { hash: digest(token).toString('hex'), kind: 'reset', username, expires }] });
      return { token, username, email, expires };
    },
    /** Invitation ou lien en attente, retiré par l'administrateur. */
    async cancelInvitation(data: Input) {
      const username = field(data, 'username', 40).trim();
      if (!invites().some(entry => entry.username === username)) throw new ServiceError(404, 'missing');
      await persist({ ...store.state, invitations: invites().filter(entry => entry.username !== username) });
      return { cancelled: true as const };
    },
    /** Lecture publique d'un jeton (page d'accueil de l'invité) : identifiant et nature, rien d'autre. */
    inspectInvitation(data: Input): { username: string; kind: 'invite' | 'reset' } {
      const found = ticketOf(data);
      return { username: found.username, kind: found.kind };
    },
    async acceptInvitation(data: Input): Promise<{ username: string; kind: 'invite' | 'reset' }> {
      const found = ticketOf(data);
      const password = field(data, 'password', 128);
      if (password.length < 12) throw new ServiceError(400, 'credentials');
      const created = await account(password);
      const latest = ticketOf(data);
      const rest = invites().filter(entry => entry !== latest);
      if (found.kind === 'reset') {
        if (!(store.state.observers ?? []).some(entry => entry.username === found.username)) throw new ServiceError(410, 'expired');
        await persist({ ...store.state, invitations: rest, observers: (store.state.observers ?? []).map(entry => entry.username === found.username ? { ...entry, ...created } : entry) });
        return { username: found.username, kind: 'reset' };
      }
      if (taken(found.username, latest)) throw new ServiceError(409, 'observer-duplicate');
      const operator = found.role === 'operator';
      const next: FabCoreState = { ...store.state, invitations: rest,
        observers: [...(store.state.observers ?? []), { username: found.username, ...created, ...(operator ? { role: 'operator' as const } : {}) }],
        ...(found.email ? { accountEmails: { ...store.state.accountEmails, [found.username]: found.email } } : {}) };
      await persist({ ...next, ...(operator ? withGrantsIn(next, found.username, { machines: found.machines ?? [], groups: found.groups ?? [], commands: found.commands ?? [...commandKinds] }) : {}) });
      return { username: found.username, kind: 'invite' };
    },
    /** Désactivation (compte local ou Pocket ID) : connexion refusée et sessions coupées à la requête suivante. */
    async setDisabled(data: Input) {
      const username = field(data, 'username', 40).trim();
      if (username.length < 3) throw new ServiceError(400, 'invalid');
      if (username === store.state.admin?.username) throw new ServiceError(400, 'admin-access');
      if (typeof data.disabled !== 'boolean') throw new ServiceError(400, 'invalid');
      const list = (store.state.disabledAccounts ?? []).filter(name => name !== username);
      await persist({ ...store.state, disabledAccounts: data.disabled ? [...list, username] : list });
      return { username, disabled: data.disabled };
    },
    /** Retire le 2FA personnel d'un compte local autre que l'administrateur (téléphone perdu). */
    async removeTotp(data: Input) {
      const username = field(data, 'username', 40).trim();
      if (username === store.state.admin?.username) throw new ServiceError(400, 'admin-access');
      const enrollments = store.state.totpEnrollments ?? [];
      if (!enrollments.some(entry => entry.username === username)) throw new ServiceError(404, 'missing');
      await persist({ ...store.state, totpEnrollments: enrollments.filter(entry => entry.username !== username) });
      return { username, removed: true as const };
    },
    disabled,
    /** MVP-04.2 · groupes de machines (administrateur). */
    groups(): { groups: MachineGroup[] } {
      return { groups: store.state.machineGroups ?? [] };
    },
    async saveGroup(data: Input): Promise<MachineGroup> {
      const name = field(data, 'name', 60).trim();
      if (!name) throw new ServiceError(400, 'invalid');
      const groups = store.state.machineGroups ?? [];
      const id = data.id === undefined ? randomUUID() : field(data, 'id', 36);
      const existing = groups.find(group => group.id === id);
      if (data.id !== undefined && !existing) throw new ServiceError(404, 'missing');
      if (groups.some(group => group.id !== id && group.name.toLowerCase() === name.toLowerCase())) throw new ServiceError(409, 'group-duplicate');
      if (!existing && groups.length >= 100) throw new ServiceError(409, 'group-limit');
      const group = { id, name, machines: machineList(data.machines ?? [], store.state.machines.map(machine => machine.id)) };
      await persist({ ...store.state, machineGroups: existing ? groups.map(entry => entry.id === id ? group : entry) : [...groups, group] });
      return group;
    },
    async deleteGroup(id: string): Promise<void> {
      const groups = store.state.machineGroups ?? [];
      if (!groups.some(group => group.id === id)) throw new ServiceError(404, 'missing');
      const groupAccess = withoutGroup(store.state.groupAccess, id);
      await persist({ ...store.state, machineGroups: groups.filter(group => group.id !== id), ...(groupAccess ? { groupAccess } : {}) });
    },
  };
}
