import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { AlertFilter, AlertList, createApi } from '../../api.ts';
import { AlertFilterFields } from './AlertFilterFields.tsx';
import { PushPanel } from './PushPanel.tsx';

/**
 * Centre de notifications (MVP-08.2) : alertes automatiques des machines visibles, plus récentes d'abord.
 * L'issue de l'envoi (ntfy, SMTP, refus, aucun canal) est affichée telle quelle : une alerte non livrée n'est
 * jamais présentée comme reçue (règles produit). « Tout marquer comme lu » ne vaut que pour ce compte.
 */
export function AlertsPage({ api, data, failed, queryKey, fleetKey }: { api: ReturnType<typeof createApi>; data: AlertList | undefined; failed: boolean; queryKey: readonly unknown[]; fleetKey: readonly unknown[] }) {
  const { t, i18n } = useTranslation('alerts');
  const client = useQueryClient();
  const read = useMutation({ mutationFn: () => api.markAlertsRead(), retry: false, onSuccess: next => client.setQueryData(queryKey, next) });
  const language = i18n.resolvedLanguage ?? 'fr';
  // MVP-08.3 : préférences d'affichage du compte (types, machines coupées), parmi les machines visibles.
  const fleet = useQuery({ queryKey: fleetKey, queryFn: ({ signal }) => api.fleet(signal), staleTime: 1000 });
  const [draft, setDraft] = useState<AlertFilter | null>(null);
  useEffect(() => { if (data && !draft) setDraft(data.preferences); }, [data, draft]);
  const savePreferences = useMutation({ mutationFn: (filter: AlertFilter) => api.setAlertPreferences(filter), retry: false, onSuccess: next => { client.setQueryData(queryKey, next); setDraft(next.preferences); } });
  const changed = Boolean(draft && data && JSON.stringify(draft) !== JSON.stringify(data.preferences));
  return <>
    <div className="hero"><div><h1 tabIndex={-1}>{t('title')}</h1><p>{t('description')}</p></div>
      {data && data.unread > 0 && <button type="button" onClick={() => read.mutate()} disabled={read.isPending}>{t('markRead')}</button>}</div>
    {read.isError && <p className="notice" role="alert">{t('markFailed')}</p>}
    <PushPanel api={api} />
    {draft && <details className="panel alert-preferences"><summary>{t('preferences.title')}</summary>
      <p>{t('preferences.help')}</p>
      <AlertFilterFields legend={t('preferences.legend')} value={draft} onChange={next => { setDraft(next); savePreferences.reset(); }} machines={(fleet.data ?? []).map(({ id, name }) => ({ id, name }))} disabled={savePreferences.isPending} />
      <div className="row"><button type="button" disabled={!changed || savePreferences.isPending} onClick={() => savePreferences.mutate(draft)}>{t('preferences.save')}</button>
        <span role="status">{savePreferences.isSuccess && !changed ? t('preferences.saved') : ''}</span></div>
      {savePreferences.isError && <p className="error" role="alert">{t('preferences.failed')}</p>}
    </details>}
    <section className="panel">
      {!data ? <p role="status">{failed ? t('failed') : t('loading')}</p>
        : data.alerts.length === 0 ? <p className="empty">{t('empty')}</p>
        : <ul className="alert-list">{data.alerts.map(alert => <li key={alert.id} className={'alert-item' + (alert.read ? '' : ' unread')} data-kind={alert.kind}>
          <div className="alert-main">
            <strong>{!alert.read && <span className="sr-only">{t('unread')} </span>}{t('kind.' + alert.kind, { name: alert.name })}</strong>
            {alert.file && <span className="alert-file">{alert.file}</span>}
            {alert.issue && <code className="alert-issue">{alert.issue}</code>}
            <small>{new Date(alert.at).toLocaleString(language)} · {alert.delivery === 'sent' ? t('delivery.sent', { channels: alert.channels.map(channel => channel === 'ntfy' ? 'ntfy' : t('channel.' + channel)).join(', ') }) : t('delivery.' + alert.delivery)}</small>
          </div>
          <a className="button ghost" href={'#machine/' + alert.machineId}>{t('open')}</a>
        </li>)}</ul>}
    </section>
  </>;
}
