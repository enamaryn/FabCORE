import { instrumentConnector } from './machine-logs.mjs';
import { join } from 'node:path';
import { retainedFiles } from './production-files.mjs';
import { privateIPv4, moonrakerOrigin } from './connector-http.mjs';

const value = (data, key, max) => typeof data[key] === 'string' && data[key].length <= max ? data[key].trim() : '';
const secret = (data, existing, key, max) => value(data, key, max) || (data[key] === '' ? existing?.[key] ?? '' : '');

// Metadata is available without loading a connector's network client.
function httpConnector(model, port, required, load, capabilities = {}) {
  return {
    model, form: 'http', port, required, load, ...capabilities,
    configure(data, existing) {
      const origin = moonrakerOrigin(value(data, 'origin', 200));
      const apiKey = secret(data, origin === existing?.origin ? existing : null, 'apiKey', 256);
      const valid = required ? /^[!-~]{1,256}$/.test(apiKey) : !data.apiKey || /^[!-~]+$/.test(apiKey);
      if (origin && valid) return { origin, apiKey };
    }
  };
}
function localConnector(model, form, configure, load, capabilities = {}) {
  return {
    model, form, load, ...capabilities,
    configure(data, existing) {
      const host = value(data, 'host', 15);
      if (privateIPv4(host)) return configure(host, data, existing);
    }
  };
}

const probeStatus = (read, allowed = [], keepIssue = false) => async (machine, { signal }) => {
  const result = await read(machine, { signal });
  const ok = !result.issue || allowed.includes(result.issue);
  return { ok, issue: ok && !keepIssue ? null : result.issue };
};
// Caméra déclarée par la machine (Moonraker, OctoPrint) : aucune caméra configurée → 'no-stream' ; flux non MJPEG → 'invalid-stream'.
async function declaredCamera(found, output, signal, onFrame, openCamera) {
  let url;
  try { url = await found; } catch { return 'no-stream'; }
  if (!url || signal.aborted) return url ? undefined : 'no-stream';
  const { streamCamera } = await import('./camera.mjs');
  if (!(await streamCamera(url, output, signal, openCamera, onFrame))) return 'invalid-stream';
}
async function elegooCamera(machine, output, signal, onFrame, openCamera, identify) {
  const { cameraURL, streamCamera } = await import('./camera.mjs');
  const url = cameraURL(machine);
  if (!url) return 'invalid-stream';
  const identity = await identify(machine, { signal });
  if (signal.aborted) return;
  if (identity.serial !== machine.serial || (identity.issue && identity.issue !== 'elegoo-print')) return 'identity';
  if (!(await streamCamera(url, output, signal, openCamera, onFrame))) return 'invalid-stream';
}

function moonrakerProfile(manufacturer, model) {
  return httpConnector(model, 7125, false, async ({ fetchFiles, openCamera }) => {
    const mod = await import('./moonraker.mjs');
    const read = (machine, options) => mod.readMoonraker(machine, fetchFiles, options?.signal);
    return {
      read, probe: probeStatus(read, ['print']),
      command: (machine, action) => mod.commandMoonraker(machine, action, fetchFiles),
      files: mod.createMoonrakerFiles(fetchFiles),
      camera: (machine, output, signal, frame) => declaredCamera(mod.moonrakerWebcam(machine, fetchFiles), output, signal, frame, openCamera)
    };
  }, {
    profile: { manufacturer, protocol: 'Moonraker HTTP', authentication: 'optional-api-key', discovery: 'manual', fileStart: true,
      maturity: 'experimental', validatedFirmware: [], limitations: ['API Moonraker accessible requise. Caméra MJPEG déclarée uniquement.'] },
    verify: true, commands: true, commandActions: ['pause', 'resume', 'stop'], files: true, camera: true, storages: ['internal']
  });
}

