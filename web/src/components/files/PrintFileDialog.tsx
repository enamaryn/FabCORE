import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { MachineData } from '../../types.ts';
import type { AmsPlan, CanvasPlan, createApi } from '../../api.ts';
import { canLaunch, connectionSignature, safetySignature } from '../../file-batch.ts';
import { fileError } from '../../files.ts';
export function PrintFileDialog({ machine, path, role, stale, api, close, changed }: { machine: MachineData; path: string; role: 'admin' | 'operator' | 'observer'; stale: boolean; api: ReturnType<typeof createApi>; close(): void; changed(): void }) {
  const { t } = useTranslation('files'); const dialog = useRef<HTMLDialogElement>(null), title = useId();
  const [confirmation, setConfirmation] = useState(''), [busy, setBusy] = useState(false), [done, setDone] = useState(false), [error, setError] = useState('');
  const canvas = machine.kind === 'elegoo';
  const supportsAms = machine.kind === 'bambu' && /\.3mf$/i.test(path);
  const [mapped, setMapped] = useState(false), [plan, setPlan] = useState<AmsPlan | CanvasPlan | null>(null);
  const [slots, setSlots] = useState<number[]>([]), [loading, setLoading] = useState(false);
  const ready = !mapped || (!!plan && slots.length === plan.filaments.length && slots.every(slot => slot >= 0) && new Set(slots).size === slots.length);
  const current = useRef({ machine, role, stale }); current.current = { machine, role, stale };
  const lock = useRef(false), pending = useRef(false), alive = useRef(true), controller = useRef(new AbortController());
  const origin = useRef(connectionSignature(machine));
  const signature = safetySignature(machine), confirmed = confirmation === signature;
  const allowed = !stale && connectionSignature(machine) === origin.current && canLaunch(machine, role);
  useEffect(() => { const element = dialog.current; element?.showModal(); return () => { alive.current = false; controller.current.abort(); element?.close(); }; }, []);
  useEffect(() => {
    if (!mapped) return;
    const abort = new AbortController();
    setLoading(true);
    const load = canvas ? api.canvasPlan : api.amsPlan;
    load(machine.id, path, abort.signal).then(result => {
      if (abort.signal.aborted) return;
      setPlan(result);
      setSlots(result.filaments.map(() => -1));
    }).catch(() => { if (!abort.signal.aborted) setError(canvas ? 'canvas-invalid' : 'ams-invalid'); })
      .finally(() => { if (!abort.signal.aborted) setLoading(false); });
    return () => abort.abort();
  }, [mapped, canvas, api, machine.id, path]);
  const submit = async () => {
    const latest = current.current;
    if (!ready || lock.current || done || confirmation !== safetySignature(latest.machine) || connectionSignature(latest.machine) !== origin.current || latest.stale || !canLaunch(latest.machine, latest.role)) return;
    lock.current = true; pending.current = true; setBusy(true); setError('');
    try {
      await api.print(latest.machine.id, path, mapped && plan ? { filamentMode: canvas ? 'canvas' : 'ams', revision: plan.revision, slots } : { ...(latest.machine.kind === 'longer-ray5' ? { operatorPresent: true } : {}), ...(latest.machine.capabilities?.externalFilament ? { filamentMode: 'external' as const } : {}) }, controller.current.signal);
      if (alive.current) setDone(true);
    } catch (failure) { if (alive.current) { setError(fileError(failure)); setDone(true); } }
    finally { pending.current = false; if (alive.current) { setBusy(false); changed(); } }
  };
  return <dialog ref={dialog} aria-labelledby={title} onCancel={event => { if (pending.current) event.preventDefault(); }} onClose={() => { if (!alive.current) return; if (pending.current) dialog.current?.showModal(); else close(); }}><form className="stack" onSubmit={event => { event.preventDefault(); void submit(); }}>
    <h2 id={title}>{t('printTitle')}</h2><p>{machine.name} · <strong>{path}</strong></p>
    {(supportsAms || canvas) && !done && <label className="check"><input type="checkbox" checked={mapped} disabled={busy} onChange={event => {
      setConfirmation(''); setError(''); setPlan(null); setSlots([]); setLoading(false); setMapped(event.target.checked);
    }} />{t(canvas ? 'canvasMode' : 'amsMode')}</label>}
    {mapped && !done && <fieldset className="stack" disabled={busy}>
      <legend>{t('amsTitle')}</legend>
      <p className="notice">{t(canvas ? 'canvasWarning' : 'amsWarning')}</p>
      {loading && <p role="status">{t(canvas ? 'canvasLoading' : 'amsLoading')}</p>}
      {plan?.filaments.map((filament, i) => <label key={filament.id}>
        {t(canvas ? 'canvasTool' : 'amsMaterial', { id: filament.id })} · {filament.material} · {filament.color}
        <select required value={slots[i]} onChange={event => {
          const slot = Number(event.target.value);
          setConfirmation(''); setSlots(before => before.map((value, index) => index === i ? slot : value));
        }}>
          <option value={-1}>{t('amsChoose')}</option>
          {filament.choices.map(choice => <option key={choice.slot} value={choice.slot} disabled={slots.includes(choice.slot) && slots[i] !== choice.slot}>
            {canvas ? 'CANVAS' : 'AMS'} {Math.floor(choice.slot / 4) + 1} · {choice.slot % 4 + 1} · {choice.material} {choice.color}
          </option>)}
        </select>
      </label>)}
    </fieldset>}
    {!mapped && machine.capabilities?.externalFilament && <p className="notice">{t(canvas ? 'canvasDefault' : 'external')}</p>}
    {!done && <label className="check"><input type="checkbox" required checked={confirmed} disabled={busy || !ready} onChange={event => setConfirmation(event.target.checked ? signature : '')} />{t(machine.kind === 'longer-ray5' ? 'confirmLaser' : 'confirmPrint')}</label>}
    {!allowed && !done && <p className="notice">{t('notReady')}</p>}{busy && <p role="status">{t('starting')}</p>}{error && <p className="error" role="alert">{t('errors.' + error)}</p>}{done && machine.status === 'error' && machine.nativeMessage && <p className="error">{t('machineMessage')} <code>{machine.nativeMessage}</code></p>}{done && !error && <p className="notice" role="status">{t('started')}</p>}
    <div className="row wrap"><button type="button" autoFocus disabled={busy} onClick={() => { if (!pending.current) close(); }}>{t(done ? 'close' : 'cancel')}</button>{!done && <button type="submit" className="primary" disabled={!allowed || !ready || !confirmed || busy}>{t('start')}</button>}</div>
  </form></dialog>;
}
