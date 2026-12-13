import { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { ApiError, type createApi } from '../../api.ts';

export function SecurityPage({ api, username }: { api: ReturnType<typeof createApi>; username: string }) {
  const { t } = useTranslation('auth');
  const client = useQueryClient();
  const [state, setState] = useState<'loading' | 'ready' | 'active' | 'managed' | 'failed'>('loading');
  const [action, setAction] = useState<'replace' | 'disable' | null>(null);
  const [notice, setNotice] = useState('');
  const [challenge, setChallenge] = useState<{ uri: string; expires: number } | null>(null);
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let current = true;
    void api.enrollment('status').then(result => {
      if (current) setState('active' in result && result.active ? 'active' : 'ready');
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
        if (!cancel && action) setNotice(action === 'replace' ? 'replaced' : 'disabled');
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
    {state === 'active' && !action ? <>
      {!notice && <p role="status">{t('enroll.active')}</p>}
      <div className="row wrap">
        {(['replace', 'disable'] as const).map(choice =>
          <button key={choice} type="button" className={choice === 'replace' ? 'primary' : 'danger'}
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
          <p>{t(action === 'replace' ? 'enroll.keep' : action === 'disable' ? 'enroll.warning' : 'enroll.help')}</p>
          <label className="stack">{t('password')}
            <input type="password" autoComplete="current-password" maxLength={128} required value={password} onChange={event => setPassword(event.target.value)} />
          </label>
          {action && <label className="stack">{t('enroll.current')}
            <input autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required value={code} onChange={event => setCode(event.target.value)} />
          </label>}
        </>}
        {error && <p className="error" role="alert">{t('enroll.' + error)}</p>}
        <div className="row wrap">
          <button type="submit" className={action === 'disable' ? 'danger' : 'primary'} disabled={busy}>
            {t(action === 'disable' ? 'enroll.confirmDisable' : challenge ? action === 'replace' ? 'enroll.confirmReplace' : 'enroll.confirm' : 'enroll.begin')}
          </button>
          {(challenge || action) && <button type="button" disabled={busy} onClick={() => void submit(true)}>{t('enroll.cancel')}</button>}
        </div>
      </form>}
  </section>;
}
