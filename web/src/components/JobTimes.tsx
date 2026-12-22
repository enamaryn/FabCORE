// MVP-06.1 : durée écoulée et temps restant (donné par la machine ou estimé), actualisés sans nouvelle requête.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatDuration, jobTime } from '../job-time.ts';
import type { MachineData } from '../types.ts';

export function JobTimes({ machine, now: fixed }: { machine: MachineData; now?: number }) {
  const { t } = useTranslation('fleet');
  const [now, setNow] = useState(() => fixed ?? Date.now());
  const active = machine.status === 'printing' || machine.status === 'paused';
  useEffect(() => {
    if (fixed !== undefined || !active) return;
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, [fixed, active]);
  const time = jobTime(machine, fixed ?? now);
  if (!time) return null;
  const remaining = time.remaining === null ? null
    : <span title={t(time.estimated ? 'remainingHelp' : 'remainingNativeHelp')}>{t(time.estimated ? 'remaining' : 'remainingNative', { time: formatDuration(time.remaining) })}</span>;
  return <small className="job-times">
    {time.elapsed !== null && t(time.approximate ? 'elapsedApprox' : 'elapsed', { time: formatDuration(time.elapsed) })}
    {time.elapsed !== null && remaining && ' · '}
    {remaining}
  </small>;
}
