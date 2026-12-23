import { useTranslation } from 'react-i18next';
import type { HistoryEvent } from '../api.ts';
import { Icon } from './Icon.js';

/** Texte d'un événement de l'historique (MVP-09.1) : changement d'état, alerte ou commande acceptée. */
export function useEventText() {
  const { t } = useTranslation('history');
  const fleet = useTranslation('fleet').t, alerts = useTranslation('alerts').t;
  return (entry: HistoryEvent) => {
    if (entry.kind === 'status') return t('event.status', { from: fleet('status.' + entry.from, { defaultValue: entry.from ?? '' }), status: fleet('status.' + entry.status, { defaultValue: entry.status ?? '' }) });
    if (entry.kind === 'alert') return alerts('kind.' + entry.alert, { name: entry.name });
    return t('event.command', { command: t('command.' + entry.command, { defaultValue: entry.command ?? '' }), actor: entry.actor ?? '—' });
  };
}

/** MVP-02.4 : activité récente de la vue d'ensemble, lue dans l'historique du serveur (conservée au rechargement). */
export function ActivityList({ events }: { events: HistoryEvent[] | 'loading' | 'failed' }) {
  const { t, i18n } = useTranslation('fleet');
  const describe = useEventText();
  if (events === 'loading') return <p className="muted" role="status">{t('activityLoading')}</p>;
  if (events === 'failed') return <p className="error" role="alert">{t('activityFailed')}</p>;
  return events.length ? <ul className="activity-list">{events.map(event => {
    const date = new Date(event.at);
    return <li className="activity row" key={event.id}><Icon name={event.kind === 'alert' ? 'alerts' : 'history'} /><div className="activity-description"><p>{event.name}</p><p>{describe(event)}</p><small><time dateTime={Number.isFinite(date.getTime()) ? event.at : undefined}>{Number.isFinite(date.getTime()) ? new Intl.DateTimeFormat(i18n.resolvedLanguage ?? i18n.language, { dateStyle: 'short', timeStyle: 'short' }).format(date) : t('unknown')}</time></small></div><a className="button ghost" href={'#machine/' + encodeURIComponent(event.machineId)} aria-label={t('openMachine', { name: event.name })}><Icon name="arrow" /></a></li>;
  })}</ul> : <p className="muted">{t('noEvents')}</p>;
}
