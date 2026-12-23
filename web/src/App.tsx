import { AlertsPage } from './components/alerts/AlertsPage.tsx';
import { CamerasPage } from './components/camera/CamerasPage.tsx';
import { ProductionPage } from './components/production/ProductionPage.tsx';
import { InvitePage } from './components/InvitePage.tsx';
import { setCommands } from './roles.ts';
import { ProjectsPage } from './components/projects/ProjectsPage.tsx';
import { AdminOnly, MorePage } from './components/MorePage.tsx';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Brand, FleetPage, HistoryPage, Shell } from './components/index.js';
import { LibraryPage } from './components/files/LibraryPage.tsx';
import { UpdatePrompt } from './components/UpdatePrompt.tsx';
import { shouldPrompt } from './update.ts';
import type { SessionState } from '../../src/http/routes/session.ts';
import { ApiError, createApi, type HistoryEvent } from './api.ts';
import { subscribeFleet } from './events.ts';
import { MachineDetail } from './components/machine/MachineDetail.tsx';
import { ViewerPage } from './components/viewer/ViewerPage.tsx';
import { NotificationsPage } from './components/admin/NotificationsPage.tsx';
import { AddMachinePage } from './components/machines/AddMachinePage.tsx';
import { ConnectorsPage } from './components/machines/ConnectorsPage.tsx';
import { DiagnosticsPage } from './components/admin/DiagnosticsPage.tsx';
import { AuditPage } from './components/admin/AuditPage.tsx';
import { SecurityPage } from './components/admin/SecurityPage.tsx';
import { AccessPage } from './components/admin/AccessPage.tsx';
import { SetupContinue, SetupInstall, forgetSetupDraft, pendingSetupStep } from './components/setup/SetupWizard.tsx';
import { invitationToken, parseRoute, shellPage } from './route.ts';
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
  // MVP-04.4 : lien d'invitation ou de réinitialisation, lu une fois à l'ouverture.
  const [invitation, setInvitation] = useState(() => invitationToken(location.hash));
  // Version : relue à chaque changement de page (le serveur met en cache la vérification auprès de GitHub, 10 min).
  const signedIn = session.data?.authenticated === true;
  useEffect(() => {
    if (!signedIn) return;
    forgetSetupDraft();
    // Assistant d'installation : reprise des étapes 4 à 8 après la première connexion de l'administrateur (OIDC compris).
    if (session.data?.role === 'admin' && pendingSetupStep() !== null && location.hash !== '#setup') location.hash = 'setup';
  }, [signedIn, session.data?.role]);
  // Centre de notifications (MVP-08.2) : non lues dans la navigation ; relu sur l'événement SSE `alert.created`.
  const alertKey = useMemo(() => ['alerts', session.data?.username, session.data?.role], [session.data?.username, session.data?.role]);
  const alerts = useQuery({ queryKey: alertKey, queryFn: ({ signal }) => api.alerts(signal), enabled: signedIn, refetchInterval: 60_000, retry: false });
  const version = useQuery({ queryKey: ['version'], queryFn: ({ signal }) => api.version(signal), enabled: signedIn, staleTime: 0, retry: false });
  const pageKey = JSON.stringify(page);
  useEffect(() => { if (signedIn) void client.invalidateQueries({ queryKey: ['version'] }); }, [client, pageKey, signedIn]);
  // Annonce de mise à jour : administrateur seulement, selon « plus tard » / « ne pas me rappeler ».
  const [prompt, setPrompt] = useState(false);
  useEffect(() => { if (session.data?.role === 'admin' && shouldPrompt(version.data, Date.now())) setPrompt(true); }, [version.data, session.data?.role, pageKey]);
  const logout = useMutation({ mutationFn: () => api.logout(), retry: false, onSuccess: async () => { await client.cancelQueries(); const next = signedOut(); client.clear(); client.setQueryData(['session'], next); } });
  const toggleLanguage = () => { const language = i18n.resolvedLanguage?.startsWith('fr') ? 'en' : 'fr'; savePreference('fabcore-lang', language); void i18n.changeLanguage(language); };
  // MVP-01.7 : thème du compte, suivi sur tous ses appareils ; le navigateur garde une copie pour l'écran de connexion.
  const accountTheme = session.data?.authenticated ? session.data.theme : undefined;
  useEffect(() => { if (accountTheme) { savePreference('fabcore-theme', accountTheme); setTheme(accountTheme); } }, [accountTheme]);
  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : theme === 'light' ? 'system' : 'dark';
    savePreference('fabcore-theme', next); setTheme(next);
    if (session.data?.authenticated) void client.cancelQueries({ queryKey: ['session'] }).then(() => api.savePreferences(next)).then(() => client.setQueryData<SessionState>(['session'], current => current?.authenticated ? { ...current, theme: next } : current), () => { /* Thème gardé sur cet appareil ; nouvel essai au prochain changement. */ });
  };
  if (!session.data) return <main className="setup area"><Brand /><h1 tabIndex={-1}>{session.isError ? t('failed') : t('loading')}</h1>{session.isError && <button type="button" onClick={() => { void session.refetch(); }}>{t('retry')}</button>}</main>;
  // MVP-04.2 : types de commande de l'opérateur, relus avec la session (toutes les 30 s et après connexion).
  setCommands(session.data.authenticated ? session.data.commands : undefined);
  // Page unique de connexion et d'installation (l'interface historique renvoie ici) : carte centrée, préférences en bas.
  if (!session.data.authenticated || !session.data.role || !session.data.username) return <main className="auth-page">
    <div className="auth-column"><Brand />
      {!session.data.installed ? <SetupInstall api={api} /> : invitation ? <InvitePage api={api} token={invitation} done={() => setInvitation(null)} /> : <Login api={api} factor={session.data.secondFactor} oidc={session.data.oidcEnabled === true} only={session.data.oidcOnly === true} />}
      <div className="row auth-preferences"><button type="button" className="ghost" onClick={toggleLanguage}>{i18n.resolvedLanguage?.startsWith('fr') ? 'English' : 'Français'}</button><button type="button" className="ghost" onClick={toggleTheme}>{i18n.t('themeLabel', { ns: 'common', theme: i18n.t('theme.' + theme, { ns: 'common' }) })}</button></div>
    </div>
  </main>;
  return <Shell username={session.data.username} role={session.data.role} page={shellPage(page)} unread={alerts.data?.unread ?? 0} language={i18n.resolvedLanguage ?? 'fr'} theme={theme} onLanguage={toggleLanguage} onTheme={toggleTheme} onLogout={() => { if (!logout.isPending) logout.mutate(); }} version={version.data} onUpdate={() => setPrompt(true)}>
    {session.data.role === 'admin' && version.data?.updateAvailable && <UpdatePrompt version={version.data} open={prompt} onClose={() => setPrompt(false)} />}
    {logout.isError && <p className="notice" role="alert">{t('error.internal')}</p>}
    {logout.isPending ? <p role="status">{t('loggingOut')}</p> : page.kind === 'security' ? <SecurityPage key={session.data.username} api={api} username={session.data.username} /> : page.kind === 'alerts' ? <AlertsPage api={api} data={alerts.data} failed={alerts.isError} queryKey={alertKey} fleetKey={['fleet', session.data.username, session.data.role]} />: page.kind === 'production' ? <ProductionPage key={session.data.username + ':' + session.data.role} api={api} actor={session.data.username} role={session.data.role} /> : page.kind === 'more' ? <MorePage role={session.data.role} /> : page.kind === 'projects' ? <ProjectsPage key={session.data.username + ':' + session.data.role} api={api} actor={session.data.username} role={session.data.role} /> : <Workshop key={session.data.username + ':' + session.data.role} api={api} username={session.data.username} role={session.data.role} page={page} />}
  </Shell>;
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
  const error = login.error instanceof ApiError && ['credentials', 'oidc-required', 'account-disabled', 'rate', 'response'].includes(login.error.code) ? login.error.code : 'network';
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
function Workshop({ api, username, role, page }: { api: ReturnType<typeof createApi>; username: string; role: 'admin' | 'operator' | 'observer'; page: Route }) {
  const { t } = useTranslation('auth'); const client = useQueryClient();
  const key = useMemo(() => ['fleet', username, role], [username, role]);
  const fleet = useQuery({ queryKey: key, queryFn: ({ signal }) => api.fleet(signal), refetchInterval: false, staleTime: 1000 });
  const [temperatures, setTemperatures] = useState<TemperatureHistory>(() => new Map());
  // MVP-02.4 : activité récente de la vue d'ensemble lue dans l'historique serveur, relue à chaque changement d'état.
  const activityKey = useMemo(() => ['recent-activity', username, role], [username, role]);
  const activity = useQuery({ queryKey: activityKey, queryFn: ({ signal }) => api.history({ type: 'event', limit: 5 }, signal), enabled: page.kind === 'home', refetchInterval: 30_000, staleTime: 5000, retry: false });
  const previous = useRef<Map<string, string> | null>(null);
  useEffect(() => subscribeFleet({ invalidate: () => { void client.invalidateQueries({ queryKey: key }); }, alert: () => { void client.invalidateQueries({ queryKey: ['alerts', username, role] }); } }), [client, key, username, role]);
  useEffect(() => {
    if (!fleet.data) return;
    const machines = fleet.data;
    setTemperatures(history => recordTemperatures(history, machines));
    const states = new Map(machines.map(m => [m.id, m.status as string])), before = previous.current;
    previous.current = states;
    if (before && (before.size !== states.size || [...states].some(([id, status]) => before.get(id) !== status))) void client.invalidateQueries({ queryKey: activityKey });
  }, [fleet.data, client, activityKey]);
  const recent = activity.data ? activity.data.entries.filter((entry): entry is HistoryEvent => entry.type === 'event') : activity.isError ? 'failed' as const : 'loading' as const;
  if (!fleet.data) return <section className="panel stack"><h1 tabIndex={-1}>{fleet.isError ? t('failed') : t('loading')}</h1>{fleet.isError && <button type="button" onClick={() => { void fleet.refetch(); }}>{t('retry')}</button>}</section>;
  // Administration : réservée à l'administrateur (le serveur refuse aussi les autres rôles) ; message explicite (MVP-02.18).
  if (page.kind === 'notifications' || page.kind === 'diagnostics' || page.kind === 'audit' || page.kind === 'access') {
    if (role !== 'admin') return <AdminOnly role={role} />;
    return page.kind === 'notifications' ? <NotificationsPage api={api} machines={fleet.data.map(({ id, name }) => ({ id, name }))} /> : page.kind === 'diagnostics' ? <DiagnosticsPage api={api} /> : page.kind === 'audit' ? <AuditPage api={api} machines={fleet.data} /> : <AccessPage api={api} machines={fleet.data} />;
  }
  if (page.kind === 'setup') return role === 'admin' ? <SetupContinue api={api} /> : <AdminOnly role={role} />;
  if (page.kind === 'machine-add') return role === 'admin' ? <AddMachinePage key={page.connector ?? ''} api={api} preset={page.connector} /> : <AdminOnly role={role} />;
  if (page.kind === 'connectors') return role === 'admin' ? <ConnectorsPage api={api} machines={fleet.data} /> : <AdminOnly role={role} />;
  if (page.kind === 'library-viewer') return <LibraryViewer key={page.id + ':' + role} id={page.id} api={api} role={role} username={username} />;
  if (page.kind === 'viewer') {
    const machine = fleet.data.find(item => item.id === page.id);
    // Clé : changer de fichier ou de session démonte le visualiseur et libère lecture, animation et écouteurs.
    return <>{fleet.isError && <p className="notice" role="status">{t('refreshFailed')}</p>}{machine ? <ViewerPage key={page.id + ':' + role + ':' + JSON.stringify(page.source)} machine={machine} source={page.source} role={role} stale={fleet.isError} api={api} /> : <MachineDetail id={page.id} machines={fleet.data} api={api} actor={username + ':' + role} role={role} samples={[]} stale={fleet.isError} />}</>;
  }
  return <>{fleet.isError && <p className="notice" role="status">{t('refreshFailed')}</p>}{page.kind === 'machine' ? <MachineDetail key={page.id + ':' + role} id={page.id} tab={page.tab} machines={fleet.data} api={api} actor={username + ':' + role} role={role} samples={temperatures.get(page.id) ?? []} stale={fleet.isError} /> : page.kind === 'history' ? <HistoryPage api={api} machines={fleet.data} /> : page.kind === 'library' ? <LibraryPage api={api} machines={fleet.data} role={role} username={username} /> : page.kind === 'cameras' ? <CamerasPage api={api} machines={fleet.data} role={role} /> : <FleetPage machines={fleet.data} overview={page.kind === 'home'} role={role} activity={recent} />}</>;
}

/** Fichier de la bibliothèque dans le visualiseur (MVP-09.3) : nom et type relus dans la liste, sans machine associée. */
function LibraryViewer({ id, api, role, username }: { id: string; api: ReturnType<typeof createApi>; role: 'admin' | 'operator' | 'observer'; username: string }) {
  const { t } = useTranslation('library');
  const library = useQuery({ queryKey: ['library', username, role], queryFn: ({ signal }) => api.library(signal), staleTime: 5000 });
  const entry = library.data?.files.find(file => file.id === id);
  if (!library.data) return <p role={library.isError ? 'alert' : 'status'} className={library.isError ? 'error' : ''}>{t(library.isError ? 'unavailable' : 'loading')}</p>;
  if (!entry || /\.3mf$/i.test(entry.name)) return <section className="panel stack"><p className="error" role="alert">{t('errors.missing')}</p><a className="button ghost" href="#library">{t('title')}</a></section>;
  return <ViewerPage machine={null} source={{ kind: 'library', id: entry.id, name: entry.name, family: entry.family }} role={role} stale={false} api={api} />;
}
