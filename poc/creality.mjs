import { createCrealityMonitor } from '../connectors/creality/src/index.ts';
import { privateIPv4 } from './connector-http.mjs';
import { streamCamera } from './camera.mjs';

export function createCreality({ crealityConnect, openCamera }) {
  const monitor = createCrealityMonitor({ privateIPv4, connect: crealityConnect });
  return { ...monitor, async camera(machine, output, signal, frame) {
    const host = monitor.host(machine);
    if (!host || (await monitor.read(machine)).status === 'offline' || signal.aborted) return 'no-stream';
    const url = new URL('http://' + host + ':8080/?action=stream');
    if (!(await streamCamera(url, output, signal, openCamera, frame))) return 'invalid-stream';
  } };
}
