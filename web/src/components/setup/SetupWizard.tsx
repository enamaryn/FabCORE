// Assistant de première installation en huit étapes (MVP-02.3) sur la logique serveur de MVP-03.1.
// Étapes 1 à 3 avant activation : jeton, administrateur, mode de connexion, puis création du compte.
// Étapes 4 à 8 après connexion de l'administrateur : notifications, SMTP, découverte, machines, vérification.
// Le jeton et les mots de passe restent en mémoire de la page ; seuls l'identifiant, le mode et l'étape suivante
// sont conservés pour reprendre (aucun secret dans le stockage du navigateur).
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ApiError, type createApi, type DiscoveredDevice } from '../../api.ts';
import { NotificationChannel } from '../admin/NotificationsPage.tsx';
import { ChosenMachine, DeviceScan, ManualKinds } from '../machines/AddMachinePage.tsx';
import '../machines/machines.css';

type Api = ReturnType<typeof createApi>;
export const setupSteps = ['activation', 'admin', 'signin', 'notifications', 'smtp', 'discovery', 'machines', 'review'] as const;
/** Première étape qui exige une session administrateur. */
export const firstSignedInStep = 3;

const draftKey = 'fabcore-setup-draft';
const stepKey = 'fabcore-setup-step';
/** Étape à reprendre après activation (localStorage : survit à la connexion OIDC et à la fermeture de l'onglet). */
export function pendingSetupStep(): number | null {
  try {
    const value = Number(localStorage.getItem(stepKey));
    return Number.isInteger(value) && value >= firstSignedInStep && value < setupSteps.length ? value : null;
  } catch { return null; }
}
export function rememberSetupStep(step: number | null) {
  try {
    if (step === null) localStorage.removeItem(stepKey);
    else localStorage.setItem(stepKey, String(step));
  } catch { /* Le stockage est facultatif : l'assistant reste accessible depuis le menu Compte. */ }
}
export function forgetSetupDraft() { try { sessionStorage.removeItem(draftKey); } catch { /* Facultatif. */ } }
function setupDraft() {
  try {
    const draft = JSON.parse(sessionStorage.getItem(draftKey) ?? 'null');
    if (typeof draft?.username === 'string' && draft.username.length <= 40 &&
        ['local', 'hybrid', 'oidc'].includes(draft.mode)) return { username: String(draft.username), mode: String(draft.mode) };
  } catch { /* Le stockage est facultatif. */ }
  return null;
}

export function SetupProgress({ step }: { step: number }) {
  const { t } = useTranslation('admin');
  return <ol className="setup-steps" aria-label={t('setup.progress')}>
    {setupSteps.map((name, index) => <li key={name} data-number={index + 1} className={index === step ? 'current' : index < step ? 'done' : undefined}
      aria-current={index === step ? 'step' : undefined}>{t('setup.steps.' + name)}</li>)}
  </ol>;
}
function StepTitle({ step }: { step: number }) {
  const { t } = useTranslation('admin');
  return <h2 tabIndex={-1} className="setup-step-title">{t('setup.stepTitle', { current: step + 1, total: setupSteps.length, name: t('setup.steps.' + setupSteps[step]) })}</h2>;
}
const focusTitle = () => requestAnimationFrame(() => document.querySelector<HTMLElement>('.setup-step-title')?.focus());

