import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { readPreference, savePreference } from '../preferences.ts';
import { JobTimes } from './JobTimes.tsx';
import type { HistoryEvent } from '../api.ts';
import type { MachineData } from '../types.js';
import { Icon } from './Icon.js';
import { StatusBadge } from './StatusBadge.js';
import { FilamentDots } from './FilamentDots.js';
import { ActivityList } from './ActivityList.js';
export interface FleetPageProps { machines: MachineData[]; overview: boolean; role: 'admin' | 'operator' | 'observer'; activity?: HistoryEvent[] | 'loading' | 'failed' }
export function MachineCard({ machine }: { machine: MachineData }) {
  const { t, i18n } = useTranslation('fleet');
  const language = i18n.resolvedLanguage ?? i18n.language;
  const number = new Intl.NumberFormat(language, { maximumFractionDigits: 1 });
  const progress = machine.progressKnown !== false && typeof machine.progress === 'number' && Number.isFinite(machine.progress) && machine.progress >= 0 && machine.progress <= 100 ? machine.progress : null;
  const temperature = (value: number | null | undefined) => typeof value === 'number' && Number.isFinite(value) ? new Intl.NumberFormat(language, { style: 'unit', unit: 'celsius', maximumFractionDigits: 1 }).format(value) : t('unknown');
  const checked = machine.checkedAt ? new Date(machine.checkedAt) : null;
  return <article className="machine"><FilamentDots machine={machine} /><div className="row between machine-header"><div className="row"><span className="machine-mark"><Icon name="machines" /></span><div><h3>{machine.name}</h3>{machine.model && <small>{machine.model}</small>}</div></div><div className="card-indicators"><StatusBadge status={machine.status} /></div></div><div className="row between job"><span>{machine.file || t('noJob')}</span><strong>{progress === null ? t('unknown') : number.format(progress) + ' %'}</strong></div>{progress === null ? <small className="progress-unavailable">{t('progressUnknown')}</small> : <progress value={progress} max={100} aria-label={t('progressFor', { name: machine.name })} />}<JobTimes machine={machine} />{machine.capabilities?.temperatures !== false && <div className="row wrap machine-temperatures"><small>{t('nozzle')}: {temperature(machine.nozzle)}</small><small>{t('bed')}: {temperature(machine.bed)}</small></div>}{machine.status === 'offline' && <small>{t('lastReadings')}</small>}{checked && Number.isFinite(checked.getTime()) && <small>{t('updated')}: <time dateTime={machine.checkedAt ?? undefined}>{new Intl.DateTimeFormat(language, { dateStyle: 'short', timeStyle: 'short' }).format(checked)}</time></small>}<a className="button ghost machine-open" href={'#machine/' + encodeURIComponent(machine.id)}>{t('openMachine', { name: machine.name })}<Icon name="arrow" /></a></article>;
}
/** MVP-06.5 : vue liste du parc, une ligne par machine, mêmes données que les cartes. */
export function MachineList({ machines }: { machines: MachineData[] }) {
  const { t, i18n } = useTranslation('fleet');
  const language = i18n.resolvedLanguage ?? i18n.language;
  const temperature = (value: number | null | undefined) => typeof value === 'number' && Number.isFinite(value) ? new Intl.NumberFormat(language, { style: 'unit', unit: 'celsius', maximumFractionDigits: 0 }).format(value) : '—';
  return <div className="table fleet-list"><table><thead><tr>{(['machine', 'status', 'job', 'progress', 'times', 'temperatures'] as const).map(key => <th key={key} scope="col">{t('columns.' + key)}</th>)}</tr></thead><tbody>{machines.map(machine => {
    const progress = machine.progressKnown !== false && typeof machine.progress === 'number' && Number.isFinite(machine.progress) && machine.progress >= 0 && machine.progress <= 100 ? machine.progress : null;
    return <tr key={machine.id}><th scope="row"><span className="fleet-list-name"><a href={'#machine/' + encodeURIComponent(machine.id)}>{machine.name}</a>{machine.model && <small>{machine.model}</small>}</span></th><td><StatusBadge status={machine.status} /></td><td className="fleet-list-file">{machine.file || '—'}</td><td>{progress === null ? '—' : new Intl.NumberFormat(language, { maximumFractionDigits: 1 }).format(progress) + ' %'}</td><td><JobTimes machine={machine} /></td><td>{machine.capabilities?.temperatures === false ? <span title={t('noTemperatures')}>—</span> : <>{temperature(machine.nozzle)} / {temperature(machine.bed)}</>}</td></tr>;
  })}</tbody></table></div>;
}
export type FleetView = 'cards' | 'list';
const VIEW_KEY = 'fabcore.fleetView';
const statuses = ['printing', 'paused', 'ready', 'done', 'connecting', 'error', 'offline'] as const;
export function FleetPage({ machines: fleet, overview, role, activity = 'loading' }: FleetPageProps) {
  const { t, i18n } = useTranslation('fleet');
  const [view, setView] = useState<FleetView>(() => readPreference(VIEW_KEY, 'cards') === 'list' ? 'list' : 'cards');
  const choose = (next: FleetView) => { setView(next); savePreference(VIEW_KEY, next); };
  // MVP-02.5 : filtre par état sur l'écran Machines (la vue d'ensemble montre tout le parc).
  const [status, setStatus] = useState('');
  const machines = overview || !status ? fleet : fleet.filter(machine => machine.status === status);
  const totals = [machines.length, machines.filter(machine => machine.status === 'printing').length, machines.filter(machine => machine.status === 'ready').length, machines.filter(machine => ['offline', 'error'].includes(machine.status)).length];
  const grid = <section className="fleet-grid-scope" aria-labelledby="fleet-heading"><div className="row between section-head"><h2 id="fleet-heading">{t('machines')}</h2><div className="row wrap">{!overview && fleet.length > 0 && <label className="row fleet-filter">{t('filter')}<select value={status} onChange={event => setStatus(event.target.value)}><option value="">{t('allStatuses')}</option>{statuses.map(item => <option key={item} value={item}>{t('status.' + item)}</option>)}</select></label>}{fleet.length > 0 && <div className="row" role="group" aria-label={t('view')}>{(['cards', 'list'] as const).map(mode => <button key={mode} type="button" className={view === mode ? 'primary' : 'ghost'} aria-pressed={view === mode} onClick={() => choose(mode)}>{t(mode)}</button>)}</div>}{overview && <a href="#machines">{t('viewFleet')}</a>}</div></div>{machines.length ? view === 'list' ? <MachineList machines={machines} /> : <div className="cards machine-grid">{machines.map(machine => <MachineCard key={machine.id} machine={machine} />)}</div> : fleet.length ? <div className="notice row between wrap" role="status"><span>{t('noMatch')}</span><button type="button" className="ghost" onClick={() => setStatus('')}>{t('clearFilter')}</button></div> : <p className="notice">{t(role === 'admin' ? 'emptyAdmin' : 'emptyObserver')}</p>}</section>;
  return <><div className="hero"><div><h1 tabIndex={-1}>{t(overview ? 'overview' : 'machines')}</h1><p>{t(overview ? 'overviewDescription' : 'fleetDescription')}</p></div><div className="row wrap">{!overview && <><a className="button ghost" href="#library"><Icon name="library" />{t('library')}</a><a className="button ghost" href="#cameras"><Icon name="cameras" />{t('cameras')}</a></>}{!overview && role === 'admin' && <a className="button ghost" href="#connectors">{t('connectors')}</a>}{role === 'admin' && <a className="button primary" href="#machines/add"><Icon name="plus" />{t('addMachine')}</a>}</div></div>{overview ? <><div className="stats">{(['total', 'printing', 'ready', 'attention'] as const).map((key, index) => <div className="stat" key={key}><small>{t('stats.' + key)}</small><strong>{new Intl.NumberFormat(i18n.resolvedLanguage ?? i18n.language).format(totals[index] ?? 0)}</strong></div>)}</div><div className="fleet-overview">{grid}<section className="panel"><div className="section-head"><h2>{t('recentActivity')}</h2></div><ActivityList events={Array.isArray(activity) ? activity.slice(0, 5) : activity} /><a className="button ghost" href="#history">{t('viewHistory')}<Icon name="arrow" /></a></section></div></> : grid}</>;
}
