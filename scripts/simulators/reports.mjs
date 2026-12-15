// Chaque lecture utilise un échange isolé avec les transports injectés.
import { EventEmitter } from 'node:events';
import { createBambuMonitor } from '../../poc/bambu.mjs';
import { createCreality } from '../../poc/creality.mjs';
import { readElegoo } from '../../poc/elegoo.mjs';
import { readElegooCC1 } from '../../poc/elegoo-cc1.mjs';
import { createFlashforge } from '../../poc/flashforge.mjs';
import { createRay5Monitor } from '../../poc/longer-ray5.mjs';
import { readMoonraker } from '../../poc/moonraker.mjs';
import { readOctoPrint } from '../../poc/octoprint.mjs';
import { readPrusaLink } from '../../poc/prusalink.mjs';
import { readXTool } from '../../poc/xtool.mjs';

const host = '192.168.42.42';
const serial = 'SIMULATOR01';
const machine = origin => ({ origin, serial, id: 'simulation', accessCode: 'SIMULATE', apiKey: 'sim' });
const json = value => Buffer.from(JSON.stringify(value));
const states = (ready, printing, paused, done, error) => ({ ready, printing, paused, done, error });

function http(reader, port, routes) {
  return sample => {
    const device = machine('http://' + host + ':' + port);
    const fetcher = async url => {
      if (sample.offline) throw new TypeError('simulated-disconnect');
      const route = routes[new URL(url).pathname];
      return route ? Response.json(route(sample)) : new Response(null, { status: 404 });
    };
    return reader(device, fetcher);
  };
}
const moonraker = http(readMoonraker, 7125, {
  '/printer/objects/query': ({ phase, file, progress }) => ({ result: { status: {
    webhooks: { state: 'ready' },
    print_stats: { state: states('standby', 'printing', 'paused', 'complete', 'error')[phase], filename: file },
    virtual_sdcard: { progress: progress / 100 }, extruder: { temperature: 205 }, heater_bed: { temperature: 60 }
  } } })
});
const octoprint = http((device, fetcher) => readOctoPrint(device, { fetcher }), 5000, {
  '/api/job': ({ phase, file, progress }) => ({
    state: states('Operational', 'Printing', 'Paused', 'Operational', 'Error')[phase],
    job: { file: { display: file } }, progress: { completion: progress }
  }),
  '/api/printer': () => ({ temperature: { tool0: { actual: 205 }, bed: { actual: 60 } } })
});
const prusalink = http((device, fetcher) => readPrusaLink(device, { fetcher }), 8080, {
  '/api/v1/status': ({ phase, progress }) => ({
    printer: { state: states('IDLE', 'PRINTING', 'PAUSED', 'FINISHED', 'ERROR')[phase], temp_nozzle: 205, temp_bed: 60 },
    job: { progress }
  }),
  '/api/v1/job': ({ file }) => ({ file: { display_name: file } })
});
const flashforge = http((device, fetcher) => createFlashforge(fetcher).read(device), 8898, {
  '/detail': ({ phase, progress, file }) => ({ code: 0, detail: {
    status: states('ready', 'printing', 'pause', 'completed', 'error')[phase],
    printProgress: progress / 100, printFileName: file, rightTemp: 205, platTemp: 60
  } })
});

