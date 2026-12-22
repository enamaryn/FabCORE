import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { MachineData } from '../../types.js';
import type { createApi } from '../../api.ts';
import { CameraFrame, cameraAvailability, useFullscreen } from '../camera/CameraFrame.tsx';

export type CameraSize = 'normal' | 'wide' | 'page';
/**
 * Caméra de la fiche : clic sur l'image pour agrandir dans la page ; « Plein écran » utilise le plein écran du
 * navigateur (MVP-07.2) et, s'il n'est pas permis (iPhone), « Pleine page » occupe la fenêtre ; Échap pour revenir.
 * Le direct se reconnecte seul après une coupure et reprend quand la machine revient en ligne.
 */
export function CameraPanel({ machine, api, size = 'normal', onSize = () => {} }: { machine: MachineData; api: ReturnType<typeof createApi>; size?: CameraSize; onSize?(size: CameraSize): void }) {
  const { t } = useTranslation('machine'); const [playing, setPlaying] = useState(false), [view, setView] = useState('side');
  const availability = cameraAvailability(machine);
  const cameraView = machine.kind === 'xtool-m2' ? view : '';
  const screen = useFullscreen();
  const ready = availability === 'ready';
  useEffect(() => {
    if (size !== 'page') return;
    const leave = (event: KeyboardEvent) => { if (event.key === 'Escape') onSize('normal'); };
    document.addEventListener('keydown', leave); document.body.classList.add('camera-page-open');
    return () => { document.removeEventListener('keydown', leave); document.body.classList.remove('camera-page-open'); };
  }, [size, onSize]);
  useEffect(() => () => onSize('normal'), [machine.id, onSize]);
  return <section className="panel stack machine-camera" data-machine-block="camera" data-size={size}><div className="row between wrap"><h2>{t('camera')}</h2>{ready && <small>{t(playing ? 'live' : 'openingPreview')}</small>}</div>
    {ready && machine.kind === 'xtool-m2' && <label>{t('cameraView')}<select value={view} onChange={e => { setPlaying(false); setView(e.target.value); }}>{['side', 'far', 'near'].map(key => <option key={key} value={key}>{t('cameraViews.' + key)}</option>)}</select></label>}
    <div ref={screen.target} className="camera-screen" data-fullscreen={screen.active || undefined}>
      <CameraFrame machine={machine} api={api} view={cameraView} live={playing}
        frame={image => <button type="button" className="camera-zoom" aria-label={t(size === 'normal' ? 'cameraEnlarge' : 'cameraReduce')} aria-pressed={size !== 'normal'} disabled={screen.active} onClick={() => onSize(size === 'normal' ? 'wide' : 'normal')}>{image}</button>} />
      {screen.active && <button type="button" className="camera-screen-exit" onClick={screen.toggle}>{t('cameraExitFullscreen')}</button>}
    </div>
    {(ready || playing) && <div className="row wrap"><button type="button" onClick={() => setPlaying(value => !value)}>{t(playing ? 'closeCamera' : 'viewCamera')}</button>
      {ready && (screen.supported ? <button type="button" onClick={screen.toggle}>{t('cameraFullscreen')}</button>
        : <button type="button" onClick={() => onSize(size === 'page' ? 'normal' : 'page')}>{t(size === 'page' ? 'cameraExitPage' : 'cameraPage')}</button>)}</div>}
  </section>;
}
