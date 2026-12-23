// Préparer un modèle de la bibliothèque pour une machine (MVP-13b.4) : imprimante et buse, réglage d'impression,
// matière, supports et résistance, placement facultatif sur la vue 3D du plateau (MVP-13b.7), puis tranchage local. Le fichier produit est rangé dans la bibliothèque ; l'envoi
// vers une machine et le lancement restent des étapes séparées et confirmées.
import { lazy, Suspense, useCallback, useEffect, useId, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ApiError, type createApi, type LibraryFile, type PlacedPiece, type SliceJob, type SliceSettings, type SlicerStatus, type SupportMode } from '../../api.ts';
import { estimatedDuration, infillPatterns, initialSettings, lastPrinter, optionalInteger, printerGroups, remember, supportModes } from '../../slicer.ts';
import { newPiece } from '../../placement.ts';
import './transfers.css';

// three.js n'est chargé qu'à l'ouverture du placement à la main.
const PlacementEditor = lazy(() => import('./PlacementEditor.tsx'));

type Props = {
  api: ReturnType<typeof createApi>;
  /** Modèle à trancher ; `null` pour suivre le travail déjà en cours. */
  file: LibraryFile | null;
  /** Modèles tranchables de la bibliothèque, pour ajouter d'autres pièces au plateau. */
  models: LibraryFile[];
  status: SlicerStatus;
  username: string;
  admin: boolean;
  close(): void;
  /** Un fichier a été ajouté à la bibliothèque. */
  changed(): void;
};
const storage = () => { try { return window.localStorage; } catch { return null; } };
const codeOf = (error: unknown) => error instanceof ApiError ? error.code : 'unknown';

