import type { Static } from 'typebox';
import type { FleetMachine, FleetCapabilities } from '../../src/http/routes/fleet.js';

export interface FilamentSlot {
  id: number;
  occupied?: boolean | null;
  color?: string | null;
  material?: string | null;
  name?: string | null;
  active?: boolean;
}
export interface FilamentUnit {
  id: number;
  variant?: string | null;
  slots: FilamentSlot[];
  humidity?: number | null;
}
export interface ManualSpool {
  material?: string | null;
  name?: string | null;
  color?: string | null;
}
export type MachineCapabilities = Static<typeof FleetCapabilities>;
/** Stable API contract plus optional, reported presentation telemetry. */
export type MachineData = Static<typeof FleetMachine> & {
  model?: string | null;
  serial?: string | null;
  origin?: string;
  capabilities?: MachineCapabilities;
  transport?: string;
  nativeStatus?: number | null;
  /** Message texte remonté par la machine (Klipper : erreur d'impression ou arrêt). */
  nativeMessage?: string;
  /** Dernier nivellement 4 points (Klipper avec sonde) : planéité = écart max entre coins, en mm. */
  bedLevel?: { at: string; range: number } | null;
  nativeSubStatus?: number | null;
  exceptionCodes?: number[];
  nativeState?: string;
  firmware?: string;
  feedRate?: number | null;
  spindle?: number | null;
  nozzle?: number | null;
  bed?: number | null;
  progress?: number | null;
  progressKnown?: boolean;
  /** MVP-06.1 : début de la fabrication en cours observé par FabCore ; `approximate` si elle tournait déjà à la première lecture. */
  job?: { startedAt: string; approximate: boolean };
  /** MVP-06.1 : temps écoulé donné par la machine (Klipper, OctoPrint, PrusaLink), en secondes, relevé à `checkedAt`. */
  elapsedSeconds?: number;
  /** MVP-06.1 : temps restant donné par la machine (OctoPrint, PrusaLink, Bambu), en secondes, relevé à `checkedAt`. */
  remainingSeconds?: number;
  file?: string | null;
  filePath?: string | null;
  filePosition?: number | null;
  checkedAt?: string | null;
  filaments?: FilamentUnit[] | null;
  manualSpool?: ManualSpool | null;
  issue?: string | null;
};
export interface ActivityEntry {
  id: string;
  machineId: string;
  machineName: string;
  status: MachineData['status'];
  at: string;
}