const definitions = {
  'longer-ray5': localConnector('Longer · Ray5 Wi-Fi', 'longer-ray5', (host, data) => {
    const transport = data.transport ?? 'tcp';
    const portText = String(data.port ?? (transport === 'tcp' ? 8080 : 8848));
    const wsText = String(data.wsPort ?? 8849);
    if (!['tcp', 'esp3d'].includes(transport) || !/^\d{1,5}$/.test(portText) || !/^\d{1,5}$/.test(wsText)) return null;
    const port = Number(portText), wsPort = Number(wsText);
    if (port < 1 || port > 65535 || wsPort < 1 || wsPort > 65535) return null;
    const httpPort = Number(data.httpPort ?? (transport === 'tcp' ? 80 : port));
    if (!Number.isInteger(httpPort) || httpPort < 1 || httpPort > 65535) return null;
    return { httpPort, origin: transport === 'tcp' ? `tcp://${host}:${port}` : new URL(`http://${host}:${port}`).origin, transport, wsPort };
  }, async ({ diagnostics, ray5 }) => {
    const monitor = ray5 ?? (await import('./longer-ray5.mjs')).createRay5Monitor({ diagnostics });
    monitor.files ??= (await import('./longer-ray5-files.mjs')).createRay5Files({ read: machine => monitor.read(machine), diagnostics });
    return monitor;
  }, {
    profile: { manufacturer: 'Longer', protocol: 'GRBL TCP / ESP3D', authentication: 'none', discovery: 'lan', fileStart: false,
      maturity: 'partial', validatedFirmware: [], limitations: ['Démarrage des fichiers uniquement sur la Ray5.'] },
    live: true, verify: true, temperatures: false, controls: true, commands: true, commandActions: ['pause','resume','stop'], files: true, terminal: true, fileFamily: 'laser', storages: ['sd'], unreadStorages: ['internal']
  }),
  klipper: httpConnector('Klipper · Moonraker', 7125, false, async ({ readPrinter, sendCommand, sendGcode, fetchFiles, openCamera }) => {
    const mod = await import('./moonraker.mjs');
    const read = readPrinter ?? ((machine, options) => mod.readMoonraker(machine, undefined, options?.signal));
    return { read, probe: probeStatus(read, ['print']), command: sendCommand ?? mod.commandMoonraker, emergencyStop: machine => mod.emergencyStopMoonraker(machine, fetchFiles),
      files: mod.createMoonrakerFiles(fetchFiles), gcode: sendGcode ?? mod.sendMoonrakerGcode,
      camera: (machine, output, signal, frame) => declaredCamera(mod.moonrakerWebcam(machine, fetchFiles), output, signal, frame, openCamera) };
  }, {
    profile: { manufacturer: 'Klipper', protocol: 'Moonraker HTTP', authentication: 'optional-api-key', discovery: 'lan', fileStart: true,
      maturity: 'partial', validatedFirmware: [], limitations: ['Caméra MJPEG configurée sur la machine.'] },
    camera: true, commands: true, commandActions: ['pause', 'resume', 'stop', 'emergencyStop'], configuration: true, files: true, terminal: true, controls: true, storages: ['internal']
  }),
  'moonraker-anycubic': moonrakerProfile('Anycubic', 'Anycubic · Kobra S1 · Rinkhals · Moonraker'),
  octoprint: httpConnector('OctoPrint', 5000, true, async ({ readOcto, sendGcode, fetchFiles, sendCommand }) => {
    const mod = await import('./octoprint.mjs');
    const read = readOcto ?? mod.readOctoPrint;
    return { read, probe: probeStatus(read, ['octoprint-disconnected', 'octoprint-printer-error'], true), files: mod.createOctoPrintFiles(fetchFiles),
      gcode: sendGcode ?? mod.sendOctoPrintGcode, command: sendCommand ?? ((machine, action) => mod.commandOctoPrint(machine, action, fetchFiles)),
      camera: (machine, output, signal, frame) => declaredCamera(mod.octoPrintWebcam(machine, fetchFiles), output, signal, frame) };
  }, {
    profile: { manufacturer: 'OctoPrint', protocol: 'HTTP', authentication: 'api-key', discovery: 'lan', fileStart: true,
      maturity: 'experimental', validatedFirmware: [], limitations: ['Caméra MJPEG configurée sur la machine.'] },
    interval: 1500, camera: true, commands: true, commandActions: ['pause', 'resume', 'stop'], files: true, terminal: true, controls: true,
    storages: ['internal'], unreadStorages: ['sd']
  }),
  creality: localConnector('Creality OS · LAN', 'creality', host => ({ origin: `ws://${host}:9999` }),
    async options => (await import('./creality.mjs')).createCreality(options), {
      profile: { manufacturer: 'Creality', protocol: 'Creality OS WebSocket 9999', authentication: 'none', discovery: 'manual', fileStart: false,
        maturity: 'experimental', validatedFirmware: [], limitations: ['Firmware LAN compatible requis. Caméra MJPEG uniquement, sans WebRTC.'] },
      live: true, verify: true, camera: true, commands: true, commandActions: ['pause', 'resume', 'stop']
    }),
  'moonraker-qidi': moonrakerProfile('QIDI Tech', 'QIDI Tech · Plus4 · Moonraker'),
  prusalink: httpConnector('PrusaLink', 80, true, async ({ readPrusa, fetchFiles }) => {
    const mod = await import('./prusalink.mjs');
    const read = readPrusa ?? mod.readPrusaLink;
    return { read, probe: probeStatus(read, ['prusalink-printer-error'], true), ...mod.createPrusaOperations(fetchFiles) };
  }, {
    profile: { manufacturer: 'Prusa', protocol: 'PrusaLink HTTP', authentication: 'api-key', discovery: 'manual', fileStart: true,
      maturity: 'experimental', validatedFirmware: [], limitations: ['Ajout manuel, sans caméra.'] },
    interval: 5000, commands: true, commandActions: ['pause', 'resume', 'stop'], files: true, storages: ['usb', 'internal', 'sd', 'machine']
  }),
  bambu: localConnector('Bambu Lab · P2S', 'bambu', (host, data, existing) => {
    const serial = value(data, 'serial', 32).toUpperCase();
    const accessCode = secret(data, existing, 'accessCode', 8);
    if (/^[A-Z0-9]{8,32}$/.test(serial) && /^[A-Za-z0-9]{8}$/.test(accessCode)) return { origin: `mqtts://${host}:8883`, serial, accessCode };
  }, async ({ bambu, diagnostics, directory }) => {
    const monitor = bambu ?? (await import('./bambu.mjs')).createBambuMonitor(undefined, diagnostics);
    const { createBambuFiles } = await import('./bambu-files.mjs');
    const connector = {
      ...monitor, files: retainedFiles(join(directory, 'files'), createBambuFiles((...args) => monitor.send(...args)), { projects: true }), probe: (machine, { signal }) => monitor.probe(machine, signal),
      // Terminal (mode développeur) : `gcode_line` accusé sans sortie de l'imprimante ; résultat « accepté », jamais « exécuté ».
      async gcode(machine, script) {
        connector.control?.forgetHoming?.(machine.id);
        try {
          return await monitor.send(machine, 'gcode_line', { param: script + '\n' }) ? { outcome: 'accepted', responses: null } : { outcome: 'rejected', message: '' };
        } catch (failure) {
          if (['bambu-authorization', 'bambu-connection'].includes(failure.message)) return { outcome: 'rejected', message: failure.message };
          throw failure;
        }
      },
      async camera(machine, output, signal, frame) {
        const { streamBambuCamera } = await import('./bambu-camera.mjs');
        if (!(await streamBambuCamera(machine, output, signal, frame))) return 'no-stream';
      }
    };
    return connector;
  }, {
    profile: { manufacturer: 'Bambu Lab', protocol: 'MQTT/TLS + FTPS', authentication: 'serial + access-code', discovery: 'lan', fileStart: true,
      maturity: 'partial', validatedFirmware: [], limitations: ['P2S en mode LAN développeur.'] },
    camera: true, filaments: 'AMS', controls: true, live: true, commands: true, commandActions: ['pause', 'resume', 'stop'], files: true, projects: true, externalFilament: true, terminal: true,
    storages: ['machine', 'cache']
  }),
  flashforge: localConnector('Flashforge · Adventurer 5M / 5M Pro', 'flashforge', (host, data, existing) => {
    const origin = 'http://' + host + ':8898';
    const serial = value(data, 'serial', 32);
    const previous = existing?.origin === origin && existing.serial === serial ? existing : null;
    const accessCode = secret(data, previous, 'accessCode', 64);
    if (/^[A-Za-z0-9-]+$/.test(serial) && /^[!-~]+$/.test(accessCode)) return { origin, serial, accessCode };
  }, async ({ fetchFiles }) => {
    const api = (await import('./flashforge.mjs')).createFlashforge(fetchFiles);
    const check = probeStatus(api.read, ['flashforge-error'], true);
    return {
      read: api.read, command: api.command,
      probe: async (machine, options) => ({ ...await check(machine, options), serial: machine.serial }),
      camera: (machine, output, signal, frame) => declaredCamera(api.webcam(machine, signal), output, signal, frame)
    };
  }, {
    profile: { manufacturer: 'Flashforge', protocol: 'HTTP 8898', authentication: 'serial + checkCode', discovery: 'manual', fileStart: false,
      maturity: 'experimental', validatedFirmware: [], limitations: ['API LAN 8898 uniquement. Caméra MJPEG déclarée sur la machine.'] },
    verify: true, commands: true, commandActions: ['pause', 'resume', 'stop'], camera: true
  }),
  elegoo: localConnector('Elegoo · Centauri Carbon 2', 'elegoo', (host, data, existing) => {
    const accessCode = secret(data, existing, 'accessCode', 64);
    if (/^[!-~]{1,64}$/.test(accessCode)) return { origin: `mqtt://${host}:1883`, serial: existing?.serial, accessCode };
  }, async ({ readCC2, identifyCC2, diagnostics, openCamera, directory, fetchFiles }) => {
    const mod = await import('./elegoo.mjs');
    const identify = identifyCC2 ?? mod.identifyElegoo;
    const monitor = readCC2 ? null : mod.createElegooMonitor({ diagnostics });
    const read = readCC2 ?? monitor.read;
    const { createElegooFiles } = await import('./elegoo-files.mjs');
    return {
      read, controlState: monitor?.controlState, request: monitor?.request, close: monitor?.close, command: (...args) => monitor?.command(...args),
      files: createElegooFiles((...args) => monitor.request(...args), { fetcher: fetchFiles, queryFiles: machine => monitor.queryFiles(machine), queryCanvas: machine => monitor.queryCanvas(machine) }),
      forget(id, changed) { if (changed) monitor?.forget(id); },
      async probe(machine, options) {
        let result;
        if (options.sameConnection && monitor) {
          result = await identify(machine, options);
          if (options.testing && result.serial) result = await monitor.read(machine);
        } else result = await (readCC2 ?? mod.readElegoo)(machine, options);
        return identified(result, ['elegoo-print']);
      },
      camera: (machine, output, signal, frame) => elegooCamera(machine, output, signal, frame, openCamera, identify)
    };
  }, {
    profile: { manufacturer: 'Elegoo', protocol: 'MQTT + HTTP', authentication: 'access-code', discovery: 'lan', fileStart: true,
      maturity: 'partial', validatedFirmware: [], limitations: ['Pas de reprise. Disponibilité caméra selon la machine.'] },
    camera: true, filaments: 'CANVAS', controls: true, interval: 7000, verify: true, commands: true, commandActions: ['pause', 'stop'], files: true, externalFilament: true,
    storages: ['internal'], unreadStorages: ['usb']
  }),
  'elegoo-cc1': localConnector('Elegoo · Centauri Carbon', 'elegoo-cc1', (host, data, existing) => {
    const serial = existing?.serial ?? value(data, 'serial', 64);
    if (!serial || /^[a-zA-Z0-9_-]{6,64}$/.test(serial)) return { origin: `ws://${host}:3030`, serial: serial || undefined };
  }, async ({ readCC1, openCamera, directory, fetchFiles }) => {
    const mod = await import('./elegoo-cc1.mjs');
    const read = readCC1 ?? mod.readElegooCC1;
    const { createElegooFiles } = await import('./elegoo-files.mjs');
    const { reportedControls } = await import('./manual-controls.mjs');
    return {
      read, command: mod.commandElegooCC1,
      // Contrôles manuels : rapport SDCP brut relu à chaque lecture, commandes Cmd 403 par connexion ponctuelle.
      request: (machine, command, params) => mod.requestElegooCC1(machine, command, params),
      controlState: async machine => {
        const status = await mod.readElegooCC1Status(machine);
        return status ? reportedControls('elegoo-cc1', status) : undefined;
      },
      files: retainedFiles(join(directory, 'files'), createElegooFiles(mod.requestElegooCC1, { cc1: true, fetcher: fetchFiles })),
      probe: async (machine, options) => identified(await read(machine, options), ['elegoo-print']),
      camera: (machine, output, signal, frame) => elegooCamera(machine, output, signal, frame, openCamera, read)
    };
  }, {
    profile: { manufacturer: 'Elegoo', protocol: 'SDCP WebSocket + HTTP', authentication: 'none', discovery: 'lan', fileStart: true,
      maturity: 'experimental', validatedFirmware: [], limitations: ['Inventaire limité aux copies transférées par FabCore.'] },
    camera: true, interval: 7000, verify: true, controls: true, commands: true, commandActions: ['pause', 'resume', 'stop'], files: true, retainedOnly: true, externalFilament: true,
    unreadStorages: ['internal', 'usb']
  }),
  'moonraker-sovol': moonrakerProfile('Sovol', 'Sovol · SV08 · Moonraker'),
  'xtool-m2': localConnector('xTool · M2', 'xtool-m2', (host, _data, existing) => ({
    origin: `wss://${host}:28900`, serial: existing?.serial, fingerprint: existing?.fingerprint,
    ...(existing?.origin === `wss://${host}:28900` && existing.pairingToken ? { pairingToken: existing.pairingToken } : {})
  }), async () => {
    const { readXTool, createXToolMonitor } = await import('./xtool.mjs');
    const monitor = createXToolMonitor();
    return { ...monitor, probe: async (machine, options) => {
      monitor.forget(machine.id);
      return identified(await readXTool(machine, options), ['xtool-device']);
    } };
  }, {
    profile: { manufacturer: 'xTool', protocol: 'WebSocket TLS', authentication: 'pairing', discovery: 'lan', fileStart: false,
      maturity: 'partial', validatedFirmware: [], limitations: ['Projet préparé uniquement, sans transfert natif.'] },
    // Famille laser déclarée (catalogue, vocabulaire) ; sans fichiers, aucun envoi ne lui est proposé.
    temperatures: false, printJob: false, camera: true, live: true, verify: true, commands: true, commandActions: ['start', 'pause', 'resume', 'stop'], fileFamily: 'laser'
  })
};

