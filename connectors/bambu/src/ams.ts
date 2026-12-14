import { createHash } from 'node:crypto';

type Unit = { id: number; variant?: string | null; slots: { id: number; occupied?: boolean | null; material?: string; color?: string | null }[] };
export type P2SMapping = { ams_mapping: number[]; ams_mapping2: { ams_id: number; slot_id: number }[] };

function invalid(): never { throw new Error('ams-invalid'); }

/** Bambu Studio numbers used filaments from 1. Unused project indices must not shift. */
export function p2sPlan(plate: string, bytes: Buffer, units: Unit[] | null | undefined) {
  const header = bytes.subarray(0, 512 * 1024).toString('utf8').split(/\r?\n/);
  const field = (prefix: string) => {
    const matches = header.filter(line => line.startsWith(prefix));
    if (matches.length !== 1) invalid();
    return matches[0]!.slice(prefix.length).trim();
  };
  if (field('; printer_model = ') !== 'Bambu Lab P2S' || !Array.isArray(units)) invalid();
  const types = field('; filament_type = ').split(';');
  const colors = field('; filament_colour = ').split(';');
  const ids = field('; filament: ').split(',').map(value => /^\d+$/.test(value.trim()) ? Number(value) : invalid());
  if (types.length > 16 || colors.length !== types.length || !ids.length || new Set(ids).size !== ids.length) invalid();
  const slots = units.flatMap(unit => {
    if (unit.variant || !Number.isInteger(unit.id) || unit.id < 0 || unit.id > 3) return [];
    return unit.slots.filter(s => s.occupied === true && Number.isInteger(s.id) && s.id >= 0 && s.id < 4)
      .map(s => ({ slot: unit.id * 4 + s.id, material: s.material?.trim().toUpperCase(), color: s.color ?? null }));
  });
  if (new Set(slots.map(s => s.slot)).size !== slots.length) invalid();
  const filaments = ids.map(id => {
    const material = types[id - 1]?.trim().toUpperCase();
    const color = colors[id - 1]?.trim();
    if (!material || material.length > 48 || !color || !/^#[a-f0-9]{6}([a-f0-9]{2})?$/i.test(color)) invalid();
    const choices = slots.filter(s => s.material === material);
    if (!choices.length) invalid();
    return { id, material, color, choices };
  });
  const revision = createHash('sha256').update(bytes).update(JSON.stringify([plate, filaments])).digest('hex');
  return { revision, count: types.length, filaments };
}

export function p2sMapping(plan: ReturnType<typeof p2sPlan>, revision: unknown, selection: unknown): P2SMapping {
  if (revision !== plan.revision || !Array.isArray(selection) || selection.length !== plan.filaments.length ||
    new Set(selection).size !== selection.length) invalid();
  const ams_mapping = Array<number>(plan.count).fill(-1);
  plan.filaments.forEach(({ id, choices }, i) => {
    const match = choices.find(choice => choice.slot === selection[i]);
    if (!match) invalid();
    ams_mapping[id - 1] = match.slot;
  });
  return { ams_mapping, ams_mapping2: ams_mapping.map(slot => slot < 0
    ? { ams_id: 255, slot_id: 255 } : { ams_id: Math.floor(slot / 4), slot_id: slot % 4 }) };
}
