// Copie d'un fichier d'une machine vers UNE autre machine compatible (jamais plusieurs à la fois).
import { useRef } from 'react';
import { canPilot } from '../../roles.ts';
import type { createApi } from '../../api.ts';
import type { MachineData } from '../../types.ts';
import { binaryGcode, uploadProblem } from '../../files.ts';
import { canCopy, connectionSignature, transferCandidates } from '../../file-batch.ts';
import { SendDialog } from './SendDialog.tsx';

export interface TransferDialogProps {
  source: MachineData; path: string; machines: MachineData[]; role: 'admin' | 'operator' | 'observer';
  api: ReturnType<typeof createApi>; close(): void; changed(id: string): void;
}
export function TransferDialog(props: TransferDialogProps) {
  const latest = useRef(props); latest.current = props;
  const origin = useRef({ id: props.source.id, path: props.path, signature: connectionSignature(props.source) });
  const currentSource = props.machines.find(machine => machine.id === origin.current.id);
  const candidates = currentSource ? transferCandidates(currentSource, origin.current.path, props.machines) : [];
  const stillValid = () => {
    const live = latest.current, source = live.machines.find(machine => machine.id === origin.current.id);
    return live.source.id === origin.current.id && live.path === origin.current.path && !!source && connectionSignature(source) === origin.current.signature;
  };
  return <SendDialog origin={<>{props.source.name} · <strong>{origin.current.path}</strong></>} initialName={props.path.split('/').pop() ?? ''}
    candidates={candidates} machines={props.machines} role={props.role} api={props.api} close={props.close} changed={props.changed} stillValid={stillValid}
    usable={target => canPilot(latest.current.role, 'files') && canCopy(latest.current.machines.find(machine => machine.id === origin.current.id), target, origin.current.path, latest.current.role)}
    nameValid={(name, target) => binaryGcode(name) === binaryGcode(origin.current.path) && !uploadProblem(target, { name, size: 1 }) && /\.3mf$/i.test(name) === /\.3mf$/i.test(origin.current.path)}
    send={(target, name, signal) => latest.current.api.transfer(origin.current.id, origin.current.path, target.id, name, signal)} />;
}
