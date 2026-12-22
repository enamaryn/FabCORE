// Écran Caméras · éclairage des machines filmées : on agit sur les éclairages que la machine déclare pilotables,
// avec les mêmes règles que la fiche (rôle, type de commande « réglages », état de la machine). Aucun nouvel essai
// automatique : une commande non confirmée est signalée, puis l'état est relu.
import type { ControlState } from '../../src/domain/control.ts';

/** Éclairages pilotables d'une machine. */
export const writableLights = (controls: ControlState | null | undefined) => controls?.lights.filter(light => light.writable) ?? [];

/** Allumé si au moins un éclairage pilotable l'est ; `null` si aucun n'est pilotable ou si l'état n'est pas connu. */
export function lightOn(controls: ControlState | null | undefined): boolean | null {
  const lights = writableLights(controls);
  if (!lights.length || lights.every(light => light.value === null)) return null;
  return lights.some(light => light.value === true);
}

/** Commandes pour mettre tous les éclairages pilotables à `value` (ceux déjà dans cet état sont laissés). */
export const lightCommands = (controls: ControlState | null | undefined, value: boolean) =>
  writableLights(controls).filter(light => light.value !== value).map(light => ({ action: 'light' as const, id: light.id, value }));
