import { EventEmitter } from 'node:events';
import { connectorDefinition } from '../../poc/connectors.mjs';
import { connectorConformance } from './connector-conformance.ts';

const machines = [
  { id: '36a014dd-55f8-44e1-b361-58ccead03e80', origin: 'ws://192.168.1.31:9999' },
  { id: '37a014dd-55f8-44e1-b361-58ccead03e81', origin: 'ws://192.168.1.32:9999' },
] as const;
connectorConformance({
  kind: 'creality', definition: connectorDefinition('creality') as never,
  input: { valid: { host: '192.168.1.31' }, invalid: [{}, { host: '8.8.8.8' }, { host: 'localhost' }, { host: '192.168.1.31:80' }] },
  machines, secrets: [],
  harness() {
    const received = new Map<string, string[]>(), lost = new Set<string>(), unreachable = new Set<string>();
    let connections = 0;
    function crealityConnect(url: string) {
      connections++;
      const origin = url.slice(0, -1);
      const socket = Object.assign(new EventEmitter(), {
        readyState: 1, terminate() { socket.emit('close'); },
        send(text: string) {
          const message = JSON.parse(text);
          if (message.method !== 'set') return;
          const action = message.params.stop ? 'stop' : message.params.pause ? 'pause' : 'resume';
          received.set(origin, [...received.get(origin) ?? [], action]);
          if (lost.delete(origin)) socket.emit('close');
          else socket.emit('message', JSON.stringify({ state: action === 'stop' ? 4 : action === 'pause' ? 5 : 1 }));
        },
      });
      queueMicrotask(() => unreachable.has(origin) ? socket.emit('close') : socket.emit('message', '{"state":1,"bedTemp":60}'));
      return socket;
    }
    return {
      options: { crealityConnect },
      unreachable: machine => unreachable.add(String(machine.origin)),
      loseNextResponse: machine => lost.add(String(machine.origin)),
      received: machine => received.get(String(machine.origin)) ?? [],
      connections: () => connections,
    };
  },
});