function identified(result, tolerated) {
  const ok = Boolean(result.serial && (!result.issue || tolerated.includes(result.issue)));
  return { ok, issue: ok ? null : result.issue, serial: result.serial,
    ...(result.fingerprint ? { fingerprint: result.fingerprint } : {}),
    ...(result.pairingToken ? { pairingToken: result.pairingToken } : {}) };
}
export const connectorDefinition = kind => typeof kind === 'string' && Object.hasOwn(definitions, kind) ? definitions[kind] : null;
// Métadonnées publiques d'une définition, valeurs par défaut comprises (aussi utilisé par la suite de conformité).
export const catalogEntry = ({
  model, form, port, required, camera = false, commands = false, commandActions = [], files = false, projects = false, retainedOnly = false, externalFilament = false, terminal = false, filaments = null, temperatures = true, printJob = true, controls = false, configuration, fileFamily = 'fdm',
  // MVP-09.4 : supports lus et supports présents mais non lus. Sans déclaration, une machine sans fichiers
  // a un stockage « non lu » et une machine à copies FabCore ne liste que ces copies.
  storages = files ? (retainedOnly ? ['fabcore'] : ['machine']) : [], unreadStorages = files ? [] : ['machine']
}) => ({ model, form, port, required, camera, commands, commandActions, files, projects, retainedOnly, externalFilament, terminal, filaments, temperatures, printJob, controls, fileFamily, storages, unreadStorages, ...(configuration === undefined ? {} : { configuration }) });
export const connectorCatalog = Object.fromEntries(Object.entries(definitions).map(([kind, definition]) => [kind, catalogEntry(definition)]));

