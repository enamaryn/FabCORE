// Envoi d'un fichier vers UNE machine (copie depuis une autre machine ou depuis la bibliothèque FabCore).
// Community n'envoie jamais vers plusieurs machines à la fois. L'envoi ne démarre rien : le lancement est une
// seconde étape facultative, confirmée, sur la machine qui vient de recevoir le fichier. Une demande au
// résultat inconnu n'est jamais renvoyée.
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { canPilot } from '../../roles.ts';
import type { createApi } from '../../api.ts';
import type { MachineData } from '../../types.ts';
import { canLaunch, fileFamily, safetySignature, type BatchPhase } from '../../file-batch.ts';
import './transfers.css';

export interface SendDialogProps {
  /** Origine affichée (machine et chemin, ou bibliothèque et nom). */
  origin: ReactNode;
  initialName: string;
  /** Machines compatibles avec le fichier (format, famille, stockage). */
  candidates: MachineData[];
  machines: MachineData[];
  role: 'admin' | 'operator' | 'observer';
  api: ReturnType<typeof createApi>;
  /** La destination peut recevoir maintenant (droits, état). */
  usable(target: MachineData): boolean;
  /** Le nom choisi convient à cette destination. */
  nameValid(name: string, target: MachineData): boolean;
  /** Une seule demande d'envoi ; renvoie le chemin réellement enregistré. */
  send(target: MachineData, name: string, signal: AbortSignal): Promise<{ path: string }>;
  /** L'origine est toujours la même (machine, connexion, fichier). */
  stillValid(): boolean;
  close(): void;
  changed(id: string): void;
}
type Result = { id: string; name: string; phase: BatchPhase; signature: string; path?: string; error?: string };
const errorCode = (error: unknown) => error && typeof error === 'object' && 'code' in error && typeof error.code === 'string' ? error.code : 'unknown';

