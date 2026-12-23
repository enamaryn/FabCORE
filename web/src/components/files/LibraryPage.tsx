// Bibliothèque de fichiers FabCore (MVP-09.2) : fichiers déposés dans FabCore, téléchargés ou envoyés vers UNE
// machine à la fois. L'envoi ne lance rien ; le lancement reste une étape séparée et confirmée.
import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ApiError, type createApi, type LibraryFamily, type LibraryFile } from '../../api.ts';
import type { MachineData } from '../../types.ts';
import { canReceive, guessFamily, libraryCandidates, libraryExtension, modelFile, modelState, sendName } from '../../library.ts';
import { SendDialog } from './SendDialog.tsx';
import { SliceDialog } from './SliceDialog.tsx';
import { estimatedDuration } from '../../slicer.ts';

type Props = { api: ReturnType<typeof createApi>; machines: MachineData[]; role: 'admin' | 'operator' | 'observer'; username: string };

export function LibraryPage({ api, machines, role, username }: Props) {
  const { t, i18n } = useTranslation('library');
  const client = useQueryClient();
  const library = useQuery({ queryKey: ['library', username, role], queryFn: ({ signal }) => api.library(signal), staleTime: 5000 });
  const [file, setFile] = useState<File | null>(null), [family, setFamily] = useState<LibraryFamily>('fdm'), [progress, setProgress] = useState<number | null>(null);
  const [message, setMessage] = useState<{ kind: 'error' | 'status'; text: string } | null>(null), [sending, setSending] = useState<LibraryFile | null>(null);
  const input = useRef<HTMLInputElement>(null);
  // Slicer local facultatif (MVP-13b.4) : préparer un modèle pour une machine.
  const slicer = useQuery({ queryKey: ['slicer', username, role], queryFn: ({ signal }) => api.slicer(signal), staleTime: 60_000 });
  const sliceJob = useQuery({ queryKey: ['slicer-job'], enabled: slicer.data?.installed === true, queryFn: ({ signal }) => api.slicerJob(signal), refetchInterval: query => query.state.data?.state === 'running' ? 3000 : false });
  const [slicing, setSlicing] = useState<{ file: LibraryFile | null } | null>(null);
  const refresh = () => client.invalidateQueries({ queryKey: ['library', username, role] });
  const fail = (error: unknown) => setMessage({ kind: 'error', text: t('errors.' + (error instanceof ApiError ? error.code : 'upload-unknown'), { defaultValue: t('errors.upload-unknown') }) });
  const upload = useMutation({
    mutationFn: (selected: File) => api.libraryUpload(selected, family, setProgress),
    onSuccess: added => { setMessage({ kind: 'status', text: t('added', { name: added.name }) }); setFile(null); if (input.current) input.current.value = ''; void refresh(); },
    onError: fail, onSettled: () => setProgress(null),
  });
  const remove = useMutation({ mutationFn: (id: string) => api.libraryDelete(id), onSuccess: () => { setMessage({ kind: 'status', text: t('removed') }); void refresh(); }, onError: fail });
  const data = library.data;
  const number = new Intl.NumberFormat(i18n.resolvedLanguage ?? i18n.language, { maximumFractionDigits: 1 });
  const size = (bytes: number) => bytes >= 1024 * 1024 ? t('megabytes', { value: number.format(bytes / 1024 / 1024) }) : t('kilobytes', { value: number.format(Math.max(1, bytes / 1024)) });
  const date = (at: string) => Number.isFinite(Date.parse(at)) ? new Intl.DateTimeFormat(i18n.resolvedLanguage ?? i18n.language, { dateStyle: 'short', timeStyle: 'short' }).format(new Date(at)) : '—';
  return <>
    <div className="hero"><div><h1 tabIndex={-1}>{t('title')}</h1><p>{t('description')}</p></div></div>
    {data?.canUpload && <section className="panel stack">
      <h2>{t('upload')}</h2>
      <form className="row wrap" onSubmit={event => { event.preventDefault(); if (file && !upload.isPending) { setMessage(null); upload.mutate(file); } }}>
        <label className="stack">{t('file')}<input ref={input} type="file" accept=".gcode,.gco,.g,.gc,.nc,.bgcode,.bgc,.3mf,.stl" required disabled={upload.isPending}
          onChange={event => { const selected = event.target.files?.[0] ?? null; setFile(selected); if (selected) setFamily(guessFamily(selected.name)); setMessage(selected && !libraryExtension.test(selected.name) ? { kind: 'error', text: t('errors.invalid') } : null); }} /></label>
        <label className="stack">{t('family')}<select value={family} disabled={upload.isPending || (!!file && /\.stl$/i.test(file.name))} onChange={event => setFamily(event.target.value as LibraryFamily)}>
          <option value="fdm">{t('families.fdm')}</option><option value="laser">{t('families.laser')}</option>
        </select></label>
        <button type="submit" className="primary" disabled={!file || upload.isPending}>{upload.isPending ? t('uploading', { percent: progress ?? 0 }) : t('add')}</button>
      </form>
      {progress !== null && <progress max={100} value={progress} aria-label={t('progress')} />}
      <small>{t('uploadHelp', { limit: size(data.limits.fileLimit), used: size(data.limits.used), quota: size(data.limits.quota) })}</small>
    </section>}
    {sliceJob.data?.state === 'running' && !slicing && <p role="status" className="notice row wrap between"><span>{t('slice.inProgress', { name: sliceJob.data.source.name, user: sliceJob.data.startedBy })}</span><button type="button" onClick={() => setSlicing({ file: null })}>{t('slice.follow')}</button></p>}
    {message && <p role={message.kind === 'error' ? 'alert' : 'status'} className={message.kind === 'error' ? 'error' : 'notice'}>{message.text}</p>}
    <section className="panel stack">
      <div className="row between wrap"><h2>{t('files')}</h2><button type="button" disabled={library.isFetching} onClick={() => { void library.refetch(); }}>{t('refresh')}</button></div>
      {!data ? <p role={library.isError ? 'alert' : 'status'} className={library.isError ? 'error' : ''}>{t(library.isError ? 'unavailable' : 'loading')}</p>
        : data.files.length ? <ul className="react-activity activity-list">{data.files.map(entry => {
          const candidates = libraryCandidates(entry, machines);
          const own = role === 'admin' || (data.canUpload && entry.uploadedBy === username);
          const state = modelState(entry);
          return <li key={entry.id} className="activity library-file">
            <p><strong>{entry.name}</strong> <span className="badge">{t('families.' + entry.family)}</span>{state && <> <span className="badge">{t('model.' + state)}</span></>}</p>
            <small>{size(entry.size)} · {date(entry.uploadedAt)} · {t('by', { name: entry.uploadedBy })}{entry.model && entry.model.triangles > 0 && <> · {t('model.triangles', { count: entry.model.triangles })}</>}</small>
            {state === 'gcode-only' && <p className="notice">{t('model.gcodeOnlyHelp')}</p>}
            {state === 'empty' && <p className="notice">{t('model.emptyHelp')}</p>}
            {state === 'sliceable' && entry.model?.slicedPlates === 0 && <p><small>{t(slicer.data?.installed ? 'model.toSlice' : 'model.notSliced')}</small></p>}
            {entry.slice && <p><small>{t('slice.origin', { source: entry.slice.source.name, printer: entry.slice.printer, filament: entry.slice.filament })}{entry.slice.supportFilament && <> · {t('slice.originSupport', { filament: entry.slice.supportFilament })}</>}{estimatedDuration(entry.slice.seconds) && <> · {t('slice.duration', estimatedDuration(entry.slice.seconds)!)}</>}{entry.slice.grams !== null && <> · {t('slice.grams', { value: number.format(entry.slice.grams) })}</>}</small></p>}
            {entry.model?.embeddedScripts && <p className="notice">{t('model.scriptsIgnored')}</p>}
            <div className="row wrap">
              {state === 'sliceable' && slicer.data?.canSlice && <button type="button" className={entry.model?.slicedPlates === 0 ? 'primary' : undefined} onClick={() => { setMessage(null); setSlicing({ file: entry }); }}>{t('slice.prepare')}</button>}
              {data.canUpload && entry.model?.slicedPlates !== 0 && <button type="button" className="primary" disabled={!candidates.length} title={candidates.length ? undefined : t('noMachine')} onClick={() => { setMessage(null); setSending(entry); }}>{t('send')}</button>}
              {!modelFile(entry.name) && <a className="button ghost" href={'#library/' + entry.id + '/view'}>{t('view')}</a>}
              <a className="button ghost" href={'/api/library/' + encodeURIComponent(entry.id)} download={entry.name}>{t('download')}</a>
              {own && <button type="button" className="ghost" disabled={remove.isPending} onClick={() => { if (window.confirm(t('confirmRemove', { name: entry.name }))) remove.mutate(entry.id); }}>{t('remove')}</button>}
            </div>
          </li>;
        })}</ul> : <p>{t('empty')}</p>}
    </section>
    {slicing && slicer.data && <SliceDialog api={api} file={slicing.file} models={(library.data?.files ?? []).filter(entry => entry.model?.sliceable)} status={slicer.data} username={username} admin={role === 'admin'} close={() => setSlicing(null)}
      changed={() => { void refresh(); void sliceJob.refetch(); }} />}
    {sending && <SendDialog origin={<>{t('title')} · <strong>{sending.name}</strong></>} initialName={sending.name} candidates={libraryCandidates(sending, machines)} machines={machines} role={role} api={api}
      usable={machine => canReceive(machine, role)} nameValid={(name, machine) => sendName(sending, name, machine)} stillValid={() => !!library.data?.files.some(entry => entry.id === sending.id)}
      send={(machine, name, signal) => api.librarySend(sending.id, machine.id, name, signal)} close={() => setSending(null)}
      changed={() => { void client.invalidateQueries({ queryKey: ['files'] }); void client.invalidateQueries({ queryKey: ['fleet'] }); }} />}
  </>;
}
