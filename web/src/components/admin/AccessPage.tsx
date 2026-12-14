// Accès (MIG-06.2.3, MVP-04.1) : création d'un compte observateur ou opérateur, puis rôle et machines attribuées
// à chaque compte. Le mot de passe n'est jamais réaffiché. Un compte Pocket ID reçoit son rôle de son groupe :
// on ne règle ici que ses machines.
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ApiError, type createApi, type UserAccess } from '../../api.ts';
import type { MachineData } from '../../types.ts';

type Api = ReturnType<typeof createApi>;
const known = ['credentials', 'observer-duplicate', 'observer-limit', 'storage-unavailable', 'forbidden', 'sign-in', 'invalid', 'machine-unknown', 'admin-access'];

function MachinePicker({ machines, selected, change, legend, disabled }: { machines: MachineData[]; selected: string[]; change(value: string[]): void; legend: string; disabled?: boolean }) {
  const { t } = useTranslation('admin');
  return <fieldset className="stack" disabled={disabled}><legend>{legend}</legend>
    {machines.length ? machines.map(machine => <label key={machine.id} className="row"><input type="checkbox" checked={selected.includes(machine.id)}
      onChange={event => change(event.target.checked ? [...selected, machine.id] : selected.filter(id => id !== machine.id))} />{machine.name}</label>)
      : <small>{t('access.noMachines')}</small>}
  </fieldset>;
}

function UserRow({ user, machines, api }: { user: UserAccess; machines: MachineData[]; api: Api }) {
  const { t } = useTranslation('admin');
  const { t: common } = useTranslation();
  const client = useQueryClient();
  const [role, setRole] = useState<'observer' | 'operator'>(user.role ?? 'operator'), [selected, setSelected] = useState(user.machines);
  const [busy, setBusy] = useState(false), [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  async function save() {
    if (busy) return;
    setBusy(true); setResult(null);
    try {
      await api.setAccess(user.username, user.local ? role : 'operator', role === 'operator' || !user.local ? selected : []);
      setResult({ ok: true, text: t('access.saved') });
      await client.invalidateQueries({ queryKey: ['users'] });
    } catch (error) {
      const code = error instanceof ApiError ? error.code : 'network';
      setResult({ ok: false, text: t(known.includes(code) ? 'access.error.' + code : 'access.error.network') });
    } finally { setBusy(false); }
  }
  const operator = !user.local || role === 'operator';
  return <li className="panel stack" data-user={user.username}>
    <div className="row between wrap"><strong>{user.username}</strong><span>{user.local ? common('role.' + role) : t('access.federated')}</span></div>
    {user.local && <label className="stack">{t('access.role')}<select value={role} disabled={busy} onChange={event => setRole(event.target.value === 'operator' ? 'operator' : 'observer')}>
      <option value="observer">{common('role.observer')}</option><option value="operator">{common('role.operator')}</option></select></label>}
    {operator && <MachinePicker machines={machines} selected={selected} change={setSelected} legend={t('access.machines')} disabled={busy} />}
    <div className="row wrap"><button type="button" disabled={busy} onClick={() => { void save(); }}>{t('access.save')}</button></div>
    {result && <p className={result.ok ? '' : 'error'} role={result.ok ? 'status' : 'alert'}>{result.text}</p>}
  </li>;
}

function UserList({ api, machines }: { api: Api; machines: MachineData[] }) {
  const { t } = useTranslation('admin');
  const client = useQueryClient();
  const users = useQuery({ queryKey: ['users'], queryFn: ({ signal }) => api.users(signal) });
  const [federated, setFederated] = useState(''), [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function assign() {
    if (busy) return;
    if (federated.trim().length < 3) { setError(t('access.error.invalid')); return; }
    setBusy(true); setError('');
    try {
      await api.setAccess(federated.trim(), 'operator', selected);
      setFederated(''); setSelected([]);
      await client.invalidateQueries({ queryKey: ['users'] });
    } catch (failure) {
      const code = failure instanceof ApiError ? failure.code : 'network';
      setError(t(known.includes(code) ? 'access.error.' + code : 'access.error.network'));
    } finally { setBusy(false); }
  }
  return <section className="stack" aria-labelledby="access-users">
    <h2 id="access-users">{t('access.users')}</h2>
    <p>{t('access.usersHelp')}</p>
    {users.isPending ? <p role="status">{t('access.loading')}</p> : users.isError ? <p className="error" role="alert">{t('access.error.network')}</p>
      : users.data.length ? <ul className="stack plain">{users.data.map(user => <UserRow key={user.username + ':' + (user.role ?? '') + ':' + user.machines.join(',')} user={user} machines={machines} api={api} />)}</ul>
      : <p>{t('access.noUsers')}</p>}
    <form className="panel stack" onSubmit={event => { event.preventDefault(); void assign(); }}>
      <h3>{t('access.federatedTitle')}</h3>
      <p>{t('access.federatedHelp')}</p>
      <label className="stack">{t('access.federatedUsername')}<input value={federated} maxLength={128} autoComplete="off" onChange={event => setFederated(event.target.value)} /></label>
      <MachinePicker machines={machines} selected={selected} change={setSelected} legend={t('access.machines')} disabled={busy} />
      <div className="row wrap"><button type="submit" disabled={busy}>{t('access.assign')}</button></div>
      {error && <p className="error" role="alert">{error}</p>}
    </form>
  </section>;
}

export function AccessPage({ api, machines }: { api: Api; machines: MachineData[] }) {
  const { t } = useTranslation('admin');
  const { t: common } = useTranslation();
  const client = useQueryClient();
  const [username, setUsername] = useState(''), [password, setPassword] = useState(''), [confirm, setConfirm] = useState('');
  const [role, setRole] = useState<'observer' | 'operator'>('observer'), [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false), [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  async function submit() {
    if (busy) return;
    if (username.trim().length < 3 || password.length < 12) { setResult({ ok: false, text: t('access.error.credentials') }); return; }
    if (password !== confirm) { setResult({ ok: false, text: t('access.mismatch') }); return; }
    setBusy(true); setResult(null);
    try {
      const created = await api.addObserver(username.trim(), password, role, role === 'operator' ? selected : []);
      setUsername(''); setPassword(''); setConfirm(''); setSelected([]);
      setResult({ ok: true, text: t(role === 'operator' ? 'access.createdOperator' : 'access.created', { username: created.username }) });
      await client.invalidateQueries({ queryKey: ['users'] });
    } catch (error) {
      const code = error instanceof ApiError ? error.code : 'network';
      setResult({ ok: false, text: t(known.includes(code) ? 'access.error.' + code : 'access.error.network') });
    } finally { setBusy(false); setPassword(''); setConfirm(''); }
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
      {role === 'operator' && <MachinePicker machines={machines} selected={selected} change={setSelected} legend={t('access.machines')} disabled={busy} />}
      <div className="row wrap"><button type="submit" className="primary" disabled={busy}>{t('access.create')}</button></div>
      {result && <p className={result.ok ? '' : 'error'} role={result.ok ? 'status' : 'alert'}>{result.text}</p>}
    </form>
    <UserList api={api} machines={machines} />
  </div>;
}
