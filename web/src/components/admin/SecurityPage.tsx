import { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { ApiError, type createApi } from '../../api.ts';

export function SecurityPage({ api, username }: { api: ReturnType<typeof createApi>; username: string }) {
  const { t } = useTranslation('auth');
  const client = useQueryClient();
  const [state, setState] = useState<'loading' | 'ready' | 'active' | 'managed' | 'failed'>('loading');
  const [action, setAction] = useState<'replace' | 'disable' | 'codes' | null>(null);
  const [remaining, setRemaining] = useState<number | undefined>();
  // Compte lié à Pocket ID : sans 2FA, le serveur refuse le mot de passe seul.
  const [linked, setLinked] = useState(false);
  // Codes de récupération affichés une seule fois, jusqu'à ce que l'utilisateur confirme les avoir notés.
  const [codes, setCodes] = useState<string[] | null>(null);
  const [copied, setCopied] = useState(false);
  const [notice, setNotice] = useState('');
  const [challenge, setChallenge] = useState<{ uri: string; expires: number } | null>(null);
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let current = true;
    void api.enrollment('status').then(result => {
      if (!current) return;
      setState('active' in result && result.active ? 'active' : 'ready');
      if ('active' in result) { setRemaining(result.remaining); setLinked(Boolean(result.oidc)); }
    }).catch(failure => {
      if (current) setState(failure instanceof ApiError && failure.status === 403 ? 'managed' : 'failed');
    });
    return () => { current = false; };
  }, [api]);
  useEffect(() => {
    if (!challenge) return;
    const timer = setTimeout(() => {
      setChallenge(null); setCode(''); setError('expired');
    }, Math.max(0, challenge.expires - Date.now()));
    return () => clearTimeout(timer);
  }, [challenge]);

  async function submit(cancel = false) {
    if (busy) return;
    setBusy(true); setError('');
    setNotice('');
    if (cancel) {
      setAction(null); setCode(''); setPassword('');
      if (!challenge) { setBusy(false); return; }
      setChallenge(null);
    }
    try {
      const result = await (cancel ? api.enrollment('cancel') : challenge
        ? api.enrollment('confirm', { code }) : api.enrollment(action ?? 'begin', { password, code }));
      if (result.uri !== undefined) setChallenge(result);
      else {
        setChallenge(null); setState(result.active ? 'active' : 'ready');
        setRemaining(result.remaining); setLinked(Boolean(result.oidc));
        if (result.recoveryCodes) { setCodes(result.recoveryCodes); setCopied(false); }
        if (!cancel && action) setNotice(action === 'replace' ? 'replaced' : action === 'codes' ? 'regenerated' : 'disabled');
        setAction(null);
        await client.invalidateQueries({ queryKey: ['session'] });
      }
    } catch (failure) {
      const key = failure instanceof ApiError ? failure.code : 'failed';
      if (key !== 'totp-code') setChallenge(null);
      if (key === 'totp-active') { setState('active'); setAction(null); }
      else if (key === 'totp-changed') { setState('failed'); setAction(null); }
      else setError(['credentials', 'expired', 'rate', 'totp-code'].includes(key) ? key : 'failed');
    } finally { setPassword(''); setCode(''); setBusy(false); }
  }
  return <section className="panel stack">
    <h1 tabIndex={-1}>{t('twoFactor')}</h1>
    <p>{username}</p>
    {notice && <p role="status">{t('enroll.' + notice)}</p>}
    {linked && !codes && <p>{t(state === 'active' ? 'enroll.linkedActive' : 'enroll.linked')}</p>}
    {codes ? <div className="stack">
      <h2>{t('enroll.codesTitle')}</h2>
      <p className="error" role="alert">{t('enroll.codesOnce')}</p>
      <ol className="recovery-codes" aria-label={t('enroll.codesTitle')}>
        {codes.map(code => <li key={code}><code>{code}</code></li>)}
      </ol>
      <div className="row wrap">
        <button type="button" onClick={() => {
          void navigator.clipboard?.writeText(codes.join('\n')).then(() => setCopied(true), () => setCopied(false));
        }}>{t(copied ? 'enroll.copied' : 'enroll.copy')}</button>
        <button type="button" className="primary" onClick={() => { setCodes(null); setCopied(false); }}>{t('enroll.codesSaved')}</button>
      </div>
    </div> : state === 'active' && !action ? <>
      {!notice && <p role="status">{t('enroll.active')}</p>}
      {remaining !== undefined && <p className={remaining <= 2 ? 'error' : undefined}>
        {t(remaining <= 2 ? 'enroll.remainingLow' : 'enroll.remaining', { count: remaining })}
      </p>}
      <div className="row wrap">
        {(['replace', 'codes', 'disable'] as const).map(choice =>
          <button key={choice} type="button" className={choice === 'replace' ? 'primary' : choice === 'disable' ? 'danger' : undefined}
            disabled={busy} onClick={() => { setNotice(''); setError(''); setAction(choice); }}>{t('enroll.' + choice)}</button>)}
      </div>
    </> : state !== 'ready' && !action ? <p role="status">{t('enroll.' + state)}</p> :
      <form className="stack" onSubmit={event => { event.preventDefault(); void submit(); }}>
        {challenge ? <>
          {action === 'replace' && <p>{t('enroll.newPhone')}</p>}
          <p>{t('enroll.scan')}</p>
          <QRCodeSVG value={challenge.uri} level="M" marginSize={4} size={232} title={t('enroll.qr')} />
          <label className="stack">{t('totp')}
            <input autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required value={code} onChange={event => setCode(event.target.value)} />
          </label>
        </> : <>
          <p>{t(action === 'replace' ? 'enroll.keep' : action === 'disable' ? linked ? 'enroll.warningLinked' : 'enroll.warning' : action === 'codes' ? 'enroll.regenerate' : 'enroll.help')}</p>
          <label className="stack">{t('password')}
            <input type="password" autoComplete="current-password" maxLength={128} required value={password} onChange={event => setPassword(event.target.value)} />
          </label>
          {action && <label className="stack">{t('enroll.current')}
            <input autoComplete="one-time-code" autoCapitalize="none" spellCheck={false} maxLength={20} required value={code} onChange={event => setCode(event.target.value)} />
          </label>}
        </>}
        {error && <p className="error" role="alert">{t('enroll.' + error)}</p>}
        <div className="row wrap">
          <button type="submit" className={action === 'disable' ? 'danger' : 'primary'} disabled={busy}>
            {t(action === 'disable' ? 'enroll.confirmDisable' : action === 'codes' ? 'enroll.confirmCodes' : challenge ? action === 'replace' ? 'enroll.confirmReplace' : 'enroll.confirm' : 'enroll.begin')}
          </button>
          {(challenge || action) && <button type="button" disabled={busy} onClick={() => void submit(true)}>{t('enroll.cancel')}</button>}
        </div>
      </form>}
  </section>;
}
