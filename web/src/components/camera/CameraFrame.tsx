// MVP-07 · cadre caméra commun à la fiche machine et au mur des caméras : aperçu instantané, direct relu par
// `useLiveCamera` (reconnexion automatique), plein écran du navigateur et refus distincts (non prise en charge,
// non permise au compte, machine déconnectée, flux indisponible).
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { MachineData } from '../../types.js';
import type { createApi } from '../../api.ts';
import { useLiveCamera, type LiveState } from '../../camera-stream.ts';
import { Unavailable } from '../machine/Unavailable.tsx';
import './camera.css';

type Api = ReturnType<typeof createApi>;

/** Caméra consultable par ce compte : prise en charge, permise (MVP-07.3) et machine joignable. */
export function cameraAvailability(machine: MachineData): 'unsupported' | 'forbidden' | 'offline' | 'ready' {
  if (machine.capabilities?.camera !== true) return 'unsupported';
  if (machine.cameraDenied === true) return 'forbidden';
  return ['offline', 'connecting'].includes(machine.status) ? 'offline' : 'ready';
}

/** Libellé de l'état du direct, ou `null` quand l'image suffit. */
export function liveLabel(state: LiveState): { key: string; values?: Record<string, number> } | null {
  if (state.kind === 'connecting') return { key: 'cameraConnecting' };
  if (state.kind === 'retrying') return { key: 'cameraRetrying', values: { attempt: state.attempt } };
  return null;
}

/** Plein écran du navigateur sur `target` ; `false` si le navigateur ne le permet pas (iPhone, cadre intégré). */
export function useFullscreen() {
  const target = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(false);
  useEffect(() => {
    const change = () => setActive(document.fullscreenElement !== null && document.fullscreenElement === target.current);
    document.addEventListener('fullscreenchange', change);
    return () => document.removeEventListener('fullscreenchange', change);
  }, []);
  const supported = typeof document !== 'undefined' && document.fullscreenEnabled === true;
  const toggle = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    else void target.current?.requestFullscreen().catch(() => {});
  }, []);
  return { target, active, supported, toggle };
}

export function CameraFrame({ machine, api, view, live, refreshMs = 0, frame, children }: {
  machine: MachineData; api: Api; view: string; live: boolean;
  /** Rafraîchissement de l'aperçu hors direct (mur des caméras) ; 0 : une seule image. */
  refreshMs?: number;
  /** Habillage de l'image (bouton d'agrandissement de la fiche). */
  frame?(image: ReactNode): ReactNode;
  children?: ReactNode;
}) {
  const { t } = useTranslation('machine');
  const availability = cameraAvailability(machine);
  const [preview, setPreview] = useState<string | null>(null), [failed, setFailed] = useState(false), [round, setRound] = useState(0);
  const open = useCallback((attempt: number, signal: AbortSignal) => api.cameraStream(machine.id, view, attempt, signal), [api, machine.id, view]);
  const stream = useLiveCamera(open, availability === 'ready' && live);
  useEffect(() => {
    if (availability !== 'ready' || live || failed) return;
    const controller = new AbortController(); let url: string | undefined;
    void api.preview(machine.id, view, controller.signal).then(blob => {
      if (!controller.signal.aborted) { url = URL.createObjectURL(blob); setPreview(url); }
    }).catch(() => { if (!controller.signal.aborted) { setPreview(null); setFailed(true); } });
    return () => { controller.abort(); if (url) URL.revokeObjectURL(url); };
  }, [api, machine.id, view, live, availability, failed, round]);
  useEffect(() => {
    if (!refreshMs || live || availability !== 'ready') return;
    const timer = setInterval(() => { if (document.visibilityState !== 'hidden') { setFailed(false); setRound(value => value + 1); } }, refreshMs);
    return () => clearInterval(timer);
  }, [refreshMs, live, availability]);
  useEffect(() => { setPreview(null); setFailed(false); }, [view]);
  useEffect(() => { if (live) setFailed(false); }, [live]);
  const wrap = frame ?? ((image: ReactNode) => image);
  if (availability === 'unsupported' || stream.state.kind === 'unsupported') return <Unavailable camera message={t('cameraUnsupported')} />;
  if (availability === 'forbidden' || stream.state.kind === 'forbidden') return <Unavailable camera message={t('cameraForbidden')} />;
  if (availability === 'offline') return <Unavailable camera message={t(live ? 'cameraOfflineLive' : 'offline')} />;
  if (live) {
    const label = liveLabel(stream.state);
    return <div className="camera-live" data-state={stream.state.kind}>
      {wrap(<img ref={stream.image} className="react-camera-image" alt={t('liveCamera', { name: machine.name })} />)}
      {label && <p className="camera-live-status" role="status">{t(label.key, label.values ?? {})}</p>}
      {children}
    </div>;
  }
  // Aperçu impossible : le bouton « Voir la caméra » de l'appelant tente le direct.
  if (failed) return <><Unavailable camera message={t(machine.kind === 'elegoo' ? 'cameraUnavailableCC2' : 'cameraUnavailable')} />{children}</>;
  return <>{preview ? wrap(<img className="react-camera-image" src={preview} alt={t('cameraPreview', { name: machine.name })} />) : <p role="status">{t('loadingCamera')}</p>}{children}</>;
}
