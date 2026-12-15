import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import type { AlertFilter, AlertKind } from '../../api.ts';

export const alertKinds: AlertKind[] = ['job-finished', 'job-error', 'machine-offline', 'machine-online', 'temperature-abnormal', 'intervention-required'];

/**
 * MVP-08.3 : choix des types d'alertes et des machines, partagé par les préférences d'un compte (écran Alertes) et
 * les réglages d'envoi par canal (Notifications). Une machine décochée est « coupée ».
 */
export function AlertFilterFields({ legend, value, onChange, machines, disabled = false }: { legend: string; value: AlertFilter; onChange(next: AlertFilter): void; machines: Array<{ id: string; name: string }>; disabled?: boolean }) {
  const { t } = useTranslation('alerts');
  const id = useId();
  const toggleKind = (kind: AlertKind, on: boolean) => onChange({ ...value, kinds: on ? alertKinds.filter(item => item === kind || value.kinds.includes(item)) : value.kinds.filter(item => item !== kind) });
  const toggleMachine = (machine: string, on: boolean) => onChange({ ...value, muted: on ? value.muted.filter(item => item !== machine) : [...value.muted, machine] });
  return <fieldset className="alert-filter" disabled={disabled}>
    <legend>{legend}</legend>
    <div className="alert-filter-group" role="group" aria-labelledby={id + '-kinds'}>
      <strong id={id + '-kinds'}>{t('preferences.kinds')}</strong>
      {alertKinds.map(kind => <label key={kind} className="row"><input type="checkbox" checked={value.kinds.includes(kind)} onChange={event => toggleKind(kind, event.target.checked)} />{t('preferences.kind.' + kind)}</label>)}
    </div>
    {machines.length > 0 && <div className="alert-filter-group" role="group" aria-labelledby={id + '-machines'}>
      <strong id={id + '-machines'}>{t('preferences.machines')}</strong>
      {machines.map(machine => <label key={machine.id} className="row"><input type="checkbox" checked={!value.muted.includes(machine.id)} onChange={event => toggleMachine(machine.id, event.target.checked)} />{machine.name}</label>)}
    </div>}
  </fieldset>;
}
