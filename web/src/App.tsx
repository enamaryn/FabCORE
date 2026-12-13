import { ProductionPage } from './components/production/ProductionPage.tsx';
import { ProjectsPage } from './components/projects/ProjectsPage.tsx';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Brand, FleetPage, HistoryPage, Shell } from './components/index.js';
import { UpdatePrompt } from './components/UpdatePrompt.tsx';
import { shouldPrompt } from './update.ts';
import type { ActivityEntry, MachineData } from './types.js';
import type { SessionState } from '../../src/http/routes/session.ts';
import { ApiError, createApi } from './api.ts';
import { subscribeFleet } from './events.ts';
import { MachineDetail } from './components/machine/MachineDetail.tsx';
import { ViewerPage } from './components/viewer/ViewerPage.tsx';
import { NotificationsPage } from './components/admin/NotificationsPage.tsx';
import { AddMachinePage } from './components/machines/AddMachinePage.tsx';
import { CloudAccountsPage } from './components/cloud/CloudAccountsPage.tsx';
import { DiagnosticsPage } from './components/admin/DiagnosticsPage.tsx';
import { SecurityPage } from './components/admin/SecurityPage.tsx';
import { AccessPage } from './components/admin/AccessPage.tsx';
import { parseRoute } from './route.ts';
import type { Route } from './route.ts';
import { recordTemperatures } from './temperature.ts';
import type { TemperatureHistory } from './temperature.ts';
import { applyTheme, readPreference, savePreference } from './preferences.ts';
import type { Theme } from './preferences.ts';