export function createConnectorRegistry(options, definition = connectorDefinition) {
  const pending = new Map();
  const loaded = new Map();
  let closed = false;
  return {
    async get(kind) {
      const entry = definition(kind);
      if (!entry || closed) return null;
      if (!pending.has(kind)) {
        pending.set(kind, Promise.resolve().then(() => entry.load(options)).then(async connector => {
          if (entry.controls && !connector.control) {
            const { createManualControls } = await import('./manual-controls.mjs');
            connector.control = createManualControls(kind, { fetcher: options.fetchFiles, send: (...args) => connector.send(...args), request: (...args) => connector.request(...args), read: connector.controlState, trace: (...args) => options.diagnostics?.trace?.(...args) });
          }
          if (closed) { connector.close?.(); return null; }
          instrumentConnector(connector, options.diagnostics);
          loaded.set(kind, connector);
          return connector;
        }, error => {
          pending.delete(kind);
          throw error;
        }));
      }
      return pending.get(kind);
    },
    // Lecture de supervision : une machine supprimée ou modifiée pendant le chargement
    // du connecteur n'est pas lue, pour ne pas rouvrir une session périmée que plus rien ne fermerait.
    async read(kind, machine, ...args) {
      const connector = await this.get(kind);
      if (!connector) return null;
      if (options.isCurrent && !options.isCurrent(machine)) throw new Error('machine-removed');
      return connector.read(machine, ...args);
    },
    forget(kind, id, changed) { loaded.get(kind)?.forget?.(id, changed); },
    close() {
      closed = true;
      for (const connector of loaded.values()) connector.close?.();
      loaded.clear();
      pending.clear();
    }
  };
}
