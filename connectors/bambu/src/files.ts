import type { P2SMapping } from './ams.ts';
import { Client } from 'basic-ftp';
import { PassThrough, Readable } from 'node:stream';
import { checkServerIdentity, type PeerCertificate } from 'node:tls';
import type { MachineFile } from '../../../packages/connector-sdk/src/index.ts';
import type { P2SConnection, P2SFilePorts } from './types.ts';

type Send = (machine: P2SConnection, command: string, params: Record<string, unknown>) => Promise<boolean>;
type MakeClient = () => Client;

/** Fichiers P2S en FTPS implicite (port 990) ; le lancement passe par la session MQTT existante. */
export function createP2SFiles(send: Send, { ca, productionPath }: P2SFilePorts, makeClient: MakeClient = () => new Client(15000, { allowSeparateTransferHost: false })) {
  const valid = (path: string) => productionPath(path) && /^(?:cache\/)?[^/]+$/.test(path) && !/[\r\n\\]/.test(path);
  async function access(machine: P2SConnection) {
    const client = makeClient();
    try {
      await client.access({ host: new URL(machine.origin).hostname, port: 990, user: 'bblp', password: machine.accessCode,
        secure: 'implicit', secureOptions: { ca, rejectUnauthorized: true, minVersion: 'TLSv1.2', maxVersion: 'TLSv1.2',
          checkServerIdentity: (_host: string, certificate: PeerCertificate) => checkServerIdentity(machine.serial, certificate) } });
      return client;
    } catch (error) { client.close(); throw error; }
  }
  return {
    async list(machine: P2SConnection): Promise<MachineFile[]> {
      const client = await access(machine);
      try {
        const entries: MachineFile[] = [];
        for (const directory of ['/', '/cache']) {
          let files;
          try { files = await client.list(directory); } catch (error) { if (directory === '/') throw error; else continue; }
          for (const file of files) {
            const path = (directory === '/' ? '' : 'cache/') + file.name;
            if (file.isFile && !file.name.includes('/') && valid(path)) entries.push({ path, size: file.size, modified: file.modifiedAt?.getTime() ?? null, storage: directory === '/' ? 'machine' : 'cache' });
          }
        }
        return entries;
      } finally { client.close(); }
    },
    async download(machine: P2SConnection, path: string, signal?: AbortSignal) {
      if (!valid(path)) throw new Error('invalid-file');
      if (signal?.aborted) return new Response(null, { status: 499 });
      const client = await access(machine);
      const stream = new PassThrough();
      const abort = () => { client.close(); stream.destroy(new Error('download-aborted')); };
      if (signal?.aborted) { client.close(); return new Response(null, { status: 499 }); }
      signal?.addEventListener('abort', abort, { once: true });
      stream.once('close', () => { if (!stream.readableEnded) client.close(); });
      void client.downloadTo(stream, '/' + path).catch((error: unknown) => stream.destroy(error as Error)).finally(() => {
        signal?.removeEventListener('abort', abort); client.close();
      });
      return new Response(Readable.toWeb(stream) as ReadableStream);
    },
    async upload(machine: P2SConnection, name: string, source: Readable, size: number) {
      if (!valid(name) || name.includes('/') || !Number.isSafeInteger(size) || size < 1) throw new Error('invalid-file');
      const client = await access(machine);
      try {
        await client.uploadFrom(source, '/' + name);
        const stored = (await client.list('/')).find(entry => entry.isFile && entry.name === name);
        if (!stored || stored.size !== size) throw new Error('upload-unknown');
        return name;
      }
      finally { client.close(); }
    },
    start(machine: P2SConnection, path: string, plate?: string, mapping?: P2SMapping) {
      if (!valid(path) || /\.3mf$/i.test(path) !== Boolean(plate) || (plate && !/^Metadata\/plate_\d+\.gcode$/.test(plate)) || (mapping && !plate)) return Promise.resolve(false);
      if (plate) return send(machine, 'project_file', { param: plate, url: 'ftp:///' + path, project_id: '0', profile_id: '0',
        task_id: '0', subtask_id: '0', subtask_name: path, bed_type: 'auto', bed_levelling: true,
        flow_cali: true, vibration_cali: true, layer_inspect: false, timelapse: false, use_ams: Boolean(mapping), ...mapping });
      return send(machine, 'gcode_file', { param: '/' + path });
    },
  };
}
