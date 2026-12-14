// Comptes locaux (MIG-04) : activation de l'administrateur, vérification des identifiants, observateurs et
// opérateurs (MVP-04.1) avec leurs machines attribuées, groupes de machines et types de commande (MVP-04.2).
// Hachage scrypt (sel 16 octets, clé 64 octets), comparaison à temps constant. Les sessions restent côté HTTP.
import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { commandKinds, commandList, commandsOf, groupList, machineList, withoutGroup, type MachineAccess, type MachineGroup, type Role } from './access.ts';
import { ServiceError } from './errors.ts';
import type { FabCoreState, StateStore } from './state-store.ts';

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
  // MVP-04.2 · attributions d'un compte : machines une à une, groupes de machines, types de commande.
  const grants = (username: string) => ({
    machines: store.state.machineAccess?.[username] ?? [], groups: store.state.groupAccess?.[username] ?? [], commands: [...commandsOf(store.state, username)],
  });
  const request = (data: Input) => ({
    machines: data.machines === undefined ? [] : machineList(data.machines, store.state.machines.map(machine => machine.id)),
    groups: groupList(data.groups, store.state.machineGroups ?? []), commands: commandList(data.commands),
  });
  /** Nouvelles attributions d'un compte ; `null` (observateur) les efface. Tous les types cochés : rien n'est stocké. */
  function withGrants(username: string, granted: ReturnType<typeof request> | null) {
    const put = (map: MachineAccess | undefined, value: string[] | undefined) => {
      const next = { ...map };
      if (value?.length) next[username] = value; else delete next[username];
      return next;
    };
    const commands = { ...store.state.commandAccess };
    if (granted && granted.commands.length < commandKinds.length) commands[username] = granted.commands; else delete commands[username];
    return {
      ...(store.state.machineAccess || granted?.machines.length ? { machineAccess: put(store.state.machineAccess, granted?.machines) } : {}),
      ...(store.state.groupAccess || granted?.groups.length ? { groupAccess: put(store.state.groupAccess, granted?.groups) } : {}),
      ...(store.state.commandAccess || commands[username] ? { commandAccess: commands } : {}),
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
      return { username, role: found === admin ? 'admin' : other?.role ?? 'observer' };
    },
    /** Rôle courant d'un compte local (relu à chaque requête : un changement s'applique aux sessions ouvertes). */
    localRole(username: string): Role | null {
      if (store.state.admin?.username === username) return 'admin';
      const found = (store.state.observers ?? []).find(entry => entry.username === username);
      return found ? found.role ?? 'observer' : null;
    },
    /** Comptes locaux (hors administrateur) et identifiants Pocket ID ayant des machines attribuées. */
    users() {
      const state = store.state, local = state.observers ?? [];
      const names = [...new Set([...Object.keys(state.machineAccess ?? {}), ...Object.keys(state.groupAccess ?? {}), ...Object.keys(state.commandAccess ?? {})])]
        .filter(username => !local.some(entry => entry.username === username) && username !== state.admin?.username);
      return { users: [
        ...local.map(entry => ({ username: entry.username, role: entry.role ?? 'observer' as const, local: true, ...grants(entry.username) })),
        ...names.map(username => ({ username, role: null, local: false, ...grants(username) })),
      ] };
    },
    /** Rôle d'un compte local, et machines, groupes et types de commande d'un opérateur (local ou Pocket ID). */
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
        ...store.state, ...withGrants(username, granted),
        ...(local ? { observers: observers.map(entry => entry.username !== username ? entry
          : role === 'operator' ? { ...entry, role: 'operator' as const } : { username: entry.username, salt: entry.salt, hash: entry.hash }) } : {}),
      });
      return { username, role: local ? role as Role : null, local: Boolean(local), ...grants(username) };
    },
    async addObserver(data: Input): Promise<{ username: string }> {
      const { username, password } = credentials(data);
      if (username.length < 3 || password.length < 12) throw new ServiceError(400, 'credentials');
      if (data.role !== undefined && data.role !== 'observer' && data.role !== 'operator') throw new ServiceError(400, 'invalid');
      const operator = data.role === 'operator';
      const granted = operator ? request(data) : null;
      const created = await account(password);
      const latest = store.state.observers ?? [];
      if (store.state.admin?.username === username || latest.some(entry => entry.username === username)) throw new ServiceError(409, 'observer-duplicate');
      if (latest.length >= 16) throw new ServiceError(409, 'observer-limit');
      await persist({ ...store.state, observers: [...latest, { username, ...created, ...(operator ? { role: 'operator' as const } : {}) }], ...withGrants(username, granted) });
      return { username };
    },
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
