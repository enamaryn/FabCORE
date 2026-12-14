// MVP-04.4 · page publique d'un lien d'invitation (#invite=…) ou de réinitialisation (#reset=…) : l'invité choisit
// son mot de passe, puis se connecte normalement. Le jeton est retiré de l'adresse dès sa lecture.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError, type createApi } from '../api.ts';

export function InvitePage({ api, token, done }: { api: ReturnType<typeof createApi>; token: string; done(): void }) {
  const { t } = useTranslation('auth');
  const [ticket, setTicket] = useState<{ username: string; kind: 'invite' | 'reset' } | null>(null), [failure, setFailure] = useState('');
  const [password, setPassword] = useState(''), [confirm, setConfirm] = useState(''), [busy, setBusy] = useState(false), [accepted, setAccepted] = useState(false);
  const message = (error: unknown) => {
    const code = error instanceof ApiError ? error.code : 'network';
    return t(['expired', 'credentials', 'rate', 'observer-duplicate'].includes(code) ? 'invite.error.' + code : 'invite.error.network');
  };
  useEffect(() => {
    history.replaceState(null, '', location.pathname);
    api.checkInvitation(token).then(setTicket, error => setFailure(message(error)));
    // Lecture unique au montage : le jeton ne change pas.
  }, []);
  async function submit() {
    if (busy) return;
    if (password.length < 12) { setFailure(t('invite.error.credentials')); return; }
    if (password !== confirm) { setFailure(t('invite.mismatch')); return; }
    setBusy(true); setFailure('');
    try { await api.acceptInvitation(token, password); setAccepted(true); } catch (error) { setFailure(message(error)); } finally { setBusy(false); setPassword(''); setConfirm(''); }
  }
  if (accepted) return <section className="panel stack"><h1 tabIndex={-1}>{t('invite.doneTitle')}</h1><p role="status">{t('invite.done')}</p>
    <button type="button" className="primary" onClick={done}>{t('invite.signIn')}</button></section>;
  return <form className="panel stack" onSubmit={event => { event.preventDefault(); void submit(); }}>
    <h1 tabIndex={-1}>{t(ticket?.kind === 'reset' ? 'invite.resetTitle' : 'invite.title')}</h1>
    {ticket && <p>{t('invite.account', { username: ticket.username })}</p>}
    {ticket && <>
      <label className="stack">{t('invite.password')}<input type="password" value={password} minLength={12} maxLength={128} autoComplete="new-password" required onChange={event => setPassword(event.target.value)} /></label>
      <small>{t('invite.passwordHelp')}</small>
      <label className="stack">{t('invite.confirm')}<input type="password" value={confirm} maxLength={128} autoComplete="new-password" required onChange={event => setConfirm(event.target.value)} /></label>
      <button type="submit" className="primary" disabled={busy}>{t('invite.submit')}</button>
    </>}
    {!ticket && !failure && <p role="status">{t('invite.checking')}</p>}
    {failure && <p className="error" role="alert">{failure}</p>}
    {!ticket && failure && <button type="button" onClick={done}>{t('invite.signIn')}</button>}
  </form>;
}
