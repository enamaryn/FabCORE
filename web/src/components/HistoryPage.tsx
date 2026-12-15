// Historique (MVP-09.1) : fabrications et événements conservés par le serveur, navigateur fermé compris.
// Filtres envoyés au serveur (machine, période, issue ou type, recherche) ; pages de 100, plus récentes d'abord.
// Le serveur ne renvoie que les machines visibles du compte (opérateur : machines attribuées).
import { useState } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { createApi, HistoryEntry, HistoryEventKind, HistoryFilter, JobOutcome } from '../api.ts';
import { historyFilter, periods, type HistoryDraft as Draft, type Period } from '../history.ts';
import type { MachineData } from '../types.ts';

const outcomes: JobOutcome[] = ['running', 'finished', 'failed', 'cancelled', 'interrupted'];
const kinds: HistoryEventKind[] = ['status', 'alert', 'command'];
const outcomeClass: Record<JobOutcome, string> = { running: '', finished: 'good', failed: 'bad', cancelled: 'warn', interrupted: 'warn' };
const pageSize = 100;

export function HistoryPage({ api, machines }: { api: ReturnType<typeof createApi>; machines: MachineData[] }) {
  const { t, i18n } = useTranslation('history');
  const fleet = useTranslation('fleet').t, alerts = useTranslation('alerts').t;
  const [draft, setDraft] = useState<Draft>({ type: 'job', machine: '', period: 'month', outcome: '', kind: '', text: '' });
  const [filter, setFilter] = useState<HistoryFilter>(() => historyFilter(draft));
  const history = useInfiniteQuery({
    queryKey: ['history', filter], staleTime: 5000, refetchInterval: 30_000,
    queryFn: ({ signal, pageParam }) => api.history(pageParam ? { ...filter, before: pageParam } : filter, signal),
    initialPageParam: '',
    // Page pleine : la suivante commence avant la dernière entrée lue.
    getNextPageParam: last => last.entries.length >= pageSize ? last.entries.at(-1)?.at : undefined,
  });
  const apply = (next: Draft) => { setDraft(next); setFilter(historyFilter(next)); };
  const date = (at: string | null) => at && Number.isFinite(Date.parse(at)) ? new Intl.DateTimeFormat(i18n.resolvedLanguage ?? i18n.language, { dateStyle: 'short', timeStyle: 'short' }).format(new Date(at)) : '—';
  const duration = (seconds: number | null) => seconds === null ? null : t('duration', { hours: Math.floor(seconds / 3600), minutes: Math.floor(seconds % 3600 / 60) });
  const entries = history.data?.pages.flatMap(page => page.entries) ?? [];
  const storage = history.data?.pages[0]?.storage;
  const describe = (entry: HistoryEntry) => {
    if (entry.type === 'job') return null;
    if (entry.kind === 'status') return t('event.status', { from: fleet('status.' + entry.from, { defaultValue: entry.from ?? '' }), status: fleet('status.' + entry.status, { defaultValue: entry.status ?? '' }) });
    if (entry.kind === 'alert') return alerts('kind.' + entry.alert, { name: entry.name });
    return t('event.command', { command: t('command.' + entry.command, { defaultValue: entry.command ?? '' }), actor: entry.actor ?? '—' });
  };
  return <>
    <div className="hero"><div><h1 tabIndex={-1}>{t('title')}</h1><p>{t('description')}</p></div></div>
    <section className="panel stack">
      <div className="row wrap" role="group" aria-label={t('view')}>
        {(['job', 'event'] as const).map(type => <button key={type} type="button" className={draft.type === type ? 'primary' : 'ghost'} aria-pressed={draft.type === type} onClick={() => apply({ ...draft, type })}>{t('views.' + type)}</button>)}
      </div>
      <form className="row wrap" onSubmit={event => { event.preventDefault(); apply(draft); }}>
        <label className="stack">{t('machine')}<select value={draft.machine} onChange={event => setDraft({ ...draft, machine: event.target.value })}>
          <option value="">{t('allMachines')}</option>{machines.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </select></label>
        <label className="stack">{t('period')}<select value={draft.period} onChange={event => setDraft({ ...draft, period: event.target.value as Period })}>
          {periods.map(period => <option key={period} value={period}>{t('periods.' + period)}</option>)}
        </select></label>
        {draft.type === 'job' ? <label className="stack">{t('outcome')}<select value={draft.outcome} onChange={event => setDraft({ ...draft, outcome: event.target.value })}>
          <option value="">{t('allOutcomes')}</option>{outcomes.map(outcome => <option key={outcome} value={outcome}>{t('outcomes.' + outcome)}</option>)}
        </select></label> : <label className="stack">{t('kind')}<select value={draft.kind} onChange={event => setDraft({ ...draft, kind: event.target.value })}>
          <option value="">{t('allKinds')}</option>{kinds.map(kind => <option key={kind} value={kind}>{t('kinds.' + kind)}</option>)}
        </select></label>}
        <label className="stack">{t('search')}<input value={draft.text} maxLength={80} onChange={event => setDraft({ ...draft, text: event.target.value })} /></label>
        <button type="submit">{t('apply')}</button>
        <button type="button" className="ghost" disabled={history.isFetching} onClick={() => { void history.refetch(); }}>{t('refresh')}</button>
      </form>
      {!history.data ? <p role={history.isError ? 'alert' : 'status'} className={history.isError ? 'error' : ''}>{t(history.isError ? 'unavailable' : 'loading')}</p> : <>
        {storage && storage !== 'file' && <p role="alert" className="error">{t('storage.' + storage)}</p>}
        {entries.length ? <ul className="react-activity activity-list">{entries.map(entry => <li key={entry.id} className="activity">
          {entry.type === 'job' ? <>
            <small>{date(entry.startedAt)}{entry.approximate ? ' ' + t('approximate') : ''} → {entry.endedAt ? date(entry.endedAt) : t('outcomes.running')} · <a href={'#machine/' + encodeURIComponent(entry.machineId)}>{entry.name}</a></small>
            <p><span className={'badge ' + outcomeClass[entry.outcome]}>{t('outcomes.' + entry.outcome)}</span> {entry.file ?? t('noFile')}</p>
            <small>{[duration(entry.durationS), entry.progress !== null ? t('progress', { value: entry.progress }) : null].filter(Boolean).join(' · ')}</small>
          </> : <>
            <small>{date(entry.at)} · <a href={'#machine/' + encodeURIComponent(entry.machineId)}>{entry.name}</a> · {t('kinds.' + entry.kind)}</small>
            <p>{describe(entry)}</p>
            {entry.file && <small>{entry.file}</small>}
          </>}
        </li>)}</ul> : <p>{t('empty')}</p>}
        {history.hasNextPage && <button type="button" disabled={history.isFetchingNextPage} onClick={() => { void history.fetchNextPage(); }}>{t(history.isFetchingNextPage ? 'loading' : 'more')}</button>}
      </>}
    </section>
  </>;
}