function mqtt() {
  const client = new EventEmitter();
  client.end = () => {};
  client.subscribe = (topics, done) => done(null, [topics].flat().map(() => ({ qos: 0 })));
  return client;
}
function bambu({ phase, progress, file, offline }) {
  const device = machine('mqtts://' + host + ':8883');
  const client = mqtt();
  client.publish = () => {};
  const monitor = createBambuMonitor(() => client);
  try {
    monitor.read(device);
    if (offline) client.emit('close');
    else {
      client.emit('connect');
      client.emit('message', 'device/' + serial + '/report', json({ print: {
        command: 'push_status', gcode_state: states('IDLE', 'RUNNING', 'PAUSE', 'FINISH', 'FAILED')[phase],
        mc_percent: progress, subtask_name: file, nozzle_temper: 205, bed_temper: 60
      } }));
    }
    return monitor.read(device);
  } finally { monitor.close(); }
}
function elegoo({ phase, progress, file, offline }) {
  return readElegoo(machine('mqtt://' + host + ':1883'), {
    fetcher: async () => {
      if (offline) throw new TypeError('simulated-disconnect');
      return Response.json({ system_info: { sn: serial } });
    },
    connectPrinter(origin, { clientId }) {
      const client = mqtt(), root = 'elegoo/' + serial + '/' + clientId;
      client.publish = (topic, body) => {
        if (topic.endsWith('/api_register')) return client.emit('message', root + '_req/register_response', json({ error: 'ok' }));
        const { id, method } = JSON.parse(body);
        if (method !== 1002) throw new Error('unexpected-request');
        client.emit('message', root + '/api_response', json({ id, result: {
          machine_status: { status: states(1, 2, 2, 2, 6)[phase], sub_status: states(0, 2501, 2502, 2077, 0)[phase], progress },
          print_status: { filename: file }, extruder: { temperature: 205 }, heater_bed: { temperature: 60 }
        } }));
      };
      queueMicrotask(() => client.emit('connect'));
      return client;
    }
  });
}
function cc1({ phase, progress, file, offline }) {
  class Socket extends EventTarget {
    constructor() {
      super();
      queueMicrotask(() => this.dispatchEvent(new Event(offline ? 'close' : 'open')));
    }
    send() {
      const Status = { PrintInfo: { Status: states(0, 13, 5, 9, 14)[phase], Progress: progress, Filename: file },
        TempOfNozzle: 205, TempOfHotbed: 60 };
      this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({ Topic: 'sdcp/status/' + serial, Status }) }));
    }
    close() {}
  }
  return readElegooCC1(machine('ws://' + host + ':3030'), { Socket, discoverPrinter: () => serial });
}
async function creality({ phase, progress, file, offline }) {
  const monitor = createCreality({ crealityConnect() {
    const socket = Object.assign(new EventEmitter(), { readyState: 1, send() {}, terminate() {} });
    queueMicrotask(() => offline ? socket.emit('close') : socket.emit('message', JSON.stringify({
      state: states(0, 1, 5, 2, 3)[phase], printProgress: progress, printFileName: file, nozzleTemp: 205, bedTemp: 60
    })));
    return socket;
  } });
  try { return await monitor.read(machine('ws://' + host + ':9999')); }
  finally { monitor.close(); }
}
function xtool({ phase, offline }) {
  class Socket extends EventEmitter {
    constructor() {
      super();
      queueMicrotask(() => {
        if (offline) return this.emit('close');
        this.emit('upgrade', { socket: { getPeerCertificate: () => ({ fingerprint256: 'AA:BB' }) } });
        this.emit('open');
      });
    }
    send(frame) {
      const { transactionId } = JSON.parse(frame.subarray(10));
      const mode = states('Idle', 'WorkPlay', 'WorkPause', 'WorkDone', 'Error')[phase];
      const data = transactionId === 2 ? { sn: serial } : { curMode: { mode } };
      queueMicrotask(() => this.emit('message', json({ type: 'response', code: 0, transactionId, data }), false));
    }
    terminate() {}
  }
  return readXTool(machine('wss://' + host + ':28900'), { Socket });
}
function ray5({ phase, progress, file, offline }) {
  const socket = Object.assign(new EventEmitter(), { write() {}, destroy() {} });
  const monitor = createRay5Monitor({ connectTCP: () => socket });
  const device = machine('tcp://' + host + ':8080');
  try {
    monitor.read(device);
    if (offline) socket.emit('close');
    else {
      socket.emit('connect');
      const state = states('Idle', 'Run', 'Hold:0', 'Idle', 'Alarm')[phase];
      socket.emit('data', Buffer.from('<' + state + '|FS:0,0' + (file ? '|SD:' + progress + ',' + file : '') + '>\n'));
    }
    return monitor.read(device);
  } finally { monitor.close(); }
}

export const readers = Object.freeze({
  bambu, elegoo, 'elegoo-cc1': cc1, creality, prusalink,
  'moonraker-anycubic': moonraker, 'moonraker-qidi': moonraker, 'moonraker-sovol': moonraker,
  flashforge, 'longer-ray5': ray5, 'xtool-m2': xtool, klipper: moonraker, octoprint
});