function usePage() {
  const [page, setPage] = useState<Route>(() => parseRoute(location.hash) ?? { kind: 'home' });
  useEffect(() => { const change = () => { const next = parseRoute(location.hash); if (!next) return; setPage(next); requestAnimationFrame(() => document.querySelector<HTMLElement>('h1')?.focus()); }; addEventListener('hashchange', change); return () => removeEventListener('hashchange', change); }, []);
  return page;
}
export function App() {
  const { t, i18n } = useTranslation('auth');
  const client = useQueryClient();
  const page = usePage();
  const [theme, setTheme] = useState<Theme>(() => { const value = readPreference('fabcore-theme', 'dark'); return value === 'light' || value === 'dark' ? value : 'system'; });
  const signedOut = useMemo(() => () => {
    const current = client.getQueryData<SessionState>(['session']);
    return { installed: current?.installed ?? true, authenticated: false, username: null,
      secondFactor: current?.secondFactor, oidcEnabled: current?.oidcEnabled, oidcOnly: current?.oidcOnly };
  }, [client]);
  const api = useMemo(() => createApi(fetch, () => {
    client.setQueryData(['session'], signedOut());
    for (const key of ['fleet', 'controls', 'files', 'project-board']) void client.cancelQueries({ queryKey: [key] }).then(() => client.removeQueries({ queryKey: [key] }));
  }), [client, signedOut]);
  useEffect(() => applyTheme(theme), [theme]);
  useEffect(() => { document.documentElement.lang = i18n.resolvedLanguage ?? 'fr'; }, [i18n.resolvedLanguage]);
  const session = useQuery({ queryKey: ['session'], queryFn: ({ signal }) => api.session(signal), refetchInterval: 30000 });
  // Version : relue à chaque changement de page (le serveur met en cache la vérification auprès de GitHub, 10 min).
  const signedIn = session.data?.authenticated === true;
  useEffect(() => {
    if (!signedIn) return;
    try {
      sessionStorage.removeItem(draftKey);
      const pending = sessionStorage.getItem('fabcore-setup-notifications');
      sessionStorage.removeItem('fabcore-setup-notifications');
      if (pending === 'yes' && session.data?.role === 'admin') location.hash = 'notifications';
    } catch { /* Storage is optional. */ }
  }, [signedIn, session.data?.role]);
  const version = useQuery({ queryKey: ['version'], queryFn: ({ signal }) => api.version(signal), enabled: signedIn, staleTime: 0, retry: false });
  const pageKey = JSON.stringify(page);
  useEffect(() => { if (signedIn) void client.invalidateQueries({ queryKey: ['version'] }); }, [client, pageKey, signedIn]);
  // Annonce de mise à jour : administrateur seulement, selon « plus tard » / « ne pas me rappeler ».
  const [prompt, setPrompt] = useState(false);
  useEffect(() => { if (session.data?.role === 'admin' && shouldPrompt(version.data, Date.now())) setPrompt(true); }, [version.data, session.data?.role, pageKey]);
  const logout = useMutation({ mutationFn: () => api.logout(), retry: false, onSuccess: async () => { await client.cancelQueries(); const next = signedOut(); client.clear(); client.setQueryData(['session'], next); } });
  const toggleLanguage = () => { const language = i18n.resolvedLanguage?.startsWith('fr') ? 'en' : 'fr'; savePreference('fabcore-lang', language); void i18n.changeLanguage(language); };
  const toggleTheme = () => { const next = theme === 'dark' ? 'light' : theme === 'light' ? 'system' : 'dark'; savePreference('fabcore-theme', next); setTheme(next); };
  if (!session.data) return <main className="setup area"><Brand /><h1 tabIndex={-1}>{session.isError ? t('failed') : t('loading')}</h1>{session.isError && <button type="button" onClick={() => { void session.refetch(); }}>{t('retry')}</button>}</main>;
  // Page unique de connexion et d'installation (l'interface historique renvoie ici) : carte centrée, préférences en bas.
  if (!session.data.authenticated || !session.data.role || !session.data.username) return <main className="auth-page">
    <div className="auth-column"><Brand />
      {!session.data.installed ? <Setup api={api} /> : <Login api={api} factor={session.data.secondFactor} oidc={session.data.oidcEnabled === true} only={session.data.oidcOnly === true} />}
      <div className="row auth-preferences"><button type="button" className="ghost" onClick={toggleLanguage}>{i18n.resolvedLanguage?.startsWith('fr') ? 'English' : 'Français'}</button><button type="button" className="ghost" onClick={toggleTheme}>{i18n.t('themeLabel', { ns: 'common', theme: i18n.t('theme.' + theme, { ns: 'common' }) })}</button></div>
    </div>
  </main>;
  return <Shell username={session.data.username} role={session.data.role} page={page.kind === 'machine' || page.kind === 'viewer' || page.kind === 'machine-add' ? 'machines' : ['notifications', 'diagnostics', 'access', 'security', 'cloud'].includes(page.kind) ? 'home' : page.kind as 'home' | 'machines' | 'history' | 'projects' | 'production'} language={i18n.resolvedLanguage ?? 'fr'} theme={theme} onLanguage={toggleLanguage} onTheme={toggleTheme} onLogout={() => { if (!logout.isPending) logout.mutate(); }} version={version.data} onUpdate={() => setPrompt(true)}>
    {session.data.role === 'admin' && version.data?.updateAvailable && <UpdatePrompt version={version.data} open={prompt} onClose={() => setPrompt(false)} />}
    {logout.isError && <p className="notice" role="alert">{t('error.internal')}</p>}
    {logout.isPending ? <p role="status">{t('loggingOut')}</p> : page.kind === 'security' ? <SecurityPage key={session.data.username} api={api} username={session.data.username} /> : page.kind === 'production' ? <ProductionPage key={session.data.username + ':' + session.data.role} api={api} actor={session.data.username} role={session.data.role} /> : page.kind === 'projects' ? <ProjectsPage key={session.data.username + ':' + session.data.role} api={api} actor={session.data.username} role={session.data.role} /> : <Workshop key={session.data.username + ':' + session.data.role} api={api} username={session.data.username} role={session.data.role} page={page} />}
  </Shell>;
}
// Première installation (MIG-06.2.3) : jeton affiché dans le terminal de FabCore, administrateur local.
const draftKey = 'fabcore-setup-draft';
function setupDraft() {
  try {
    const draft = JSON.parse(sessionStorage.getItem(draftKey) ?? 'null');
    if (typeof draft?.username === 'string' && draft.username.length <= 40 &&
        ['local', 'hybrid', 'oidc'].includes(draft.mode)) return { username: String(draft.username), mode: String(draft.mode) };
  } catch { /* Storage is optional. */ }
  return null;
}
function Setup({ api }: { api: ReturnType<typeof createApi> }) {
  const { t } = useTranslation('admin'); const client = useQueryClient();
  const [draft] = useState(setupDraft);
  const [notifications, setNotifications] = useState(false);
  const [mode, setMode] = useState(draft?.mode ?? '');
  const [token, setToken] = useState(''), [username, setUsername] = useState(draft?.username ?? ''), [password, setPassword] = useState(''), [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  function failed(failure: unknown) {
    const code = failure instanceof ApiError ? failure.code : 'network';
    if (code === 'installed' || code === 'network') void client.invalidateQueries({ queryKey: ['session'] });
    setError(['token', 'expired', 'installed', 'credentials', 'rate', 'storage-unavailable', 'oidc-unavailable'].includes(code) ? code : 'network');
  }
  const check = useMutation({ mutationFn: () => api.checkSetup(token.trim()), retry: false, onError: failed,
    onSuccess: ({ status, totp, requiresOidc }) => {
      const enabled = status === 'ready' || status === 'observer';
      setMode(previous => {
        if (previous === 'local' && !requiresOidc) return 'local';
        if (previous === 'oidc' && status === 'ready' && !totp) return 'oidc';
        return enabled ? 'hybrid' : requiresOidc ? '' : 'local';
      });
    } });
  useEffect(() => {
    if (!check.isSuccess) return;
    try { sessionStorage.setItem(draftKey, JSON.stringify({ username, mode })); } catch { /* Storage is optional. */ }
  }, [username, mode, check.isSuccess]);
  const setup = useMutation({ mutationFn: () => api.setup(token.trim(), username.trim(), password, mode), retry: false,
    onSuccess: async () => {
      setToken(''); setPassword(''); setConfirm('');
      try { sessionStorage.removeItem(draftKey); } catch { /* Storage is optional. */ }
      if (notifications) {
        if (mode === 'oidc') {
          try { sessionStorage.setItem('fabcore-setup-notifications', 'yes'); } catch { /* Optional shortcut. */ }
        } else location.hash = 'notifications';
      }
      await client.invalidateQueries({ queryKey: ['session'] });
    },
    onError: failed });
  return <form className="panel stack auth-card" onSubmit={event => {
    event.preventDefault(); if (setup.isPending || check.isPending) return;
    if (!check.isSuccess) { setError(''); check.mutate(); return; }
    if (!mode) return setError('oidc-unavailable');
    if (username.trim().length < 3 || password.length < 12) return setError('credentials');
    if (password !== confirm) return setError('mismatch');
    setError(''); setup.mutate();
  }}>
    <h1 tabIndex={-1}>{t('setup.title')}</h1><p>{t('setup.help')}</p>
    {!check.isSuccess && draft && <p>{t('setup.resume')}</p>}
    <label className="stack">{t('setup.token')}<input type="password" autoComplete="off" required maxLength={128} value={token} disabled={check.isPending || setup.isPending} onChange={event => { check.reset(); setError(''); setToken(event.target.value); }} /></label>
    {check.isSuccess && <>
    <p role="status">{t('setup.provider.' + check.data.status)}</p>
    {check.data.totp && <p>{t('setup.totp')}</p>}
    {mode && <label className="stack">{t('setup.mode')}<select value={mode} disabled={setup.isPending} onChange={event => setMode(event.target.value)}>
      {!check.data.requiresOidc && <option value="local">{t('setup.local')}</option>}
      {(check.data.status === 'ready' || check.data.status === 'observer') && <option value="hybrid">{t('setup.hybrid')}</option>}
      {check.data.status === 'ready' && !check.data.totp && <option value="oidc">{t('setup.oidc')}</option>}
    </select></label>}
    {mode === 'oidc' && <p>{t('setup.recovery')}</p>}
    <label className="stack">{t('access.username')}<input autoComplete="username" required minLength={3} maxLength={40} value={username} onChange={event => setUsername(event.target.value)} /></label>
    <label className="stack">{t('access.password')}<input type="password" autoComplete="new-password" required minLength={12} maxLength={128} value={password} aria-describedby="setup-password-help" onChange={event => setPassword(event.target.value)} /></label><small id="setup-password-help">{t('access.passwordHelp')}</small>
    <label className="stack">{t('access.confirm')}<input type="password" autoComplete="new-password" required maxLength={128} value={confirm} onChange={event => setConfirm(event.target.value)} /></label>
    <label className="row"><input type="checkbox" checked={notifications} onChange={event => setNotifications(event.target.checked)} />{t('setup.notifications')}</label>
    </>}
    {error && <p className="error" role="alert">{t('setup.error.' + error)}</p>}
    <button type="submit" className="primary auth-submit" disabled={setup.isPending || check.isPending || (check.isSuccess && !mode)}>{t(check.isPending ? 'loading' : check.isSuccess ? 'setup.submit' : 'setup.verify')}</button>
    {check.isSuccess && check.data.status !== 'disabled' && <button type="button" disabled={setup.isPending} onClick={() => { setError(''); check.mutate(); }}>{t('setup.verify')}</button>}
  </form>;
}
function Login({ api, oidc, only, factor }: { factor: SessionState['secondFactor']; api: ReturnType<typeof createApi>; oidc: boolean; only: boolean }) {
  const { t } = useTranslation('auth'); const client = useQueryClient();
  const [code, setCode] = useState('');
  const [alternative, setAlternative] = useState(false);
  // Téléphone perdu : code de récupération personnel à usage unique à la place du code TOTP.
  const [backup, setBackup] = useState(false);
  const recovery = factor === 'recovery';
  const totp = factor === 'totp' && !alternative;
  const [username, setUsername] = useState(''), [password, setPassword] = useState(''), [visible, setVisible] = useState(false);
  // Données de l'ancienne session retirées, session relue sans détacher son observateur (sinon l'écran restait sur le formulaire).
  const login = useMutation({ mutationFn: () => api.login(username, password, recovery || totp ? code : undefined), retry: false, onSettled: () => setCode(''), onSuccess: async () => { setPassword(''); setVisible(false); await client.cancelQueries(); client.removeQueries({ predicate: query => query.queryKey[0] !== 'session' }); await client.invalidateQueries({ queryKey: ['session'] }); } });
  useEffect(() => { const conceal = () => { if (document.hidden) setVisible(false); }; document.addEventListener('visibilitychange', conceal); return () => document.removeEventListener('visibilitychange', conceal); }, []);
  const error = login.error instanceof ApiError && ['credentials', 'rate', 'response'].includes(login.error.code) ? login.error.code : 'network';
  // Échec Pocket ID signalé par le serveur dans le fragment (#oidc-failed), retiré aussitôt de l'adresse.
  const [oidcFailed] = useState(() => location.hash === '#oidc-failed');
  useEffect(() => { if (oidcFailed) history.replaceState(null, '', location.pathname); }, [oidcFailed]);
  return <section className="panel auth-card">
    <h1 tabIndex={-1}>{t('login')}</h1>
    {oidcFailed && !login.isError && <p className="error" role="alert">{t(only ? 'error.oidcOnly' : 'error.oidc')}</p>}
    {oidc && <a className="button auth-oidc" href="/api/oidc/start"><svg viewBox="0 0 24 24" className="ico" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="8" cy="15" r="4" /><path d="m11 12 9-9M17 6l3 3M14 9l2 2" /></svg>{t('oidc')}</a>}
    {totp && !only && <strong>{t('twoFactor')}</strong>}
    {!only && (!oidc || totp || alternative || recovery) && <form className="stack auth-form" onSubmit={event => { event.preventDefault(); if (!login.isPending) { setVisible(false); login.mutate(); } }}>
      <label className="auth-field" htmlFor="login-username">{t('username')}</label><input id="login-username" autoComplete="username" required maxLength={40} value={username} onChange={event => setUsername(event.target.value)} />
      <label className="auth-field" htmlFor="login-password">{t('password')}</label>
      <div className="secret-field auth-secret"><input id="login-password" type={visible ? 'text' : 'password'} autoComplete="current-password" required maxLength={128} value={password} onChange={event => setPassword(event.target.value)} /><button type="button" className="ghost" aria-label={t(visible ? 'hide' : 'show')} aria-pressed={visible} onClick={() => setVisible(value => !value)}><svg viewBox="0 0 24 24" className="ico" fill="none" stroke="currentColor" aria-hidden="true"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" />{visible && <path d="m3 3 18 18" />}</svg></button></div>
      {(totp || recovery) && <label className="stack">{t(recovery ? 'recovery' : backup ? 'backupCode' : 'totp')}
        <input type={recovery ? 'password' : 'text'} autoComplete="one-time-code" inputMode={recovery || backup ? 'text' : 'numeric'}
          autoCapitalize="none" spellCheck={false}
          required pattern={recovery || backup ? undefined : '[0-9]{6}'} maxLength={recovery ? 128 : backup ? 20 : 6}
          value={code} onChange={event => setCode(event.target.value)} />
      </label>}
      {totp && <button type="button" className="ghost" aria-pressed={backup} disabled={login.isPending}
        onClick={() => { setBackup(value => !value); setCode(''); login.reset(); }}>{t(backup ? 'useTotp' : 'recoveryCode')}</button>}
      {login.isError && <p className="error" role="alert">{t('error.' + error)}</p>}
      <button type="submit" className="primary auth-submit" disabled={login.isPending}>{login.isPending ? t('loading') : t('submit')}</button>
    </form>}
    {!only && !recovery && (oidc || factor === 'totp') &&
      <button type="button" className="ghost" aria-expanded={alternative} disabled={login.isPending}
        onClick={() => { setAlternative(!alternative); setVisible(false); setPassword(''); setCode(''); login.reset(); }}>
        {t(alternative ? 'preferred' : 'other')}
      </button>}
  </section>;
}
function Workshop({ api, username, role, page }: { api: ReturnType<typeof createApi>; username: string; role: 'admin' | 'observer'; page: Route }) {
  const { t } = useTranslation('auth'); const client = useQueryClient();
  const key = useMemo(() => ['fleet', username, role], [username, role]);
  const fleet = useQuery({ queryKey: key, queryFn: ({ signal }) => api.fleet(signal), refetchInterval: false, staleTime: 1000 });
  const [temperatures, setTemperatures] = useState<TemperatureHistory>(() => new Map());
  const previous = useRef<MachineData[]>([]); const [events, setEvents] = useState<ActivityEntry[]>([]);
  useEffect(() => subscribeFleet({ invalidate: () => { void client.invalidateQueries({ queryKey: key }); } }), [client, key]);
  useEffect(() => {
    if (!fleet.data) return;
    const machines = fleet.data;
    setTemperatures(history => recordTemperatures(history, machines));
    const before = new Map(previous.current.map(m => [m.id, m])); const changes: ActivityEntry[] = [];
    for (const m of fleet.data) if (m.checkedAt && Number.isFinite(Date.parse(m.checkedAt)) && before.get(m.id)?.status !== m.status) changes.push({ id: m.id + ':' + m.checkedAt, machineId: m.id, machineName: m.name, status: m.status, at: m.checkedAt });
    previous.current = fleet.data;
    if (changes.length) setEvents(items => [...changes, ...items].slice(0, 30));
  }, [fleet.data]);
  if (!fleet.data) return <section className="panel stack"><h1 tabIndex={-1}>{fleet.isError ? t('failed') : t('loading')}</h1>{fleet.isError && <button type="button" onClick={() => { void fleet.refetch(); }}>{t('retry')}</button>}</section>;
  // Administration : réservée à l'administrateur (le serveur refuse aussi l'observateur).
  if (page.kind === 'notifications' || page.kind === 'diagnostics' || page.kind === 'access') {
    if (role !== 'admin') return <FleetPage machines={fleet.data} overview role={role} events={events} />;
    return page.kind === 'notifications' ? <NotificationsPage api={api} /> : page.kind === 'diagnostics' ? <DiagnosticsPage api={api} /> : <AccessPage api={api} />;
  }
  if (page.kind === 'cloud') return role === 'admin' ? <CloudAccountsPage api={api} machines={fleet.data} /> : <FleetPage machines={fleet.data} overview role={role} events={events} />;
  if (page.kind === 'machine-add') return role === 'admin' ? <AddMachinePage api={api} /> : <FleetPage machines={fleet.data} overview={false} role={role} events={events} />;
  if (page.kind === 'viewer') {
    const machine = fleet.data.find(item => item.id === page.id);
    // Clé : changer de fichier ou de session démonte le visualiseur et libère lecture, animation et écouteurs.
    return <>{fleet.isError && <p className="notice" role="status">{t('refreshFailed')}</p>}{machine ? <ViewerPage key={page.id + ':' + role + ':' + JSON.stringify(page.source)} machine={machine} source={page.source} role={role} stale={fleet.isError} api={api} /> : <MachineDetail id={page.id} machines={fleet.data} api={api} actor={username + ':' + role} role={role} samples={[]} stale={fleet.isError} />}</>;
  }
  return <>{fleet.isError && <p className="notice" role="status">{t('refreshFailed')}</p>}{page.kind === 'machine' ? <MachineDetail key={page.id + ':' + role} id={page.id} tab={page.tab} machines={fleet.data} api={api} actor={username + ':' + role} role={role} samples={temperatures.get(page.id) ?? []} stale={fleet.isError} /> : page.kind === 'history' ? <HistoryPage events={events} /> : <FleetPage machines={fleet.data} overview={page.kind === 'home'} role={role} events={events} />}</>;
}
