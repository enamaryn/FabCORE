// Accès (MIG-06.2.3, MVP-04.1, MVP-04.2) : création d'un compte observateur ou opérateur ; pour chaque opérateur,
// machines (une à une ou par groupe) et types de commande. Groupes de machines gérés ici. Le mot de passe n'est
// jamais réaffiché. Un compte Pocket ID reçoit son rôle de son groupe : on ne règle ici que ses attributions.
// L'arrêt d'urgence reste toujours permis sur une machine attribuée ; le serveur vérifie chaque droit.
// MVP-07.3 : par compte existant, caméras visibles (toutes celles de ses machines, ou seulement celles cochées).
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ApiError, type createApi, type Grants, type IssuedLink, type MachineGroup, type PendingInvitation, type UserAccess } from '../../api.ts';
import { commandKinds, type CommandKind } from '../../roles.ts';
import type { MachineData } from '../../types.ts';
import { OidcPanel } from './OidcPanel.tsx';

type Api = ReturnType<typeof createApi>;
const known = ['email', 'account-disabled', 'expired', 'credentials', 'observer-duplicate', 'observer-limit', 'storage-unavailable', 'forbidden', 'sign-in', 'invalid', 'machine-unknown', 'admin-access', 'group-unknown', 'group-duplicate', 'group-limit', 'missing'];
const all = (): Grants => ({ machines: [], groups: [], commands: [...commandKinds] });

function useProblem() {
  const { t } = useTranslation('admin');
  return (error: unknown) => {
    const code = error instanceof ApiError ? error.code : 'network';
    return t(known.includes(code) ? 'access.error.' + code : 'access.error.network');
  };
}

function Checks<T extends string>({ items, selected, change, legend, empty, disabled }: {
  items: { id: T; label: string }[]; selected: readonly T[]; change(value: T[]): void; legend: string; empty?: string; disabled?: boolean | undefined;
}) {
  return <fieldset className="stack" disabled={disabled}><legend>{legend}</legend>
    {items.length ? items.map(item => <label key={item.id} className="row"><input type="checkbox" checked={selected.includes(item.id)}
      onChange={event => change(event.target.checked ? items.map(entry => entry.id).filter(id => id === item.id || selected.includes(id)) : selected.filter(id => id !== item.id))} />{item.label}</label>)
      : empty && <small>{empty}</small>}
  </fieldset>;
}

/** Machines, groupes et types de commande d'un opérateur. */
function GrantFields({ grants, change, machines, groups, disabled }: { grants: Grants; change(value: Grants): void; machines: MachineData[]; groups: MachineGroup[]; disabled?: boolean | undefined }) {
  const { t } = useTranslation('admin');
  return <>
    <Checks items={groups.map(group => ({ id: group.id, label: group.name + ' (' + group.machines.length + ')' }))} selected={grants.groups} change={value => change({ ...grants, groups: value })}
      legend={t('access.groups')} empty={t('access.noGroups')} disabled={disabled} />
    <Checks items={machines.map(machine => ({ id: machine.id, label: machine.name }))} selected={grants.machines} change={value => change({ ...grants, machines: value })}
      legend={t('access.machines')} empty={t('access.noMachines')} disabled={disabled} />
    <Checks<CommandKind> items={commandKinds.map(kind => ({ id: kind, label: t('access.command.' + kind) }))} selected={grants.commands} change={value => change({ ...grants, commands: value })}
      legend={t('access.commands')} disabled={disabled} />
    <small>{t('access.emergencyAlways')}</small>
  </>;
}

