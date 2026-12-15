// MVP-06.1 : durée écoulée et temps restant estimé, actualisés chaque minute sans nouvelle requête.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatDuration, jobTime } from '../job-time.ts';
import type { MachineData } from '../types.ts';

export function JobTimes({ machine, now: fixed }: { machine: MachineData; now?: number }) {
  const { t } = useTranslation('fleet');
  const [now, setNow] = useState(() => fixed ?? Date.now());
  useEffect(() => {
    if (fixed !== undefined || !machine.job) return;
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, [fixed, machine.job]);
  const time = jobTime(machine, fixed ?? now);
  if (!time) return null;
  return <small className="job-times">
    {t(time.approximate ? 'elapsedApprox' : 'elapsed', { time: formatDuration(time.elapsed) })}
    {time.remaining !== null && <> · <span title={t('remainingHelp')}>{t('remaining', { time: formatDuration(time.remaining) })}</span></>}
  </small>;
}