export function SliceDialog({ api, file, models, status, username, admin, close, changed }: Props) {
  const { t, i18n } = useTranslation('library');
  const locale = i18n.resolvedLanguage ?? i18n.language;
  const dialog = useRef<HTMLDialogElement>(null), title = useId();
  const [query, setQuery] = useState(''), [printer, setPrinter] = useState(() => lastPrinter(storage(), status.printers));
  const [settings, setSettings] = useState<SliceSettings | null>(null);
  const [numbers, setNumbers] = useState({ infill: '', walls: '', topLayers: '', bottomLayers: '' });
  const [jobId, setJobId] = useState<string | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  // Placement : automatique (pièce centrée) ou à la main sur la vue 3D ; les pièces restent si l'imprimante change.
  const [manual, setManual] = useState(false), [pieces, setPieces] = useState<PlacedPiece[]>([]), [placeOk, setPlaceOk] = useState(false);
  const placeReady = useCallback((ok: boolean) => setPlaceOk(ok), []);
  useEffect(() => { const element = dialog.current; element?.showModal(); return () => element?.close(); }, []);

  const options = useQuery({ queryKey: ['slicer-options', printer], enabled: !!printer, staleTime: 60_000, queryFn: ({ signal }) => api.slicerOptions(printer, signal) });
  useEffect(() => {
    if (!options.data) return;
    const initial = initialSettings(storage(), options.data);
    setSettings(initial);
    setNumbers({ infill: initial.infill?.toString() ?? '', walls: initial.walls?.toString() ?? '', topLayers: initial.topLayers?.toString() ?? '', bottomLayers: initial.bottomLayers?.toString() ?? '' });
  }, [options.data]);
  // Suivi du travail : relu toutes les 1,5 s tant qu'il tourne. Fermer la fenêtre ne l'arrête pas.
  const job = useQuery({ queryKey: ['slicer-job'], queryFn: ({ signal }) => api.slicerJob(signal), refetchInterval: query => query.state.data?.state === 'running' ? 1500 : false });
  const current: SliceJob | null = job.data && (file === null || job.data.id === jobId) ? job.data : null;
  const running = current?.state === 'running';
  const [, tick] = useState(0);
  useEffect(() => { if (!running) return; const timer = setInterval(() => tick(value => value + 1), 1000); return () => clearInterval(timer); }, [running]);
  const reported = useRef<string | null>(null);
  useEffect(() => { if (current?.state === 'done' && reported.current !== current.id) { reported.current = current.id; changed(); } }, [current, changed]);
  const othersRunning = file !== null && !current && job.data?.state === 'running';

  const bounds = { infill: [0, 100], walls: [1, 20], topLayers: [0, 50], bottomLayers: [0, 50] } as const;
  const parsed = Object.fromEntries(Object.entries(numbers).map(([key, text]) => [key, optionalInteger(text, bounds[key as keyof typeof bounds][0], bounds[key as keyof typeof bounds][1])])) as Record<keyof typeof bounds, number | undefined | null>;
  const bed = options.data?.bed ?? null;
  // Matière des supports (MVP-13b.8) : ignorée si les supports sont désactivés ou si c'est la matière de la pièce.
  const supportMaterial = settings?.supportFilament && settings.supports !== 'off' && settings.supportFilament !== settings.filament ? settings.supportFilament : undefined;
  const placing = manual && !!bed && file !== null;
  const valid = !!settings?.process && !!settings.filament && Object.values(parsed).every(value => value !== null) && (!placing || (placeOk && pieces.length > 0));
  async function start() {
    if (!file || !settings || !valid || busy) return;
    const chosen: SliceSettings = { printer: settings.printer, process: settings.process, filament: settings.filament };
    for (const key of Object.keys(bounds) as (keyof typeof bounds)[]) { const value = parsed[key]; if (typeof value === 'number') chosen[key] = value; }
    if (settings.supports && settings.supports !== 'profile') chosen.supports = settings.supports;
    if (settings.infillPattern) chosen.infillPattern = settings.infillPattern;
    if (supportMaterial) { chosen.supportFilament = supportMaterial; if (settings.supportFilamentScope === 'interface') chosen.supportFilamentScope = 'interface'; }
    setBusy(true); setError('');
    try {
      const started = await api.slicerStart(file.id, chosen, placing ? pieces : undefined);
      remember(storage(), chosen);
      setJobId(started.id);
      await job.refetch();
    } catch (failure) { setError(codeOf(failure)); } finally { setBusy(false); }
  }
  async function cancel() {
    setBusy(true);
    try { await api.slicerCancel(); await job.refetch(); } catch (failure) { setError(codeOf(failure)); } finally { setBusy(false); }
  }
  const duration = estimatedDuration(current?.result?.seconds ?? null);
  const elapsed = current ? Math.max(0, Math.round((Date.now() - Date.parse(current.startedAt)) / 1000)) : 0;
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  const canCancel = running && (admin || current?.startedBy === username);
  const editing = file !== null && !current;
  const set = (patch: Partial<SliceSettings>) => setSettings(value => value ? { ...value, ...patch } : value);

  return <dialog ref={dialog} className="transfer-dialog slice-dialog" aria-labelledby={title} onCancel={event => { event.preventDefault(); close(); }} onClose={close}>
    <form className="stack" onSubmit={event => { event.preventDefault(); void start(); }}>
      <h2 id={title}>{t('slice.title')}</h2>
      <p>{t('slice.source')} <strong>{file?.name ?? current?.source.name ?? job.data?.source.name ?? ''}</strong></p>
      {editing && <>
        {othersRunning && <p className="notice" role="status">{t('slice.busy', { name: job.data?.source.name, user: job.data?.startedBy })}</p>}
        <label className="stack">{t('slice.search')}<input type="search" value={query} onChange={event => setQuery(event.target.value)} /></label>
        <label className="stack">{t('slice.printer')}<select value={printer} required onChange={event => { setPrinter(event.target.value); setSettings(null); }}>
          <option value="">{t('slice.choose')}</option>
          {printerGroups(status.printers, query, locale).map(([vendor, printers]) => <optgroup key={vendor} label={vendor}>{printers.map(item => <option key={item.name} value={item.name}>{item.model} · {t('slice.nozzle', { size: item.nozzle })}</option>)}</optgroup>)}
        </select></label>
        {printer && !settings && <p role={options.isError ? 'alert' : 'status'} className={options.isError ? 'error' : ''}>{t(options.isError ? 'slice.optionsUnavailable' : 'loading')}</p>}
        {settings && options.data && <>
          <label className="stack">{t('slice.process')}<select value={settings.process} required onChange={event => set({ process: event.target.value })}>
            {options.data.processes.map(item => <option key={item.name} value={item.name}>{item.name}</option>)}
          </select></label>
          <label className="stack">{t('slice.filament')}<select value={settings.filament} required onChange={event => set({ filament: event.target.value })}>
            {options.data.filaments.map(item => <option key={item.name} value={item.name}>{item.name} ({item.type})</option>)}
          </select></label>
          <label className="stack">{t('slice.supports')}<select value={settings.supports ?? 'profile'} onChange={event => set({ supports: event.target.value as SupportMode })}>
            {supportModes.map(mode => <option key={mode} value={mode}>{t('slice.supportModes.' + mode)}</option>)}
          </select></label>
          {settings.supports !== 'off' && <fieldset className="stack"><legend>{t('slice.supportMaterial.title')}</legend>
            <label className="stack">{t('slice.supportMaterial.filament')}<select value={supportMaterial ?? ''} onChange={event => { const value = event.target.value; setSettings(current => { if (!current) return current; const { supportFilament: _old, supportFilamentScope: _scope, ...rest } = current; return value ? { ...rest, supportFilament: value, ...(current.supportFilamentScope ? { supportFilamentScope: current.supportFilamentScope } : {}) } : rest; }); }}>
              <option value="">{t('slice.supportMaterial.same')}</option>
              {options.data.filaments.filter(item => item.name !== settings.filament).map(item => <option key={item.name} value={item.name}>{item.name} ({item.type})</option>)}
            </select></label>
            {supportMaterial && <>
              <label className="row"><input type="radio" name="support-scope" checked={settings.supportFilamentScope !== 'interface'} onChange={() => set({ supportFilamentScope: 'all' })} />{t('slice.supportMaterial.all')}</label>
              <label className="row"><input type="radio" name="support-scope" checked={settings.supportFilamentScope === 'interface'} onChange={() => set({ supportFilamentScope: 'interface' })} />{t('slice.supportMaterial.interface')}</label>
              <p className="notice">{t('slice.supportMaterial.notice')}</p>
            </>}
          </fieldset>}
          <fieldset className="stack slice-strength"><legend>{t('slice.strength')}</legend>
            <small>{t('slice.strengthHelp')}</small>
            <div className="row wrap">
              {(Object.keys(bounds) as (keyof typeof bounds)[]).map(key => <label key={key} className="stack">{t('slice.fields.' + key)}
                <input type="number" inputMode="numeric" min={bounds[key][0]} max={bounds[key][1]} step={1} value={numbers[key]} placeholder={t('slice.profileValue')} aria-invalid={parsed[key] === null}
                  onChange={event => setNumbers(value => ({ ...value, [key]: event.target.value }))} /></label>)}
              <label className="stack">{t('slice.fields.infillPattern')}<select value={settings.infillPattern ?? ''} onChange={event => { const pattern = event.target.value; setSettings(value => { if (!value) return value; const { infillPattern: _old, ...rest } = value; return pattern ? { ...rest, infillPattern: pattern } : rest; }); }}>
                <option value="">{t('slice.profileValue')}</option>
                {infillPatterns.map(pattern => <option key={pattern} value={pattern}>{t('slice.patterns.' + pattern)}</option>)}
              </select></label>
            </div>
          </fieldset>
          <fieldset className="stack"><legend>{t('slice.place.mode')}</legend>
            <label className="row"><input type="radio" name="placement" checked={!placing} onChange={() => setManual(false)} />{t('slice.place.auto')}</label>
            <label className="row"><input type="radio" name="placement" checked={placing} disabled={!bed} onChange={() => { setManual(true); if (file && bed && pieces.length === 0) setPieces([newPiece(file.id, bed)]); }} />{t('slice.place.manual')}</label>
            {!bed && <small>{t('slice.place.noBed')}</small>}
          </fieldset>
          {placing && bed && <Suspense fallback={<p role="status">{t('loading')}</p>}>
            <PlacementEditor bed={bed} models={models.some(entry => entry.id === file.id) ? models : [file, ...models]} pieces={pieces} change={setPieces} ready={placeReady} />
          </Suspense>}
        </>}
      </>}
      {current && <div className="stack" aria-live="polite">
        {running && <p role="status"><span className="transfer-spinner" aria-hidden="true" />{t('slice.running', { minutes: Math.floor(elapsed / 60), seconds: String(elapsed % 60).padStart(2, '0') })}</p>}
        {current.state === 'done' && current.result && <>
          <p role="status" className="notice">{t('slice.done', { name: current.result.name })}</p>
          <ul className="slice-estimates">
            <li>{t('slice.estimates.duration')} : <strong>{duration ? t('slice.duration', duration) : t('slice.unknown')}</strong></li>
            <li>{t('slice.estimates.material')} : <strong>{current.result.grams === null ? t('slice.unknown') : t('slice.grams', { value: number.format(current.result.grams) })}</strong></li>
            <li>{t('slice.estimates.layers')} : <strong>{current.result.layers ?? t('slice.unknown')}</strong></li>
            {current.result.changes !== undefined && <li>{t('slice.estimates.changes')} : <strong>{current.result.changes}</strong></li>}
          </ul>
          <small>{t('slice.next')}</small>
        </>}
        {current.state === 'failed' && <p role="alert" className="error">{t('slice.errors.' + (current.error ?? 'slicer-failed'), { defaultValue: t('slice.errors.slicer-failed') })}</p>}
        {current.state === 'cancelled' && <p role="status">{t('slice.cancelled')}</p>}
      </div>}
      {error && <p role="alert" className="error">{t('slice.errors.' + error, { defaultValue: t('errors.' + error, { defaultValue: t('slice.errors.slicer-failed') }) })}</p>}
      <div className="row wrap">
        <button type="button" disabled={busy && !running} onClick={close}>{t(running ? 'slice.hide' : 'slice.close')}</button>
        {canCancel && <button type="button" disabled={busy} onClick={() => { void cancel(); }}>{t('slice.cancel')}</button>}
        {current?.state === 'done' && current.result && !/\.3mf$/i.test(current.result.name) && <a className="button ghost" href={'#library/' + current.result.file + '/view'} onClick={close}>{t('view')}</a>}
        {editing && <button type="submit" className="primary" disabled={!valid || busy || othersRunning}>{t('slice.start')}</button>}
        {file && current && !running && <button type="button" className="ghost" onClick={() => { setJobId(null); setError(''); }}>{t('slice.again')}</button>}
      </div>
    </form>
  </dialog>;
}
