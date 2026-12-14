import assert from 'node:assert/strict';
import test from 'node:test';
import { p2sPlan, p2sMapping } from '../src/ams.ts';

const header = '; filament: 2,3\n; filament_type = PETG;PLA;PLA;PETG-CF\n; filament_colour = #FFFFFF;#FF0055;#123456;#000000\n; printer_model = Bambu Lab P2S\n';
const plate = 'Metadata/plate_1.gcode';
const slots = [{ id: 0, occupied: true, material: 'PLA', color: '#123456' }, { id: 1, occupied: false, material: 'PLA' },
  { id: 2, occupied: true, material: 'PETG' }, { id: 3, occupied: null, material: 'PLA' }];
const units = [{ id: 0, slots }, { id: 1, slots }, { id: 4, variant: 'ht', slots }];
const plan = p2sPlan(plate, Buffer.from(header), units);

test('AMS P2S · indices de projet non contigus et deux modules standard', () => {
  assert.deepEqual(plan.filaments.map(f => f.choices.map(c => c.slot)), [[0, 4], [0, 4]]);
  assert.deepEqual(p2sMapping(plan, plan.revision, [4, 0]), {
    ams_mapping: [-1, 4, 0, -1],
    ams_mapping2: [{ ams_id: 255, slot_id: 255 }, { ams_id: 1, slot_id: 0 }, { ams_id: 0, slot_id: 0 }, { ams_id: 255, slot_id: 255 }],
  });
});

test('AMS P2S · aucune substitution silencieuse si le projet ou la bobine change', () => {
  for (const choice of [null, [], [0], [0, 0], [0, 1], [0, 2], [0, 3], [0, '4'], [4, 0, 1]]) {
    assert.throws(() => p2sMapping(plan, plan.revision, choice), /ams-invalid/);
  }
  for (const contents of ['', header.replace('P2S', 'A1'), header.replace('2,3', '0'), header.replace('2,3', '3,3'), header + header]) {
    assert.throws(() => p2sPlan(plate, Buffer.from(contents), units), /ams-invalid/);
  }
  assert.throws(() => p2sPlan(plate, Buffer.from(header), []), /ams-invalid/);
  const updated = p2sPlan(plate, Buffer.from(header + 'G1 X1'), units);
  assert.throws(() => p2sMapping(updated, plan.revision, [4, 0]), /ams-invalid/);
  const changed = p2sPlan(plate, Buffer.from(header), [{ id: 0, slots }, { id: 1, slots: [{ ...slots[0]!, color: '#112233' }] }]);
  assert.throws(() => p2sMapping(changed, plan.revision, [4, 0]), /ams-invalid/);
});
