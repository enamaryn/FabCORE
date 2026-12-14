import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { createApi } from '../../api.ts';
import { browserPushEnvironment, currentSubscription, deviceId, pushSupport, subscribeDevice, subscriptionData } from '../../push.ts';

/**
 * MVP-08.4 · notifications push sur cet appareil : abonnement, essai, appareils du compte.
 * Les alertes reçues suivent les droits du compte et ses préférences (« Choisir mes alertes »).
 */
export function PushPanel({ api }: { api: ReturnType<typeof createApi> }) {
  const { t, i18n } = useTranslation('alerts');
  const client = useQueryClient();
  const support = pushSupport(browserPushEnvironment());
  const status = useQuery({ queryKey: ['push'], queryFn: ({ signal }) => api.pushStatus(signal), retry: false });
  const [here, setHere] = useState<string | null>(null);
  useEffect(() => {
    if (support !== 'ok') return;
    let live = true;
    void currentSubscription().then(async subscription => { if (live) setHere(subscription ? await deviceId(subscription.endpoint) : null); }).catch(() => {});
    return () => { live = false; };
  }, [support, status.data]);
  const enable = useMutation({
    retry: false,
    mutationFn: async () => {
      const subscription = await subscribeDevice(status.data!.publicKey);
      if (subscription === 'denied') throw new Error('denied');
      return api.pushSubscribe(subscriptionData(subscription));
    },
    onSuccess: next => client.setQueryData(['push'], next),
  });
  const disable = useMutation({
    retry: false,
    mutationFn: async (id?: string) => {
      const subscription = id ? null : await currentSubscription();
      if (subscription) await subscription.unsubscribe();
      return api.pushUnsubscribe(id ? { id } : { endpoint: subscription?.endpoint ?? '' });
    },
    onSuccess: next => client.setQueryData(['push'], next),
  });
  const test = useMutation({ mutationFn: () => api.pushTest(), retry: false });
  const devices = status.data?.devices ?? [];
  const subscribed = here !== null && devices.some(device => device.id === here);
  const busy = enable.isPending || disable.isPending;
  return <details className="panel alert-preferences push-panel"><summary>{t('push.title')}</summary>
    <p>{t('push.help')}</p>
    {support !== 'ok' ? <p className="notice">{t('push.support.' + support)}</p>
      : !status.data ? <p role="status">{status.isError ? t('push.loadFailed') : t('loading')}</p>
      : <div className="row wrap">
        {subscribed
          ? <button type="button" disabled={busy} onClick={() => disable.mutate(undefined)}>{t('push.disable')}</button>
          : <button type="button" className="primary" disabled={busy} onClick={() => enable.mutate()}>{t('push.enable')}</button>}
        <button type="button" disabled={!devices.length || test.isPending} onClick={() => test.mutate()}>{t('push.test')}</button>
        <span role="status">{subscribed ? t('push.on') : t('push.off')}{test.data ? ' · ' + t('push.tested', { sent: test.data.sent, failed: test.data.failed }) : ''}</span>
      </div>}
    {enable.isError && <p className="error" role="alert">{t(enable.error.message === 'denied' ? 'push.denied' : 'push.failed')}</p>}
    {(disable.isError || test.isError) && <p className="error" role="alert">{t('push.failed')}</p>}
    {devices.length > 0 && <ul className="push-devices">{devices.map(device => <li key={device.id} className="row between">
      <span>{t('push.device', { service: device.service, date: new Date(device.createdAt).toLocaleDateString(i18n.resolvedLanguage ?? 'fr') })}{device.id === here ? ' · ' + t('push.thisDevice') : ''}</span>
      <button type="button" className="ghost danger" disabled={busy} onClick={() => device.id === here ? disable.mutate(undefined) : disable.mutate(device.id)}>{t('push.remove')}</button>
    </li>)}</ul>}
  </details>;
}
