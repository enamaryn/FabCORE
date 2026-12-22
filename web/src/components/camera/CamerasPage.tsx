// MVP-07.1 · mur des caméras : toutes les caméras que le compte peut voir (machines visibles, caméras permises
// MVP-07.3). Hors direct, un aperçu rafraîchi toutes les 30 s ; le direct est demandé caméra par caméra ou pour
// toutes à la fois, dans la limite de flux simultanés du serveur. Rien n'est ouvert sur l'écran Parc.
// Éclairage : bouton par caméra et « Tout éclairer » / « Tout éteindre » pour les comptes autorisés aux réglages,
// sur les éclairages que la machine déclare pilotables. Aucune commande n'est envoyée sans clic. Allumer ouvre
// aussi le direct ; le bouton prend l'état demandé dès le clic, puis l'état confirmé par la machine.
import { useEffect, useState } from 'react';
import { useQueries, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { MachineData } from '../../types.js';
import type { createApi } from '../../api.ts';
import { StatusBadge } from '../StatusBadge.tsx';
import type { ControlState } from '../../../../src/domain/control.ts';
import { lightCommands, lightOn } from '../../camera-lights.ts';
import { canPilot } from '../../roles.ts';
import { allowed } from '../controls/shared.tsx';
import { CameraFrame, cameraAvailability, useFullscreen } from './CameraFrame.tsx';

type Role = 'admin' | 'operator' | 'observer';
type Api = ReturnType<typeof createApi>;
/** Éclairage d'une tuile : état connu et commandes possibles maintenant (rôle, état machine, éclairage pilotable). */
export function tileLight(machine: MachineData, controls: ControlState | null, role: Role) {
  const on = lightOn(controls);
  const props = { machine, controls, role, busy: false, onControl: async () => {} };
  const usable = on !== null && canPilot(role, 'controls') && [...lightCommands(controls, true), ...lightCommands(controls, false)].every(command => allowed(props, command));
  return { on, usable };
}

/** Le serveur relaie au plus 8 flux caméra à la fois (`poc/server.mjs` → `handleCamera`). */
export const liveLimit = 8;
/** Machines du mur : caméra prise en charge et permise à ce compte, dans l'ordre du parc. */
export const wallMachines = (machines: readonly MachineData[]) => machines.filter(machine => machine.capabilities?.camera === true && machine.cameraDenied !== true);

function CameraTile({ machine, api, live, onLive, light, sending, failed, onLight }: {
  machine: MachineData; api: Api; live: boolean; onLive(value: boolean): void;
  light: { on: boolean | null; usable: boolean }; sending: boolean; failed: boolean; onLight(value: boolean): void;
}) {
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
      {light.usable && <button type="button" aria-pressed={light.on === true} disabled={sending} onClick={() => onLight(light.on !== true)}>{t(light.on ? 'cameras.lightOff' : 'cameras.lightOn')}</button>}
      {screen.supported && <button type="button" onClick={screen.toggle}>{t('cameraFullscreen')}</button>}</div>}
    {failed && <p className="error" role="alert">{t('cameras.lightFailed')}</p>}
  </article>;
}