export function SendDialog(props: SendDialogProps) {
  const { t } = useTranslation('transfers');
  const latest = useRef(props); latest.current = props;
  const dialog = useRef<HTMLDialogElement>(null), title = useId(), lock = useRef(false), mounted = useRef(true), controller = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false), [stage, setStage] = useState<'copy' | 'launch' | 'done'>('copy');
  const [target, setTarget] = useState(''), [name, setName] = useState(props.initialName), [confirmation, setConfirmation] = useState('');
  const [copy, setCopy] = useState<Result | null>(null), [launch, setLaunch] = useState<Result | null>(null), [error, setError] = useState('');
  useEffect(() => {
    mounted.current = true;
    const element = dialog.current; element?.showModal();
    return () => { mounted.current = false; controller.current?.abort(); element?.close(); };
  }, []);
  const destination = copy?.phase === 'success' ? props.machines.find(machine => machine.id === copy.id) : undefined;
  const launchable = !!destination && safetySignature(destination) === copy?.signature && canLaunch(destination, props.role) && props.candidates.some(machine => machine.id === destination.id);
  const confirmationKey = destination ? JSON.stringify([destination.id, copy?.path, safetySignature(destination)]) : '';
  const confirmed = !!confirmationKey && confirmation === confirmationKey;
  const finish = (abort: AbortController) => {
    lock.current = false;
    if (!mounted.current) return;
    setBusy(false);
    if (abort.signal.aborted) {
      const cancelled = (row: Result | null) => row && row.phase === 'running' ? { ...row, phase: 'error' as const, error: 'unknown' } : row;
      setCopy(cancelled); setLaunch(cancelled); setStage('done');
    }
  };
  const submit = async () => {
    if (lock.current || stage !== 'copy') return;
    const live = latest.current;
    const machine = live.candidates.find(item => item.id === target);
    if (!canPilot(live.role, 'files') || !live.stillValid()) return;
    if (!machine || !live.usable(machine)) { setError('select'); return; }
    if (!live.nameValid(name, machine)) { setError('invalidName'); return; }
    const signature = safetySignature(machine);
    lock.current = true; setBusy(true); setError('');
    const abort = new AbortController(); controller.current = abort;
    setCopy({ id: machine.id, name: machine.name, phase: 'running', signature });
    try {
      const current = latest.current, fresh = current.candidates.find(item => item.id === machine.id);
      if (!current.stillValid() || !fresh || safetySignature(fresh) !== signature || !current.usable(fresh)) throw { code: 'unavailable' };
      const stored = await current.send(fresh, name, abort.signal);
      if (abort.signal.aborted) return;
      setCopy(row => row && { ...row, phase: 'success', path: stored.path });
      latest.current.changed(machine.id);
      setStage('launch');
    } catch (failure) {
      if (!abort.signal.aborted) { setCopy(row => row && { ...row, phase: 'error', error: errorCode(failure) }); setStage('done'); }
    } finally { finish(abort); }
  };
  const start = async () => {
    if (lock.current || stage !== 'launch' || !confirmed || !copy?.path) return;
    const live = latest.current, machine = live.machines.find(item => item.id === copy.id);
    if (!machine || !canLaunch(machine, live.role) || safetySignature(machine) !== copy.signature) { setError('select'); return; }
    lock.current = true; setBusy(true); setError('');
    const abort = new AbortController(); controller.current = abort;
    setLaunch({ ...copy, phase: 'running' });
    try {
      await live.api.print(machine.id, copy.path, { ...(fileFamily(machine) === 'laser' ? { operatorPresent: true } : {}), ...(machine.capabilities?.externalFilament ? { filamentMode: 'external' as const } : {}) }, abort.signal);
      if (!abort.signal.aborted) setLaunch(row => row && { ...row, phase: 'success' });
    } catch (failure) {
      if (!abort.signal.aborted) setLaunch(row => row && { ...row, phase: 'error', error: errorCode(failure) });
    } finally {
      latest.current.changed(machine.id);
      if (!abort.signal.aborted) setStage('done');
      finish(abort);
    }
  };
  const close = () => { if (!lock.current) latest.current.close(); };
  const line = (row: Result, printing: boolean) => <ul className="transfer-list" aria-live="polite"><li className="transfer-line" data-phase={row.phase}><span>{row.name}{row.path && <small>{row.path}</small>}</span><span>{['success', 'error'].includes(row.phase) && <span aria-hidden="true">{row.phase === 'success' ? '✓' : '✕'} </span>}{row.phase === 'running' && <span className="transfer-spinner" aria-hidden="true" />}{row.phase === 'error' ? t(`errors.${row.error}`, { defaultValue: t('errors.unknown') }) : t(printing ? `launchStatus.${row.phase}` : `copyStatus.${row.phase}`)}</span></li></ul>;
  const laser = destination ? fileFamily(destination) === 'laser' : false, external = !!destination?.capabilities?.externalFilament;
  return <dialog ref={dialog} className="transfer-dialog" aria-labelledby={title} onCancel={event => { event.preventDefault(); close(); }} onClose={() => { if (lock.current) dialog.current?.showModal(); else latest.current.close(); }}><form className="stack" onSubmit={event => { event.preventDefault(); if (stage === 'copy') void submit(); }}>
    <h2 id={title}>{t(stage === 'copy' ? 'title' : 'finished')}</h2><p>{props.origin}</p>
    {stage === 'copy' && <>{props.candidates.length ? <>
      <label className="stack">{t('destination')}<select value={target} required disabled={busy || !canPilot(props.role, 'files')} onChange={event => setTarget(event.target.value)}>
        <option value="">{t('chooseDestination')}</option>
        {props.candidates.map(machine => <option key={machine.id} value={machine.id} disabled={!props.usable(machine)}>{machine.name}</option>)}
      </select></label>
      <label className="stack">{t('name')}<input value={name} maxLength={200} required disabled={busy || !canPilot(props.role)} onChange={event => setName(event.target.value)} /></label>
      <p className="notice">{t('compatibility')}</p>
    </> : <p>{t('noDestinations')}</p>}</>}
    {copy && line(copy, false)}
    {stage === 'launch' && <>{launchable ? <label className="check"><input type="checkbox" checked={confirmed} disabled={busy || !canPilot(props.role, 'start')} onChange={event => setConfirmation(event.target.checked ? confirmationKey : '')} />{t('confirm')}{laser && <> {t('laserConfirm')}</>}{external && <> {t('externalConfirm')}</>}</label> : <p>{t('noLaunch')}</p>}<small>{t('availability')}</small></>}
    {launch && line(launch, true)}
    {error && <p role="alert">{t(error)}</p>}{busy && <p role="status">{t('busy')}</p>}{stage === 'done' && <p role="status">{t('noRetry')}</p>}
    <div className="row wrap"><button type="button" disabled={busy} onClick={close}>{t(stage === 'launch' ? 'noStart' : stage === 'done' ? 'close' : 'cancel')}</button>{stage === 'copy' && props.candidates.length > 0 && <button type="submit" className="primary" disabled={busy || !canPilot(props.role, 'files')}>{t('copy')}</button>}{stage === 'launch' && launchable && <button type="button" className="primary" disabled={busy || !confirmed || !canPilot(props.role, 'start')} onClick={() => { void start(); }}>{t('start')}</button>}</div>
  </form></dialog>;
}