/** Étapes 1 à 3 : avant toute session. `initialStep` sert aux tests de rendu. */
export function SetupInstall({ api, initialStep = 0 }: { api: Api; initialStep?: number }) {
  const { t } = useTranslation('admin'); const client = useQueryClient();
  const [draft] = useState(setupDraft);
  const [step, setStep] = useState(Math.min(Math.max(initialStep, 0), firstSignedInStep - 1));
  const [mode, setMode] = useState(draft?.mode ?? '');
  const [token, setToken] = useState(''), [username, setUsername] = useState(draft?.username ?? ''), [password, setPassword] = useState(''), [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const go = (next: number) => { setError(''); setStep(next); focusTitle(); };
  function failed(failure: unknown) {
    const code = failure instanceof ApiError ? failure.code : 'network';
    if (code === 'installed' || code === 'network') void client.invalidateQueries({ queryKey: ['session'] });
    // Jeton expiré ou refusé à la création : retour à l'étape Activation avec le message.
    if (code === 'token' || code === 'expired') { setStep(0); focusTitle(); }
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
      if (step === 0) go(1);
    } });
  const setup = useMutation({ mutationFn: () => api.setup(token.trim(), username.trim(), password, mode), retry: false,
    onSuccess: async () => {
      setToken(''); setPassword(''); setConfirm('');
      forgetSetupDraft();
      rememberSetupStep(firstSignedInStep);
      await client.invalidateQueries({ queryKey: ['session'] });
    },
    onError: failed });
  const remember = (next: { username?: string; mode?: string }) => {
    try { sessionStorage.setItem(draftKey, JSON.stringify({ username, mode, ...next })); } catch { /* Facultatif. */ }
  };
  const busy = setup.isPending || check.isPending;
  function submit() {
    if (busy) return;
    if (step === 0) { if (check.isSuccess) return go(1); setError(''); check.mutate(); return; }
    if (step === 1) {
      if (username.trim().length < 3 || password.length < 12) return setError('credentials');
      if (password !== confirm) return setError('mismatch');
      remember({}); return go(2);
    }
    if (!check.isSuccess) return go(0);
    if (!mode) return setError('oidc-unavailable');
    remember({}); setError(''); setup.mutate();
  }
  const status = check.data;
  return <form className="panel stack auth-card setup-wizard" noValidate onSubmit={event => { event.preventDefault(); submit(); }}>
    <h1 tabIndex={-1}>{t('setup.title')}</h1>
    <SetupProgress step={step} />
    <StepTitle step={step} />
    {step === 0 && <>
      <p>{t('setup.help')}</p>
      {draft && <p>{t('setup.resume')}</p>}
      <label className="stack">{t('setup.token')}<input type="password" autoComplete="off" required maxLength={128} value={token} disabled={busy}
        onChange={event => { check.reset(); setError(''); setToken(event.target.value); }} /></label>
    </>}
    {step === 1 && <>
      <p>{t('setup.adminHelp')}</p>
      <label className="stack">{t('access.username')}<input autoComplete="username" required minLength={3} maxLength={40} value={username} onChange={event => setUsername(event.target.value)} /></label>
      <label className="stack">{t('access.password')}<input type="password" autoComplete="new-password" required minLength={12} maxLength={128} value={password} aria-describedby="setup-password-help" onChange={event => setPassword(event.target.value)} /></label><small id="setup-password-help">{t('access.passwordHelp')}</small>
      <label className="stack">{t('access.confirm')}<input type="password" autoComplete="new-password" required maxLength={128} value={confirm} onChange={event => setConfirm(event.target.value)} /></label>
    </>}
    {step === 2 && status && <>
      <p role="status">{t('setup.provider.' + status.status)}</p>
      {status.totp && <p>{t('setup.totp')}</p>}
      {mode && <label className="stack">{t('setup.mode')}<select value={mode} disabled={setup.isPending} onChange={event => { setMode(event.target.value); remember({ mode: event.target.value }); }}>
        {!status.requiresOidc && <option value="local">{t('setup.local')}</option>}
        {(status.status === 'ready' || status.status === 'observer') && <option value="hybrid">{t('setup.hybrid')}</option>}
        {status.status === 'ready' && !status.totp && <option value="oidc">{t('setup.oidc')}</option>}
      </select></label>}
      <p className="muted">{t('setup.modeHelp.' + (mode || 'none'))}</p>
      {mode === 'oidc' && <p>{t('setup.recovery')}</p>}
      <p className="notice">{t('setup.lockNotice')}</p>
      {status.status !== 'disabled' && <button type="button" disabled={busy} onClick={() => { setError(''); check.mutate(); }}>{t('setup.verify')}</button>}
    </>}
    {error && <p className="error" role="alert">{t('setup.error.' + error)}</p>}
    <div className="row between wrap setup-actions">
      {step > 0 ? <button type="button" className="ghost" disabled={busy} onClick={() => go(step - 1)}>{t('setup.back')}</button> : <span />}
      <button type="submit" className="primary auth-submit" disabled={busy || (step === 2 && !mode)}>
        {t(busy ? 'setup.working' : step === 0 ? (check.isSuccess ? 'setup.next' : 'setup.verify') : step === 1 ? 'setup.next' : 'setup.submit')}
      </button>
    </div>
  </form>;
}

