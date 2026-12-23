import test from 'node:test';
import assert from 'node:assert/strict';
import type { SlicerOptions } from '../src/api.ts';
import { estimatedDuration, infillPatterns, initialSettings, lastPrinter, optionalInteger, printerGroups, remember } from '../src/slicer.ts';
import { infillPatterns as serverPatterns } from '../../src/application/slicer/settings.ts';

const memory = () => { const data = new Map<string, string>(); return { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { data.set(key, value); } }; };
const printers = [
  { name: 'Elegoo Centauri Carbon 2 0.4 nozzle', vendor: 'Elegoo', model: 'Elegoo Centauri Carbon 2', nozzle: '0.4' },
  { name: 'Bambu Lab P2S 0.4 nozzle', vendor: 'BBL', model: 'Bambu Lab P2S', nozzle: '0.4' },
  { name: 'Bambu Lab P2S 0.6 nozzle', vendor: 'BBL', model: 'Bambu Lab P2S', nozzle: '0.6' },
];
const options: SlicerOptions = { printer: printers[0]!,
  processes: [{ name: '0.12mm Fine', layerHeight: 0.12 }, { name: '0.20mm Standard', layerHeight: 0.2 }],
  filaments: [{ name: 'Elegoo PETG', type: 'PETG', vendor: 'Elegoo', generic: false }, { name: 'Elegoo PLA', type: 'PLA', vendor: 'Elegoo', generic: false }, { name: 'Generic PLA @System', type: 'PLA', vendor: 'OrcaFilamentLibrary', generic: true }] };

test('slicer web : réglages proposés, dernier choix mémorisé par imprimante', () => {
  const storage = memory();
  assert.equal(lastPrinter(storage, printers), '');
  assert.deepEqual(initialSettings(storage, options), { printer: options.printer.name, process: '0.20mm Standard', filament: 'Generic PLA @System' });
  remember(storage, { printer: options.printer.name, process: '0.12mm Fine', filament: 'Elegoo PETG', walls: 4, supports: 'tree', infillPattern: 'gyroid' });
  assert.equal(lastPrinter(storage, printers), options.printer.name);
  assert.deepEqual(initialSettings(storage, options), { printer: options.printer.name, process: '0.12mm Fine', filament: 'Elegoo PETG', walls: 4, supports: 'tree', infillPattern: 'gyroid' });
  // Matière des supports : gardée si elle est encore proposée et distincte ; abandonnée sinon.
  remember(storage, { printer: options.printer.name, process: '0.12mm Fine', filament: 'Elegoo PETG', supports: 'normal', supportFilament: 'Elegoo PLA', supportFilamentScope: 'interface' });
  assert.deepEqual(initialSettings(storage, options), { printer: options.printer.name, process: '0.12mm Fine', filament: 'Elegoo PETG', supports: 'normal', supportFilament: 'Elegoo PLA', supportFilamentScope: 'interface' });
  assert.equal(initialSettings(storage, { ...options, filaments: options.filaments.filter(item => item.name !== 'Elegoo PLA') }).supportFilament, undefined);
  remember(storage, { printer: options.printer.name, process: '0.12mm Fine', filament: 'Elegoo PETG', supports: 'off', supportFilament: 'Elegoo PLA' });
  assert.equal(initialSettings(storage, options).supportFilament, undefined, 'supports désactivés');
  remember(storage, { printer: options.printer.name, process: '0.12mm Fine', filament: 'Elegoo PETG', walls: 4, supports: 'tree', infillPattern: 'gyroid' });
  // Profil retiré depuis : retour aux choix par défaut ; imprimante disparue : aucun choix.
  assert.equal(initialSettings(storage, { ...options, processes: options.processes.slice(1), filaments: options.filaments.slice(1) }).process, '0.20mm Standard');
  assert.equal(lastPrinter(storage, printers.slice(1)), '');
  assert.equal(lastPrinter({ getItem: () => '{abîmé', setItem: () => {} }, printers), '');
  assert.deepEqual(infillPatterns, serverPatterns, 'mêmes motifs que le serveur');
});

test('slicer web : saisies numériques, groupes d\u2019imprimantes et durée', () => {
  assert.equal(optionalInteger('', 0, 100), undefined);
  assert.equal(optionalInteger(' 25 ', 0, 100), 25);
  for (const bad of ['101', '-1', '2.5', 'abc']) assert.equal(optionalInteger(bad, 0, 100), null, bad);
  assert.deepEqual(printerGroups(printers, '', 'fr').map(([vendor, list]) => [vendor, list.length]), [['BBL', 2], ['Elegoo', 1]]);
  assert.deepEqual(printerGroups(printers, '0.6', 'fr').map(([, list]) => list.map(item => item.name)), [['Bambu Lab P2S 0.6 nozzle']]);
  assert.deepEqual(estimatedDuration(7530), { hours: 2, minutes: 6 });
  assert.equal(estimatedDuration(null), null);
});
