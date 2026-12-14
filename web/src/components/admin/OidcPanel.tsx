// Assistant Pocket ID (MVP-04.3) : 1. réglages du client et correspondance des groupes, vérifiés par découverte
// puis enregistrés (secret chiffré côté serveur) ; 2. connexion d'essai, qui n'ouvre aucune session et montre
// l'identité, les groupes reçus et le rôle obtenu ; 3. association de ce compte Pocket ID à l'administrateur ;
// 4. mode de connexion. Les variables FABCORE_OIDC_* restent prioritaires : l'assistant passe alors en lecture.
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ApiError, type createApi, type OidcSettingsInput, type OidcSettingsView } from '../../api.ts';

type Api = ReturnType<typeof createApi>;
const known = ['invalid', 'oidc-secret', 'oidc-env', 'https-required', 'oidc-unavailable', 'oidc-required', 'oidc-admin-untested', 'storage-unavailable', 'forbidden', 'sign-in', 'rate'];
const fields = ['issuer', 'clientId', 'clientSecret', 'adminGroup', 'operatorGroup', 'observerGroup'] as const;

function initial(view: OidcSettingsView): OidcSettingsInput {
  return { issuer: view.issuer ?? '', clientId: view.clientId ?? '', clientSecret: '', adminGroup: view.adminGroup ?? '', operatorGroup: view.operatorGroup ?? '', observerGroup: view.observerGroup ?? '' };
}

function Form({ view, api }: { view: OidcSettingsView; api: Api }) {
  const { t } = useTranslation('admin');
  const client = useQueryClient();
  const [form, setForm] = useState(() => initial(view));
  const [busy, setBusy] = useState(false), [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const readOnly = view.source === 'env' || !view.secure;
  async function run(action: () => Promise<string>) {
    if (busy) return;
    setBusy(true); setResult(null);
    try { setResult({ ok: true, text: await action() }); } catch (error) {
      const code = error instanceof ApiError ? error.code : 'network';
      setResult({ ok: false, text: t(known.includes(code) ? 'oidc.error.' + code : 'oidc.error.network') });
    } finally { setBusy(false); }
  }
  const save = () => run(async () => {
    const next = await api.saveOidc(form);
    client.setQueryData(['oidc-settings'], next);
    setForm(current => ({ ...current, clientSecret: '' }));
    return t('oidc.saved');
  });
  const check = () => run(async () => {
    const status = await api.checkOidc(form);
    if (status !== 'ready') throw new ApiError('oidc-unavailable', 503);
    return t('oidc.reachable');
  });
  return <form className="stack" onSubmit={event => { event.preventDefault(); void save(); }}>
    <h3>{t('oidc.step1')}</h3>
    <p>{t('oidc.redirectHelp')} <code>{view.redirectUri}</code></p>
    {fields.map(field => <label key={field} className="stack">{t('oidc.field.' + field)}
      <input value={form[field]} type={field === 'clientSecret' ? 'password' : 'text'} disabled={readOnly || busy} autoComplete="off"
        placeholder={field === 'clientSecret' && view.secretSet ? t('oidc.secretKept') : field === 'issuer' ? 'https://id.example.com' : ''}
        onChange={event => setForm(current => ({ ...current, [field]: event.target.value }))} /></label>)}
    <small>{t('oidc.groupsHelp')}</small>
    {!readOnly && <div className="row wrap">
      <button type="button" disabled={busy} onClick={() => { void check(); }}>{t('oidc.check')}</button>
      <button type="submit" className="primary" disabled={busy}>{t('oidc.save')}</button>
    </div>}
    {result && <p className={result.ok ? '' : 'error'} role={result.ok ? 'status' : 'alert'}>{result.text}</p>}
  </form>;
}

export function OidcPanel({ api }: { api: Api }) {
  const { t } = useTranslation('admin');
  const { t: common } = useTranslation();
  const client = useQueryClient();
  const settings = useQuery({ queryKey: ['oidc-settings'], queryFn: ({ signal }) => api.oidcSettings(signal) });
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function update(action: () => Promise<OidcSettingsView>) {
    if (busy) return;
    setBusy(true); setError('');
    try { client.setQueryData(['oidc-settings'], await action()); } catch (failure) {
      const code = failure instanceof ApiError ? failure.code : 'network';
      setError(t(known.includes(code) ? 'oidc.error.' + code : 'oidc.error.network'));
    } finally { setBusy(false); }
  }
  if (settings.isPending) return <section className="panel stack" id="access-oidc"><h2>{t('oidc.title')}</h2><p role="status">{t('access.loading')}</p></section>;
  if (settings.isError) return <section className="panel stack" id="access-oidc"><h2>{t('oidc.title')}</h2><p className="error" role="alert">{t('oidc.error.network')}</p></section>;
  const view = settings.data;
  const test = view.test;
  return <section className="panel stack" id="access-oidc" aria-labelledby="oidc-title">
    <h2 id="oidc-title">{t('oidc.title')}</h2>
    <p>{t('oidc.help')}</p>
    {!view.secure && <p className="notice">{t('oidc.httpsRequired')}</p>}
    {view.source === 'env' && <p className="notice">{t('oidc.envSource')}</p>}
    <Form key={view.source + ':' + (view.issuer ?? '') + ':' + (view.clientId ?? '')} view={view} api={api} />

    <h3>{t('oidc.step2')}</h3>
    <p>{t('oidc.testHelp')}</p>
    {view.active ? <a className="button" href="/api/oidc/test">{t('oidc.test')}</a> : <p>{t('oidc.saveFirst')}</p>}
    {test && <div className="stack" role="status">
      <p>{t('oidc.testResult', { username: test.username })}</p>
      <p>{t('oidc.testGroups', { groups: test.groups.length ? test.groups.join(', ') : '—' })}</p>
      <p>{test.role ? t('oidc.testRole', { role: common('role.' + test.role) }) : t('oidc.testNoRole')}</p>
    </div>}

    <h3>{t('oidc.step3')}</h3>
    <p>{t('oidc.linkHelp')}</p>
    <p>{t(view.adminLinked ? 'oidc.linked' : 'oidc.notLinked')}</p>
    <div className="row wrap">
      {test && !test.linkedAdmin && <button type="button" disabled={busy} onClick={() => { void update(() => api.linkOidcAdmin(true)); }}>{t('oidc.link', { username: test.username })}</button>}
      {view.adminLinked && <button type="button" disabled={busy} onClick={() => { void update(() => api.linkOidcAdmin(false)); }}>{t('oidc.unlink')}</button>}
    </div>

    <h3>{t('oidc.step4')}</h3>
    <fieldset className="stack" disabled={busy}><legend>{t('oidc.mode')}</legend>
      {(['local', 'hybrid', 'oidc'] as const).map(mode => <label key={mode} className="row"><input type="radio" name="oidc-mode" checked={view.mode === mode}
        onChange={() => { void update(() => api.oidcMode(mode)); }} />{t('oidc.modes.' + mode)}</label>)}
    </fieldset>
    <small>{t('oidc.modeHelp')}</small>
    {error && <p className="error" role="alert">{error}</p>}
  </section>;
}
