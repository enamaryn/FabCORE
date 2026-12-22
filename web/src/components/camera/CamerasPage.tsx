// MVP-07.1 · mur des caméras : toutes les caméras que le compte peut voir (machines visibles, caméras permises
// MVP-07.3). Hors direct, un aperçu rafraîchi toutes les 30 s ; le direct est demandé caméra par caméra ou pour
// toutes à la fois, dans la limite de flux simultanés du serveur. Rien n'est ouvert sur l'écran Parc.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { MachineData } from '../../types.js';
import type { createApi } from '../../api.ts';
import { StatusBadge } from '../StatusBadge.tsx';
import { CameraFrame, cameraAvailability, useFullscreen } from './CameraFrame.tsx';

/** Le serveur relaie au plus 8 flux caméra à la fois (`poc/server.mjs` → `handleCamera`). */
export const liveLimit = 8;
/** Machines du mur : caméra prise en charge et permise à ce compte, dans l'ordre du parc. */
export const wallMachines = (machines: readonly MachineData[]) => machines.filter(machine => machine.capabilities?.camera === true && machine.cameraDenied !== true);

function CameraTile({ machine, api, live, onLive }: { machine: MachineData; api: ReturnType<typeof createApi>; live: boolean; onLive(value: boolean): void }) {
  const { t } = useTranslation('machine');
  const screen = useFullscreen();
  const ready = cameraAvailability(machine) === 'ready';
  return <article className="panel stack camera-tile" data-machine={machine.id}>
    <div className="row between wrap"><a href={'#machine/' + encodeURIComponent(machine.id)}><strong>{machine.name}</strong></a><StatusBadge status={machine.status} /></div>
    <div ref={screen.target} className="camera-screen" data-fullscreen={screen.active || undefined}>
      <CameraFrame machine={machine} api={api} view={machine.kind === 'xtool-m2' ? 'side' : ''} live={live} refreshMs={30_000} />
      {screen.active && <button type="button" className="camera-screen-exit" onClick={screen.toggle}>{t('cameraExitFullscreen')}</button>}
    </div>
    {ready && <div className="row wrap"><button type="button" aria-pressed={live} onClick={() => onLive(!live)}>{t(live ? 'closeCamera' : 'viewCamera')}</button>
      {screen.supported && <button type="button" onClick={screen.toggle}>{t('cameraFullscreen')}</button>}</div>}
  </article>;
}

export function CamerasPage({ machines, api }: { machines: MachineData[]; api: ReturnType<typeof createApi> }) {
  const { t } = useTranslation('machine');
  const shown = wallMachines(machines);
  const [live, setLive] = useState<ReadonlySet<string>>(new Set());
  const ready = shown.filter(machine => cameraAvailability(machine) === 'ready');
  const anyLive = shown.some(machine => live.has(machine.id));
  const change = (id: string, value: boolean) => setLive(current => {
    const next = new Set(current);
    if (value) next.add(id); else next.delete(id);
    return next;
  });
  return <>
    <div className="hero"><div><h1 tabIndex={-1}>{t('cameras.title')}</h1><p>{t('cameras.description')}</p></div>
      {ready.length > 0 && <div className="row wrap"><button type="button" className="primary" onClick={() => setLive(anyLive ? new Set() : new Set(ready.slice(0, liveLimit).map(machine => machine.id)))}>{t(anyLive ? 'cameras.stopAll' : 'cameras.liveAll')}</button></div>}</div>
    {ready.length > liveLimit && <p className="notice" role="note">{t('cameras.limit', { count: liveLimit })}</p>}
    {shown.length ? <div className="camera-wall">{shown.map(machine => <CameraTile key={machine.id} machine={machine} api={api} live={live.has(machine.id)} onLive={value => change(machine.id, value)} />)}</div>
      : <p className="panel">{t('cameras.empty')}</p>}
  </>;
}
