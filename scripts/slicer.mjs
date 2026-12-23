#!/usr/bin/env node
// Outil du slicer local facultatif pour la commande `fabcore slicer` (MVP-13b.9) ; configuration lue comme le serveur
// (src/config/slicer.ts).
//   check   Tranchage d'essai hors ligne : un cube de 20 mm, sur une imprimante des profils installés, avec le lanceur
//           isolé de FabCore (mêmes limites). Rien n'est envoyé ni lancé ; le dossier temporaire est supprimé.
//   digest  Empreinte SHA-256 d'un fichier de version d'après l'API GitHub (`digest` de l'asset), lue sur l'entrée.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ConfigError } from '../src/config/database.ts';
import { loadSlicerConfig } from '../src/config/slicer.ts';
import { createSlicerCatalog } from '../src/application/slicer/catalog.ts';
import { sliceArguments } from '../src/application/slicer/settings.ts';
import { createSlicerRunner } from '../src/application/slicer/runner.ts';

const [command, ...options] = process.argv.slice(2);

if (command === 'digest') {
  // Réponse JSON de /repos/…/releases/tags/<version> sur l'entrée standard ; nom de l'asset en argument.
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  try {
    const release = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    const asset = (release.assets ?? []).find(item => item?.name === options[0]);
    const digest = typeof asset?.digest === 'string' ? /^sha256:([0-9a-f]{64})$/.exec(asset.digest)?.[1] : undefined;
    if (!digest) process.exit(1);
    process.stdout.write(digest + '\n');
  } catch { process.exit(1); }
  process.exit(0);
}
if (command !== 'check') {
  console.error('Usage : node scripts/slicer.mjs check | digest <asset>');
  process.exit(2);
}

let config;
try { config = loadSlicerConfig(process.env); }
catch (error) {
  console.error(error instanceof ConfigError ? `Configuration invalide : vérifier ${error.variable}.` : 'Configuration illisible.');
  process.exit(1);
}
if (!config) { console.error('Slicer local non installé : FABCORE_SLICER_COMMAND absent (fabcore slicer install).'); process.exit(3); }
const catalog = createSlicerCatalog(config.profiles);
if (!catalog.available()) { console.error(`Profils illisibles : ${config.profiles}`); process.exit(1); }

// Imprimante d'essai : une machine courante si elle est présente, sinon la première ayant réglage et matière.
const preferred = ['Elegoo Centauri Carbon 2 0.4 nozzle', 'Bambu Lab P2S 0.4 nozzle', 'Prusa MK4S 0.4 nozzle', 'Voron 2.4 350 0.4 nozzle'];
const printers = catalog.printers().map(printer => printer.name);
let settings = null;
for (const name of [...preferred.filter(item => printers.includes(item)), ...printers]) {
  const options = catalog.options(name);
  const process = options?.processes.find(item => item.layerHeight === 0.2) ?? options?.processes[0];
  const filament = options?.filaments.find(item => item.type === 'PLA') ?? options?.filaments[0];
  if (process && filament) { settings = { printer: name, process: process.name, filament: filament.name }; break; }
}
if (!settings) { console.error('Aucune imprimante des profils n’a de réglage et de matière compatibles.'); process.exit(1); }

/** Cube de 20 mm en STL binaire. */
function cube() {
  const corners = [[0, 0, 0], [20, 0, 0], [20, 20, 0], [0, 20, 0], [0, 0, 20], [20, 0, 20], [20, 20, 20], [0, 20, 20]];
  const faces = [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]];
  const data = Buffer.alloc(84 + faces.length * 50);
  data.writeUInt32LE(faces.length, 80);
  faces.forEach((face, index) => face.forEach((corner, at) => corners[corner].forEach((value, axis) => data.writeFloatLE(value, 84 + index * 50 + 12 + at * 12 + axis * 4))));
  return data;
}

const work = mkdtempSync(join(tmpdir(), 'fabcore-slicer-check-'));
try {
  const model = join(work, 'cube.stl');
  writeFileSync(model, cube());
  const runner = createSlicerRunner({ command: config.command, directory: join(work, 'jobs'), memoryLimitMb: config.memoryLimitMb, timeoutMs: Math.min(config.timeoutMs, 300_000) });
  const result = await runner.slice({ model, format: 'stl', settings: sliceArguments(catalog, config.profiles, settings) });
  const { seconds, grams } = result.statistics;
  console.log(`Tranchage d’essai réussi : cube de 20 mm pour ${settings.printer}, en ${(result.durationMs / 1000).toFixed(1)} s` +
    (seconds !== null ? `, impression estimée ${Math.round(seconds / 60)} min` : '') + (grams !== null ? `, ${grams.toFixed(1)} g` : '') + '.');
  result.cleanup();
} catch (error) {
  console.error(`Tranchage d’essai en échec (${error?.message ?? 'erreur inconnue'}) : voir docs/guide/fr/installation.md, section « Slicer local ».`);
  process.exitCode = 1;
} finally {
  rmSync(work, { recursive: true, force: true });
}
