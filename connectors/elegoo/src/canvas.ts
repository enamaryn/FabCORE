import { createHash } from 'node:crypto';
import type { CC2Result } from './types.ts';

export interface CanvasFile {
  filename: string;
  size?: number;
  create_time?: number;
  color_map?: unknown;
}

function invalid(): never { throw new Error('canvas-invalid'); }
function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function index(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 3;
}
function material(value: unknown) {
  return typeof value === 'string' && value.length <= 48 ? value.trim().toUpperCase() : '';
}
function color(value: unknown) {
  return typeof value === 'string' && /^#?[a-f0-9]{6}([a-f0-9]{2})?$/i.test(value)
    ? '#' + value.replace(/^#/, '').toUpperCase() : null;
}

/** One official four-tray CANVAS. Tool indices come from 1044, never from array order. */
export function canvasPlan(serial: string, file: CanvasFile, response: CC2Result) {
  const info = response.canvas_info;
  if (response.error_code !== 0 || !record(info) || !Array.isArray(info.canvas_list)) invalid();
  const connected = info.canvas_list.filter(unit => record(unit) && (unit.connected === 1 || unit.connected === true));
  const unit = connected[0];
  if (connected.length !== 1 || unit.canvas_id !== 0 || !Array.isArray(unit.tray_list)) invalid();
  const trays = unit.tray_list as unknown[];
  const seen = new Set<number>();
  const slots = trays.flatMap(tray => {
    if (!record(tray) || !index(tray.tray_id) || seen.has(tray.tray_id)) invalid();
    seen.add(tray.tray_id);
    if (tray.status !== 1 && tray.status !== 2) return [];
    return [{ slot: tray.tray_id, material: material(tray.filament_type), color: color(tray.filament_color) }];
  });
  const tools = file.color_map;
  if (!Array.isArray(tools) || !tools.length || tools.length > 4 || typeof file.size !== 'number' || !Number.isSafeInteger(file.size) || file.size <= 0) invalid();
  const filaments = tools.map(tool => {
    if (!record(tool) || !index(tool.t)) invalid();
    const type = material(tool.name);
    const choices = slots.filter(s => s.material === type);
    if (!type || !choices.length) invalid();
    return { id: tool.t, material: type, color: color(tool.color), choices };
  });
  if (new Set(filaments.map(f => f.id)).size !== filaments.length) invalid();
  const revision = createHash('sha256').update(JSON.stringify([serial, file.filename, file.size, file.create_time, filaments])).digest('hex');
  return { revision, filaments };
}

export function canvasMapping(plan: ReturnType<typeof canvasPlan>, revision: unknown, selection: unknown) {
  if (revision !== plan.revision || !Array.isArray(selection) || selection.length !== plan.filaments.length ||
    new Set(selection).size !== selection.length) invalid();
  return plan.filaments.map(({ id, choices }, i) => {
    const choice = choices.find(c => c.slot === selection[i]);
    if (!choice) invalid();
    return { t: id, canvas_id: 0, tray_id: choice.slot };
  });
}
