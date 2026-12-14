import { useState } from 'react';
import { canPilot } from '../../roles.ts';
import type { ControlProps } from './shared.tsx';
import { useControls, printing } from './shared.tsx';

export function MotionControls(props: ControlProps) {
  const { t, send, can, disabled, confirmation } = useControls(props);
  const [step, setStep] = useState(1);
  const motion = props.controls?.motion;
  const laser = props.controls?.laser;
  const axes = laser ? ['X', 'Y'] : ['X', 'Y', 'Z'];
  const coordinate = (value: number | null | undefined) => typeof value === 'number' && Number.isFinite(value) ? String(Math.round(value * 100) / 100) : '—';
  return <div className="controls-stack">{motion?.position && <p className="control-position"><span>{t('position')}</span>{axes.map((axis, index) => <span key={axis} className="control-chip"><b>{axis}</b> {coordinate(motion.position?.[index])}</span>)}<span className="control-unit">mm</span></p>}
    {canPilot(props.role, 'controls') && motion && <><div className="control-jog">{axes.map(axis => <div key={axis}><span>{axis}</span>{[-1, 1].map(sign => { const command = { action: 'move', axis, distance: step * sign }; return <button type="button" key={sign} aria-label={t('moveAxis', { axis, distance: step * sign })} disabled={!can(command)} onClick={() => send(command)}>{sign < 0 ? '−' : '+'}</button>; })}</div>)}</div>
    <div className="control-actions control-step"><label>{t('step')}<select value={step} disabled={disabled || printing(props)} onChange={event => setStep(Number(event.target.value))}>{[0.1, 1, 10].map(value => <option value={value} key={value}>{value} mm</option>)}</select></label>{motion.home !== false && <button type="button" disabled={!can({ action: 'home' })} onClick={() => send({ action: 'home' })}>{t('home')}</button>}
    {laser && <><button type="button" disabled={!can({ action: 'zero' })} onClick={() => send({ action: 'zero' })}>{t('zero')}</button><button type="button" disabled={!can({ action: 'jog-cancel' })} onClick={() => send({ action: 'jog-cancel' })}>{t('cancelJog')}</button></>}</div></>}
    {motion && <small>{laser ? t('laserMotionNote') : motion.fabcoreHoming ? t(motion.axes?.length ? 'fabcoreHomed' : 'needHome') : motion.homed === null ? t('firmwareLimits') : t('homedAxes', { axes: motion.homed || t('unknown') })} {t('motionBlocked')}</small>}{props.role === 'observer' && <p>{t('readOnly')}</p>}{confirmation}
  </div>;
}
