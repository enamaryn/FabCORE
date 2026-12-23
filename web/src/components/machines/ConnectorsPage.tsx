// Catalogue des connecteurs (MVP-02.16, 02.17) : familles de machines, connexion LAN, maturité et capacités déclarées,
// machines du parc associées et ajout d'une machine du type choisi. Résine et CNC : aucun connecteur validé, rien de fictif.
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { ConnectorKind, createApi } from '../../api.ts';
import type { MachineData } from '../../types.ts';
import { Icon } from '../Icon.js';
import './machines.css';

type Api = ReturnType<typeof createApi>;
const families = ['fdm', 'laser', 'resin', 'cnc'] as const;
const capabilityKeys = ['camera', 'commands', 'controls', 'temperatures', 'files', 'terminal'] as const;
const maturityClass: Record<ConnectorKind['maturity'], string> = { validated: 'good', partial: 'info', experimental: 'warn', unsupported: 'neutral' };

export function ConnectorCard({ connector, count }: { connector: ConnectorKind; count: number }) {
  const { t } = useTranslation('machineAdmin');
  const caps = connector.capabilities;
  return <article className="panel stack connector-card">
    <div className="row between wrap"><h3>{connector.model}</h3><span className={'badge ' + maturityClass[connector.maturity]}>{t('catalog.maturity.' + connector.maturity)}</span></div>
    <small>{connector.manufacturer} · {connector.protocol} · {t('catalog.discovery.' + connector.discovery)}</small>
    <ul className="connector-capabilities" aria-label={t('catalog.capabilities')}>
      {capabilityKeys.map(key => <li key={key} data-available={caps[key]}>{t('catalog.capability.' + key)} : {t(caps[key] ? 'catalog.yes' : 'catalog.no')}</li>)}
      {caps.filaments && <li data-available="true">{t('catalog.filaments', { system: caps.filaments })}</li>}
    </ul>
    <div className="row between wrap"><small>{t('catalog.machines', { count })}</small><a className="button ghost" href={'#machines/add/' + connector.kind}><Icon name="plus" />{t('catalog.add')}</a></div>
  </article>;
}

export function ConnectorsPage({ api, machines }: { api: Api; machines: MachineData[] }) {
  const { t } = useTranslation('machineAdmin');
  const catalog = useQuery({ queryKey: ['connectors'], queryFn: ({ signal }) => api.connectors(signal), staleTime: Infinity });
  const count = (kind: string) => machines.filter(machine => machine.kind === kind).length;
  return <div className="stack machine-admin">
    <div className="hero"><div className="row wrap"><a className="button ghost" href="#machines" aria-label={t('back')}>←</a><div><h1 tabIndex={-1}>{t('catalog.title')}</h1><p>{t('catalog.intro')}</p></div></div></div>
    {!catalog.data ? <p role={catalog.isError ? 'alert' : 'status'} className={catalog.isError ? 'error' : ''}>{t(catalog.isError ? 'errors.network' : 'catalog.loading')}</p>
      : families.map(family => {
        const items = catalog.data.filter(connector => connector.family === family);
        return <section key={family} className="stack" aria-labelledby={'family-' + family}>
          <h2 id={'family-' + family}>{t('catalog.family.' + family)}</h2>
          {items.length ? <div className="cards connector-grid">{items.map(connector => <ConnectorCard key={connector.kind} connector={connector} count={count(connector.kind)} />)}</div>
            : <p className="notice">{t('catalog.none')}</p>}
        </section>;
      })}
  </div>;
}