/** Étapes 4 à 8 : administrateur connecté. Chaque étape est facultative et peut être reprise depuis le menu Compte. */
export function SetupContinue({ api, initialStep }: { api: Api; initialStep?: number }) {
  const { t } = useTranslation('admin');
  const [step, setStep] = useState(() => initialStep ?? pendingSetupStep() ?? firstSignedInStep);
  const [chosen, setChosen] = useState<{ kind: string; detected: DiscoveredDevice | null } | null>(null);
  const [added, setAdded] = useState<string[]>([]);
  const client = useQueryClient();
  const catalog = useQuery({ queryKey: ['connectors'], queryFn: ({ signal }) => api.connectors(signal), staleTime: Infinity, enabled: step === 5 || step === 6 });
  const connectors = catalog.data ?? [];
  const connector = chosen ? connectors.find(item => item.kind === chosen.kind) : undefined;
  const go = (next: number) => { setStep(next); rememberSetupStep(next); focusTitle(); };
  const finish = () => { rememberSetupStep(null); location.hash = 'home'; };
  const choose = (kind: string, detected: DiscoveredDevice | null) => { setChosen({ kind, detected }); go(6); };
  return <div className="stack setup-wizard setup-continue machine-admin">
    <div className="hero"><div><h1 tabIndex={-1}>{t('setup.title')}</h1><p>{t('setup.continueIntro')}</p></div></div>
    <SetupProgress step={step} />
    <section className="panel stack">
      <StepTitle step={step} />
      <p>{t('setup.intro.' + setupSteps[step])}</p>
    </section>
    {step === 3 && <NotificationChannel api={api} channel="ntfy" />}
    {step === 4 && <NotificationChannel api={api} channel="smtp" />}
    {step === 5 && (catalog.isError ? <p className="error" role="alert">{t('setup.loadFailed')}</p> : <DeviceScan api={api} connectors={connectors} onChoose={choose} />)}
    {step === 6 && <>
      {added.length > 0 && <section className="panel stack" aria-live="polite"><h2>{t('setup.added')}</h2><ul>{added.map((name, index) => <li key={index}>{name}</li>)}</ul></section>}
      {chosen && connector ? <ChosenMachine key={chosen.kind + ':' + (chosen.detected?.host ?? '') + ':' + added.length} api={api} connector={connector} detected={chosen.detected}
        onChange={() => setChosen(null)}
        onSaved={(_id, name) => { setAdded(items => [...items, name || connector.model]); setChosen(null); void client.invalidateQueries({ queryKey: ['fleet'] }); }} />
        : <>
          <ManualKinds connectors={connectors} onChoose={kind => setChosen({ kind, detected: null })} />
          <button type="button" className="ghost" onClick={() => go(5)}>{t('setup.scanAgain')}</button>
        </>}
    </>}
    {step === 7 && <SetupReview api={api} />}
    <div className="row between wrap setup-actions">
      {step > firstSignedInStep ? <button type="button" className="ghost" onClick={() => { setChosen(null); go(step - 1); }}>{t('setup.back')}</button> : <span />}
      <div className="row wrap">
        {step < 7 && <button type="button" className="ghost" onClick={finish}>{t('setup.later')}</button>}
        {step < 7 ? <button type="button" className="primary" onClick={() => { setChosen(null); go(step + 1); }}>{t('setup.next')}</button>
          : <button type="button" className="primary" onClick={finish}>{t('setup.finish')}</button>}
      </div>
    </div>
  </div>;
}

/** Vérification : état réel relu sur le serveur, sans donnée supposée. */
function SetupReview({ api }: { api: Api }) {
  const { t } = useTranslation('admin');
  const session = useQuery({ queryKey: ['session'], queryFn: ({ signal }) => api.session(signal) });
  const notifications = useQuery({ queryKey: ['notifications'], queryFn: ({ signal }) => api.notifications(signal), staleTime: 0 });
  const fleet = useQuery({ queryKey: ['setup-fleet'], queryFn: ({ signal }) => api.fleet(signal), staleTime: 0 });
  const unknown = t('setup.review.unknown');
  const mode = session.data ? session.data.oidcOnly ? t('setup.oidc') : session.data.oidcEnabled ? t('setup.hybrid') : t('setup.local') : unknown;
  const ntfy = notifications.data ? t('setup.review.ntfy.' + notifications.data.ntfy.mode) : unknown;
  const smtp = notifications.data ? t(notifications.data.smtp.enabled ? 'setup.review.on' : 'setup.review.off') : unknown;
  const machines = fleet.data ? t('setup.review.machines', { count: fleet.data.length }) : unknown;
  const rows: [string, string][] = [
    [t('setup.review.lock'), session.data?.installed ? t('setup.review.locked') : unknown],
    [t('setup.review.admin'), session.data?.username ?? unknown],
    [t('setup.review.mode'), mode],
    [t('setup.steps.notifications'), ntfy],
    ['SMTP', smtp],
    [t('setup.steps.machines'), machines],
  ];
  return <section className="panel stack">
    <dl className="setup-review">{rows.map(([label, value]) => <div key={label} className="row between wrap"><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    {session.data && !session.data.oidcOnly && <p>{t('setup.review.security')} <a href="#security">{t('setup.review.securityLink')}</a></p>}
  </section>;
}