function UserRow({ user, machines, groups, api }: { user: UserAccess; machines: MachineData[]; groups: MachineGroup[]; api: Api }) {
  const { t } = useTranslation('admin');
  const { t: common } = useTranslation();
  const client = useQueryClient(), problem = useProblem();
  const [role, setRole] = useState<'observer' | 'operator'>(user.role ?? 'operator');
  const [grants, setGrants] = useState<Grants>({ machines: user.machines, groups: user.groups, commands: user.commands });
  const [cameras, setCameras] = useState<string[] | null>(user.cameras);
  const [busy, setBusy] = useState(false), [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  async function save() {
    if (busy) return;
    setBusy(true); setResult(null);
    try {
      const operator = !user.local || role === 'operator';
      await api.setAccess(user.username, user.local ? role : 'operator', operator ? grants : all(), cameras);
      setResult({ ok: true, text: t('access.saved') });
      await client.invalidateQueries({ queryKey: ['users'] });
    } catch (error) { setResult({ ok: false, text: problem(error) }); } finally { setBusy(false); }
  }
  const operator = !user.local || role === 'operator';
  return <li className="panel stack" data-user={user.username}>
    <div className="row between wrap"><strong>{user.username}</strong><span>{user.local ? common('role.' + role) : t('access.federated')}</span></div>
    {user.local && <label className="stack">{t('access.role')}<select value={role} disabled={busy} onChange={event => setRole(event.target.value === 'operator' ? 'operator' : 'observer')}>
      <option value="observer">{common('role.observer')}</option><option value="operator">{common('role.operator')}</option></select></label>}
    {operator && <GrantFields grants={grants} change={setGrants} machines={machines} groups={groups} disabled={busy} />}
    <CameraFields cameras={cameras} change={setCameras} machines={machines} disabled={busy} />
    <div className="row wrap"><button type="button" disabled={busy} onClick={() => { void save(); }}>{t('access.save')}</button></div>
    {result && <p className={result.ok ? '' : 'error'} role={result.ok ? 'status' : 'alert'}>{result.text}</p>}
    <AccountActions user={user} api={api} />
  </li>;
}

/** MVP-07.3 · caméras d'un compte : `null` toutes celles des machines qu'il voit, sinon les machines cochées. */
export function CameraFields({ cameras, change, machines, disabled }: { cameras: string[] | null; change(value: string[] | null): void; machines: MachineData[]; disabled?: boolean | undefined }) {
  const { t } = useTranslation('admin');
  const filmed = machines.filter(machine => machine.capabilities?.camera === true);
  return <fieldset className="stack" disabled={disabled} data-access="cameras"><legend>{t('access.cameras')}</legend>
    <label className="row"><input type="checkbox" checked={cameras !== null} onChange={event => change(event.target.checked ? filmed.map(machine => machine.id) : null)} />{t('access.camerasRestrict')}</label>
    {cameras === null ? <small>{t('access.camerasAll')}</small> : <Checks items={filmed.map(machine => ({ id: machine.id, label: machine.name }))} selected={cameras} change={change}
      legend={t('access.camerasAllowed')} empty={t('access.noCameras')} disabled={disabled} />}
  </fieldset>;
}

/** MVP-04.4 · désactivation, lien de réinitialisation, retrait du 2FA. Le lien n'est affiché qu'une fois. */
function AccountActions({ user, api }: { user: UserAccess; api: Api }) {
  const { t } = useTranslation('admin');
  const client = useQueryClient(), problem = useProblem();
  const [busy, setBusy] = useState(false), [result, setResult] = useState<{ ok: boolean; text: string } | null>(null), [link, setLink] = useState<IssuedLink | null>(null);
  async function run(action: () => Promise<string>) {
    if (busy) return;
    setBusy(true); setResult(null);
    try { setResult({ ok: true, text: await action() }); await client.invalidateQueries({ queryKey: ['users'] }); }
    catch (error) { setResult({ ok: false, text: problem(error) }); } finally { setBusy(false); }
  }
  return <div className="stack">
    {user.disabled && <p className="notice">{t('access.disabledNotice')}</p>}
    <div className="row wrap">
      <button type="button" className={user.disabled ? '' : 'danger'} disabled={busy}
        onClick={() => { void run(async () => { await api.setDisabled(user.username, !user.disabled); return t(user.disabled ? 'access.enabled' : 'access.disabledDone'); }); }}>
        {t(user.disabled ? 'access.enable' : 'access.disable')}</button>
      {user.local && <button type="button" disabled={busy} onClick={() => { void run(async () => { const issued = await api.resetLink(user.username); setLink(issued); return t(issued.emailed ? 'access.resetEmailed' : 'access.resetIssued'); }); }}>{t('access.reset')}</button>}
      {user.local && user.totp && <button type="button" disabled={busy} onClick={() => { void run(async () => { await api.removeTotp(user.username); return t('access.totpRemoved'); }); }}>{t('access.removeTotp')}</button>}
    </div>
    {link && <IssuedLinkView link={link} />}
    {result && <p className={result.ok ? '' : 'error'} role={result.ok ? 'status' : 'alert'}>{result.text}</p>}
  </div>;
}

function IssuedLinkView({ link }: { link: IssuedLink }) {
  const { t, i18n } = useTranslation('admin');
  return <div className="stack">
    <label className="stack">{t('access.link')}<input readOnly value={link.link} onFocus={event => event.target.select()} /></label>
    <small>{t('access.linkHelp', { date: new Date(link.expires).toLocaleString(i18n.resolvedLanguage) })}</small>
  </div>;
}

/** MVP-04.4 · invitation par e-mail (si SMTP est configuré) ou par lien à transmettre. */
function InviteForm({ api, machines, groups }: { api: Api; machines: MachineData[]; groups: MachineGroup[] }) {
  const { t } = useTranslation('admin');
  const { t: common } = useTranslation();
  const client = useQueryClient(), problem = useProblem();
  const [username, setUsername] = useState(''), [email, setEmail] = useState(''), [role, setRole] = useState<'observer' | 'operator'>('observer');
  const [grants, setGrants] = useState<Grants>(all), [busy, setBusy] = useState(false), [error, setError] = useState(''), [link, setLink] = useState<IssuedLink | null>(null);
  async function submit() {
    if (busy) return;
    setBusy(true); setError(''); setLink(null);
    try {
      const issued = await api.invite({ username: username.trim(), email: email.trim(), role, ...(role === 'operator' ? grants : {}) });
      setLink(issued); setUsername(''); setEmail(''); setGrants(all());
      await client.invalidateQueries({ queryKey: ['users'] });
    } catch (failure) { setError(problem(failure)); } finally { setBusy(false); }
  }
  return <form className="panel stack" onSubmit={event => { event.preventDefault(); void submit(); }}>
    <h3>{t('access.inviteTitle')}</h3>
    <p>{t('access.inviteHelp')}</p>
    <label className="stack">{t('access.role')}<select value={role} onChange={event => setRole(event.target.value === 'operator' ? 'operator' : 'observer')}>
      <option value="observer">{common('role.observer')}</option><option value="operator">{common('role.operator')}</option></select></label>
    <label className="stack">{t('access.username')}<input value={username} minLength={3} maxLength={40} autoComplete="off" required onChange={event => setUsername(event.target.value)} /></label>
    <label className="stack">{t('access.email')}<input type="email" value={email} maxLength={254} autoComplete="off" onChange={event => setEmail(event.target.value)} /></label>
    {role === 'operator' && <GrantFields grants={grants} change={setGrants} machines={machines} groups={groups} disabled={busy} />}
    <div className="row wrap"><button type="submit" className="primary" disabled={busy}>{t('access.invite')}</button></div>
    {link && <><p role="status">{t(link.emailed ? 'access.invitedEmailed' : 'access.invitedLink', { username: link.username })}</p><IssuedLinkView link={link} /></>}
    {error && <p className="error" role="alert">{error}</p>}
  </form>;
}

function PendingRow({ entry, api }: { entry: PendingInvitation; api: Api }) {
  const { t, i18n } = useTranslation('admin');
  const client = useQueryClient(), problem = useProblem();
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function cancel() {
    if (busy) return;
    setBusy(true); setError('');
    try { await api.cancelInvitation(entry.username); await client.invalidateQueries({ queryKey: ['users'] }); } catch (failure) { setError(problem(failure)); } finally { setBusy(false); }
  }
  return <li className="row between wrap" data-invitation={entry.username}>
    <span>{t(entry.kind === 'invite' ? 'access.pendingInvite' : 'access.pendingReset', { username: entry.username, date: new Date(entry.expires).toLocaleString(i18n.resolvedLanguage) })}{entry.email ? ' · ' + entry.email : ''}</span>
    <button type="button" disabled={busy} onClick={() => { void cancel(); }}>{t('access.cancelInvitation')}</button>
    {error && <p className="error" role="alert">{error}</p>}
  </li>;
}

function GroupRow({ group, machines, api }: { group: MachineGroup; machines: MachineData[]; api: Api }) {
  const { t } = useTranslation('admin');
  const client = useQueryClient(), problem = useProblem();
  const [name, setName] = useState(group.name), [selected, setSelected] = useState(group.machines);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function run(action: () => Promise<unknown>) {
    if (busy) return;
    setBusy(true); setError('');
    try { await action(); await Promise.all([client.invalidateQueries({ queryKey: ['machine-groups'] }), client.invalidateQueries({ queryKey: ['users'] })]); }
    catch (failure) { setError(problem(failure)); } finally { setBusy(false); }
  }
  return <li className="panel stack" data-group={group.id}>
    <label className="stack">{t('access.groupName')}<input value={name} maxLength={60} disabled={busy} onChange={event => setName(event.target.value)} /></label>
    <Checks items={machines.map(machine => ({ id: machine.id, label: machine.name }))} selected={selected} change={setSelected} legend={t('access.groupMachines')} empty={t('access.noMachines')} disabled={busy} />
    <div className="row wrap">
      <button type="button" disabled={busy} onClick={() => { void run(() => api.saveMachineGroup({ id: group.id, name: name.trim(), machines: selected })); }}>{t('access.save')}</button>
      <button type="button" className="danger" disabled={busy} onClick={() => { void run(() => api.deleteMachineGroup(group.id)); }}>{t('access.deleteGroup')}</button>
    </div>
    {error && <p className="error" role="alert">{error}</p>}
  </li>;
}

function GroupList({ api, machines, groups }: { api: Api; machines: MachineData[]; groups: MachineGroup[] | undefined }) {
  const { t } = useTranslation('admin');
  const client = useQueryClient(), problem = useProblem();
  const [name, setName] = useState(''), [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function create() {
    if (busy) return;
    if (!name.trim()) { setError(t('access.error.invalid')); return; }
    setBusy(true); setError('');
    try {
      await api.saveMachineGroup({ name: name.trim(), machines: selected });
      setName(''); setSelected([]);
      await client.invalidateQueries({ queryKey: ['machine-groups'] });
    } catch (failure) { setError(problem(failure)); } finally { setBusy(false); }
  }
  return <section className="stack" aria-labelledby="access-groups">
    <h2 id="access-groups">{t('access.groupsTitle')}</h2>
    <p>{t('access.groupsHelp')}</p>
    {groups?.length ? <ul className="stack plain">{groups.map(group => <GroupRow key={group.id + ':' + group.name + ':' + group.machines.join(',')} group={group} machines={machines} api={api} />)}</ul> : null}
    <form className="panel stack" onSubmit={event => { event.preventDefault(); void create(); }}>
      <label className="stack">{t('access.groupName')}<input value={name} maxLength={60} autoComplete="off" onChange={event => setName(event.target.value)} /></label>
      <Checks items={machines.map(machine => ({ id: machine.id, label: machine.name }))} selected={selected} change={setSelected} legend={t('access.groupMachines')} empty={t('access.noMachines')} disabled={busy} />
      <div className="row wrap"><button type="submit" disabled={busy}>{t('access.createGroup')}</button></div>
      {error && <p className="error" role="alert">{error}</p>}
    </form>
  </section>;
}

function UserList({ api, machines, groups }: { api: Api; machines: MachineData[]; groups: MachineGroup[] }) {
  const { t } = useTranslation('admin');
  const client = useQueryClient(), problem = useProblem();
  const users = useQuery({ queryKey: ['users'], queryFn: ({ signal }) => api.users(signal) });
  const [federated, setFederated] = useState(''), [grants, setGrants] = useState<Grants>(all);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function assign() {
    if (busy) return;
    if (federated.trim().length < 3) { setError(t('access.error.invalid')); return; }
    setBusy(true); setError('');
    try {
      await api.setAccess(federated.trim(), 'operator', grants);
      setFederated(''); setGrants(all());
      await client.invalidateQueries({ queryKey: ['users'] });
    } catch (failure) { setError(problem(failure)); } finally { setBusy(false); }
  }
  return <section className="stack" aria-labelledby="access-users">
    <h2 id="access-users">{t('access.users')}</h2>
    <p>{t('access.usersHelp')}</p>
    {users.isPending ? <p role="status">{t('access.loading')}</p> : users.isError ? <p className="error" role="alert">{t('access.error.network')}</p>
      : users.data.users.length ? <ul className="stack plain">{users.data.users.map(user => <UserRow key={JSON.stringify(user)} user={user} machines={machines} groups={groups} api={api} />)}</ul>
      : <p>{t('access.noUsers')}</p>}
    {users.data?.invitations.length ? <><h3>{t('access.pending')}</h3><ul className="stack plain">{users.data.invitations.map(entry => <PendingRow key={entry.kind + ':' + entry.username} entry={entry} api={api} />)}</ul></> : null}
    <InviteForm api={api} machines={machines} groups={groups} />
    <form className="panel stack" onSubmit={event => { event.preventDefault(); void assign(); }}>
      <h3>{t('access.federatedTitle')}</h3>
      <p>{t('access.federatedHelp')}</p>
      <label className="stack">{t('access.federatedUsername')}<input value={federated} maxLength={40} autoComplete="off" onChange={event => setFederated(event.target.value)} /></label>
      <GrantFields grants={grants} change={setGrants} machines={machines} groups={groups} disabled={busy} />
      <div className="row wrap"><button type="submit" disabled={busy}>{t('access.assign')}</button></div>
      {error && <p className="error" role="alert">{error}</p>}
    </form>
  </section>;
}

export function AccessPage({ api, machines }: { api: Api; machines: MachineData[] }) {
  const { t } = useTranslation('admin');
  const { t: common } = useTranslation();
  const client = useQueryClient(), problem = useProblem();
  const groups = useQuery({ queryKey: ['machine-groups'], queryFn: ({ signal }) => api.machineGroups(signal) });
  const [username, setUsername] = useState(''), [password, setPassword] = useState(''), [confirm, setConfirm] = useState('');
  const [role, setRole] = useState<'observer' | 'operator'>('observer'), [grants, setGrants] = useState<Grants>(all);
  const [busy, setBusy] = useState(false), [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  async function submit() {
    if (busy) return;
    if (username.trim().length < 3 || password.length < 12) { setResult({ ok: false, text: t('access.error.credentials') }); return; }
    if (password !== confirm) { setResult({ ok: false, text: t('access.mismatch') }); return; }
    setBusy(true); setResult(null);
    try {
      const created = await api.addObserver(username.trim(), password, role, role === 'operator' ? grants : all());
      setUsername(''); setPassword(''); setConfirm(''); setGrants(all());
      setResult({ ok: true, text: t(role === 'operator' ? 'access.createdOperator' : 'access.created', { username: created.username }) });
      await client.invalidateQueries({ queryKey: ['users'] });
    } catch (error) { setResult({ ok: false, text: problem(error) }); } finally { setBusy(false); setPassword(''); setConfirm(''); }
  }
  return <div className="stack">
    <form className="panel stack" onSubmit={event => { event.preventDefault(); void submit(); }}>
      <h1 tabIndex={-1}>{t('access.title')}</h1>
      <p>{t('access.help')}</p>
      <p>{t('access.operatorHelp')}</p>
      <label className="stack">{t('access.role')}<select value={role} onChange={event => setRole(event.target.value === 'operator' ? 'operator' : 'observer')}>
        <option value="observer">{common('role.observer')}</option><option value="operator">{common('role.operator')}</option></select></label>
      <label className="stack">{t('access.username')}<input value={username} minLength={3} maxLength={40} autoComplete="off" required onChange={event => setUsername(event.target.value)} /></label>
      <label className="stack">{t('access.password')}<input type="password" value={password} minLength={12} maxLength={128} autoComplete="new-password" required aria-describedby="access-password-help" onChange={event => setPassword(event.target.value)} /></label><small id="access-password-help">{t('access.passwordHelp')}</small>
      <label className="stack">{t('access.confirm')}<input type="password" value={confirm} maxLength={128} autoComplete="new-password" required onChange={event => setConfirm(event.target.value)} /></label>
      {role === 'operator' && <GrantFields grants={grants} change={setGrants} machines={machines} groups={groups.data ?? []} disabled={busy} />}
      <div className="row wrap"><button type="submit" className="primary" disabled={busy}>{t('access.create')}</button></div>
      {result && <p className={result.ok ? '' : 'error'} role={result.ok ? 'status' : 'alert'}>{result.text}</p>}
    </form>
    <OidcPanel api={api} />
    <GroupList api={api} machines={machines} groups={groups.data} />
    <UserList api={api} machines={machines} groups={groups.data ?? []} />
  </div>;
}
