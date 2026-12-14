// Journal d'audit (MVP-04.5) : écritures sensibles (connexions, comptes, droits, réglages, commandes, fichiers),
// 300 dernières entrées filtrées côté serveur. Lecture seule, administrateur.
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { AuditFilter, AuditOutcome, createApi } from '../../api.ts';
import { auditActionKey } from '../../audit.ts';
import type { MachineData } from '../../types.ts';

const outcomeClass: Record<AuditOutcome, string> = { ok: 'good', refused: 'warn', failed: 'bad' };

export function AuditPage({ api, machines }: { api: ReturnType<typeof createApi>; machines: MachineData[] }) {
  const { t, i18n } = useTranslation('admin');
  const [draft, setDraft] = useState<AuditFilter>({});
  const [filter, setFilter] = useState<AuditFilter>({});
  const audit = useQuery({ queryKey: ['audit', filter], queryFn: ({ signal }) => api.audit(filter, signal), staleTime: 5000 });
  const names = new Map(machines.map(({ id, name }) => [id, name]));
  const date = (at: string) => Number.isFinite(Date.parse(at)) ? new Date(at).toLocaleString(i18n.resolvedLanguage) : '—';
  const data = audit.data;
  return <section className="panel stack">
    <div className="row between wrap"><h1 tabIndex={-1}>{t('audit.title')}</h1><button type="button" disabled={audit.isFetching} onClick={() => { void audit.refetch(); }}>{t('refresh')}</button></div>
    <small>{t('audit.help')}</small>
    <form className="row wrap" onSubmit={event => { event.preventDefault(); setFilter({ ...draft }); }}>
      <label className="stack">{t('audit.account')}<input value={draft.actor ?? ''} maxLength={128} onChange={event => setDraft({ ...draft, actor: event.target.value })} /></label>
      <label className="stack">{t('audit.machine')}<select value={draft.machine ?? ''} onChange={event => setDraft({ ...draft, machine: event.target.value })}>
        <option value="">{t('audit.allMachines')}</option>{machines.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </select></label>
      <label className="stack">{t('audit.outcome')}<select value={draft.outcome ?? ''} onChange={event => { const { outcome: _omit, ...rest } = draft; setDraft(event.target.value ? { ...rest, outcome: event.target.value as AuditOutcome } : rest); }}>
        <option value="">{t('audit.allOutcomes')}</option>{(['ok', 'refused', 'failed'] as const).map(outcome => <option key={outcome} value={outcome}>{t('audit.outcomes.' + outcome)}</option>)}
      </select></label>
      <label className="stack">{t('audit.search')}<input value={draft.text ?? ''} maxLength={80} onChange={event => setDraft({ ...draft, text: event.target.value })} /></label>
      <button type="submit">{t('audit.apply')}</button>
    </form>
    {!data ? <p role={audit.isError ? 'alert' : 'status'} className={audit.isError ? 'error' : ''}>{t(audit.isError ? 'audit.unavailable' : 'loading')}</p> : <>
      {data.storage !== 'file' && <p role="alert" className="error">{t('audit.storage.' + data.storage)}</p>}
      {data.entries.length ? <ul className="react-activity">{data.entries.map((entry, index) => <li key={entry.at + ':' + index} className="activity">
        <small>{date(entry.at)} · {entry.actor ?? t('audit.anonymous')}{entry.machine ? ' · ' + (names.get(entry.machine) ?? t('audit.removed')) : ''}</small>
        <p><span className={'badge ' + outcomeClass[entry.outcome]}>{t('audit.outcomes.' + entry.outcome)}</span> {t('audit.actions.' + auditActionKey(entry.action), { defaultValue: entry.action })}{entry.subject ? ' · ' + entry.subject : ''}</p>
        {(entry.detail || entry.outcome !== 'ok') && <small>{[entry.detail, entry.outcome !== 'ok' ? 'HTTP ' + entry.status : ''].filter(Boolean).join(' · ')}</small>}
      </li>)}</ul> : <p>{t('audit.empty')}</p>}
    </>}
  </section>;
}