export function CamerasPage({ machines, api, role }: { machines: MachineData[]; api: Api; role: Role }) {
  const { t } = useTranslation('machine');
  const client = useQueryClient();
  const shown = wallMachines(machines);
  const [live, setLive] = useState<ReadonlySet<string>>(new Set());
  const [sending, setSending] = useState<ReadonlySet<string>>(new Set());
  const [failed, setFailed] = useState<ReadonlySet<string>>(new Set());
  // État demandé affiché aussitôt au clic, jusqu'à la confirmation de la machine (ou retiré en cas d'échec).
  // `since` : moment où la machine a accepté la commande (Infinity pendant l'envoi) ; seule une lecture plus récente confirme.
  const [wanted, setWanted] = useState<ReadonlyMap<string, { value: boolean; since: number }>>(new Map());
  const ready = shown.filter(machine => cameraAvailability(machine) === 'ready');
  const lit = ready.filter(machine => machine.capabilities?.controls === true);
  // Réglages relus toutes les 15 s, seulement pour les comptes qui peuvent piloter l'éclairage.
  const controls = useQueries({ queries: lit.map(machine => ({
    queryKey: ['camera-lights', machine.id, role], queryFn: ({ signal }: { signal: AbortSignal }) => api.controls(machine.id, signal),
    enabled: canPilot(role, 'controls'), retry: false, refetchInterval: wanted.has(machine.id) ? 2_000 : 15_000, staleTime: 1_000,
  })) });
  // Une lecture qui montre l'état demandé le confirme : l'affichage reprend alors l'état lu.
  const confirmed = lit.filter((machine, index) => {
    const request = wanted.get(machine.id), query = controls[index];
    return request && query && query.dataUpdatedAt > request.since && lightOn(query.data) === request.value;
  }).map(machine => machine.id).join(',');
  useEffect(() => { if (confirmed) setWanted(current => new Map([...current].filter(([id]) => !confirmed.split(',').includes(id)))); }, [confirmed]);
  const lights = new Map(lit.map((machine, index) => {
    const state = tileLight(machine, controls[index]?.data ?? null, role);
    return [machine.id, { machine, controls: controls[index]?.data ?? null, ...state, on: wanted.get(machine.id)?.value ?? state.on }];
  }));
  const anyLive = shown.some(machine => live.has(machine.id));
  const usable = [...lights.values()].filter(entry => entry.usable);
  const flip = (set: ReadonlySet<string>, id: string, value: boolean) => { const next = new Set(set); if (value) next.add(id); else next.delete(id); return next; };
  const change = (id: string, value: boolean) => setLive(current => flip(current, id, value));
  const want = (id: string, value: boolean | null, since = Infinity) => setWanted(current => { const next = new Map(current); if (value === null) next.delete(id); else next.set(id, { value, since }); return next; });
  /** Allumer ouvre aussi le direct (pour voir la machine éclairée), dans la limite des flux relayés. */
  const watch = (ids: string[]) => setLive(current => {
    const next = new Set(current);
    for (const id of ids) if (next.size < liveLimit) next.add(id);
    return next;
  });
  async function light(id: string, value: boolean) {
    const entry = lights.get(id);
    if (!entry?.usable || sending.has(id)) return;
    setSending(current => flip(current, id, true)); setFailed(current => flip(current, id, false)); want(id, value);
    const duringPrint = ['printing', 'paused'].includes(entry.machine.status);
    try {
      for (const command of lightCommands(entry.controls, value)) await api.control(id, { ...command, confirm: true, duringPrint });
      // Accepté : certaines machines (P2S) rapportent le nouvel état avec retard. L'état demandé reste affiché
      // jusqu'à ce qu'une lecture le confirme, au plus 30 s, sans nouvelle commande.
      const since = Date.now();
      want(id, value, since);
      setTimeout(() => setWanted(current => current.get(id)?.since === since ? new Map([...current].filter(([key]) => key !== id)) : current), 30_000);
    } catch { want(id, null); setFailed(current => flip(current, id, true)); } // jamais de nouvel essai automatique
    finally { setSending(current => flip(current, id, false)); void client.invalidateQueries({ queryKey: ['camera-lights', id] }); }
  }
  const allLit = usable.length > 0 && usable.every(entry => entry.on === true);
  return <>
    <div className="hero"><div><h1 tabIndex={-1}>{t('cameras.title')}</h1><p>{t('cameras.description')}</p></div>
      {ready.length > 0 && <div className="row wrap">
        {usable.length > 0 && <button type="button" disabled={usable.some(entry => sending.has(entry.machine.id))} onClick={() => { if (!allLit) watch(usable.map(entry => entry.machine.id)); for (const entry of usable) void light(entry.machine.id, !allLit); }}>{t(allLit ? 'cameras.lightAllOff' : 'cameras.lightAll')}</button>}
        <button type="button" className="primary" onClick={() => setLive(anyLive ? new Set() : new Set(ready.slice(0, liveLimit).map(machine => machine.id)))}>{t(anyLive ? 'cameras.stopAll' : 'cameras.liveAll')}</button></div>}</div>
    {ready.length > liveLimit && <p className="notice" role="note">{t('cameras.limit', { count: liveLimit })}</p>}
    {shown.length ? <div className="camera-wall">{shown.map(machine => <CameraTile key={machine.id} machine={machine} api={api} live={live.has(machine.id)} onLive={value => change(machine.id, value)}
      light={lights.get(machine.id) ?? { on: null, usable: false }} sending={sending.has(machine.id)} failed={failed.has(machine.id)} onLight={value => { if (value) watch([machine.id]); void light(machine.id, value); }} />)}</div>
      : <p className="panel">{t('cameras.empty')}</p>}
  </>;
}
