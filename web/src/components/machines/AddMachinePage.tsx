// Ajout d'une machine : scan d'un réseau local (appareils reconnus, déjà ajoutés signalés), puis formulaire
// prérempli ; ou saisie manuelle en choisissant le type. Après enregistrement : ouverture de la fiche.
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError, type ConnectorKind, type createApi, type DiscoveredDevice } from '../../api.ts';
import { MachineForm, initialDraft, type MachineDraft } from './MachineForm.tsx';
import './machines.css';

type Api = ReturnType<typeof createApi>;
type Connector = ConnectorKind;

/** Scan d'un réseau local : appareils reconnus, déjà ajoutés signalés. Partagé avec l'assistant d'installation. */
export function DeviceScan({ api, connectors, onChoose }: { api: Api; connectors: Connector[]; onChoose(kind: string, device: DiscoveredDevice): void }) {
  const { t } = useTranslation('machineAdmin');
  const networks = useQuery({ queryKey: ['networks'], queryFn: ({ signal }) => api.networks(signal), staleTime: 60000 });
  const [network, setNetwork] = useState(''), [devices, setDevices] = useState<DiscoveredDevice[] | null>(null), [scanning, setScanning] = useState(false), [scanError, setScanError] = useState('');
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => { if (!network && networks.data?.[0]) setNetwork(networks.data[0]); }, [networks.data, network]);
  async function scan() {
    if (scanning || !network) return;
    controller.current?.abort(); controller.current = new AbortController();
    setScanning(true); setScanError(''); setDevices(null);
    try { setDevices(await api.discover(network, controller.current.signal)); }
    catch (error) { if (!controller.current.signal.aborted) setScanError(error instanceof ApiError ? error.code : 'network'); }
    finally { setScanning(false); }
  }
  return <section className="panel stack">
    <h2>{t('scanTitle')}</h2>
    <div className="row wrap machine-scan">
      <label className="stack">{t('network')}<select value={network} disabled={scanning || !networks.data?.length} onChange={event => setNetwork(event.target.value)}>{(networks.data ?? []).map(item => <option key={item}>{item}</option>)}</select></label>
      <button type="button" className="primary" disabled={scanning || !network} onClick={() => { void scan(); }}>{scanning ? t('scanning') : t('scan')}</button>
    </div>
    {networks.data && !networks.data.length && <p className="notice">{t('noNetwork')}</p>}
    {scanning && <p role="status">{t('scanningHelp')}</p>}
    {scanError && <p className="error" role="alert">{t('errors.' + scanError, { defaultValue: t('errors.network') })}</p>}
    {devices && (devices.length ? <ul className="machine-devices">{devices.map((device, index) => {
      const model = connectors.find(item => item.kind === device.kind)?.model ?? device.kind;
      return <li key={index} className="row between wrap"><span><strong>{device.name ?? model}</strong><small>{device.name ? ' · ' + model : ''} · {device.kind === 'klipper' && device.origin ? new URL(device.origin).host : device.host}{device.transport ? ' · ' + device.transport.toUpperCase() : ''}</small></span>
        {device.registered ? <small>{t('alreadyAdded')}{device.detected === false ? ' · ' + t('noAnswer') : ''}</small>
          : <button type="button" onClick={() => onChoose(device.kind, device)}>{t(device.candidate ? 'verify' : 'configure')}</button>}</li>;
    })}</ul> : <p className="notice">{t('nothingFound')}</p>)}
  </section>;
}

/** Ajout manuel : choix du type de machine dans le catalogue des connecteurs. */
export function ManualKinds({ connectors, onChoose }: { connectors: Connector[]; onChoose(kind: string): void }) {
  const { t } = useTranslation('machineAdmin');
  return <section className="panel stack">
    <div className="row between wrap"><h2>{t('manualTitle')}</h2><a href="#connectors">{t('catalog.link')}</a></div><p className="muted">{t('manualHelp')}</p>
    <div className="machine-kinds">{connectors.map(item => <button type="button" key={item.kind} onClick={() => onChoose(item.kind)}>{item.model}</button>)}</div>
  </section>;
}

/** Formulaire d'une machine choisie (détectée ou manuelle), prérempli selon le type. */
export function ChosenMachine({ api, connector, detected, onSaved, onChange }: { api: Api; connector: Connector; detected: DiscoveredDevice | null; onSaved(id: string, name: string): void; onChange(): void }) {
  const { t } = useTranslation('machineAdmin');
  const [draft, setDraft] = useState<MachineDraft>(() => initialDraft(connector.kind, connector.form, null, detected));
  return <section className="panel stack">
    <div className="row between wrap"><h2>{connector.model}</h2><button type="button" className="ghost" onClick={onChange}>{t('changeType')}</button></div>
    {detected && <p className="notice">{t('detectedAt', { host: detected.host })}</p>}
    <MachineForm api={api} connector={connector} detected={detected} draft={draft} setDraft={update => setDraft(update)} onSaved={id => onSaved(id, draft.name ?? '')} />
  </section>;
}

export function AddMachinePage({ api, preset }: { api: Api; preset?: string | undefined }) {
  const { t } = useTranslation('machineAdmin'); const client = useQueryClient();
  const catalog = useQuery({ queryKey: ['connectors'], queryFn: ({ signal }) => api.connectors(signal), staleTime: Infinity });
  const [picked, setChosen] = useState<{ kind: string; detected: DiscoveredDevice | null } | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const connectors = catalog.data ?? [];
  // Type choisi dans le catalogue des connecteurs : formulaire manuel ouvert d'emblée s'il existe ; « Changer de type » revient au choix.
  const chosen = picked ?? (preset && !dismissed && connectors.some(item => item.kind === preset) ? { kind: preset, detected: null } : null);
  const connector = chosen ? connectors.find(item => item.kind === chosen.kind) : undefined;
  const choose = (kind: string, detected: DiscoveredDevice | null) => { if (connectors.some(item => item.kind === kind)) setChosen({ kind, detected }); };
  const saved = async (id: string) => { await client.invalidateQueries({ queryKey: ['fleet'] }); location.hash = '#machine/' + id; };

  if (catalog.isError) return <section className="panel stack"><h1 tabIndex={-1}>{t('addTitle')}</h1><p className="error" role="alert">{t('errors.network')}</p></section>;
  return <div className="stack machine-admin">
    <div className="hero"><div className="row wrap"><a className="button ghost" href="#machines" aria-label={t('back')}>←</a><div><h1 tabIndex={-1}>{t('addTitle')}</h1><p>{t('addIntro')}</p></div></div></div>
    {!chosen ? <>
      <DeviceScan api={api} connectors={connectors} onChoose={choose} />
      <ManualKinds connectors={connectors} onChoose={kind => choose(kind, null)} />
    </> : connector && <ChosenMachine key={chosen.kind + ':' + (chosen.detected?.host ?? '')} api={api} connector={connector} detected={chosen.detected} onSaved={id => { void saved(id); }} onChange={() => { setDismissed(true); setChosen(null); }} />}
  </div>;
}
