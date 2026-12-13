import { get } from 'node:http';
import { pipeline } from 'node:stream/promises';
import { MIMEType } from 'node:util';
import { observeImages } from './diagnostics.mjs';
import { safeErrorCode } from './machine-logs.mjs';
import { privateIPv4 } from './connector-http.mjs';

class CameraReadError extends Error {}
class CameraResponseError extends Error {
  constructor(status, outcome) {
    super('camera-response');
    this.status = status;
    this.outcome = outcome;
  }
}

export function cameraInterruptedDetails(error, beforeFirstFrame) {
  if (error instanceof CameraResponseError) return {
    phase: 'http-response', status: error.status, outcome: error.outcome, beforeFirstFrame,
  };
  return {
    phase: error instanceof CameraReadError ? 'reading' : 'opening',
    causeCode: safeErrorCode(error),
    beforeFirstFrame,
  };
}

function mjpegType(header) {
  try {
    const type = new MIMEType(header);
    const boundary = type.params.get('boundary');
    if (type.essence === 'multipart/x-mixed-replace' && /^[-A-Za-z0-9_.]{1,70}$/.test(boundary ?? '')) {
      // Forward only the validated framing parameter, also used by late viewers.
      return 'multipart/x-mixed-replace; boundary=' + boundary;
    }
  } catch { /* Missing or malformed Content-Type: never relay an arbitrary response. */ }
  return null;
}

const ports = new Map([['elegoo-cc1', 3031], ['elegoo', 8080]]);

export function cameraURL(machine) {
  const port = ports.get(machine.kind);
  const host = new URL(machine.origin).hostname;
  return port && privateIPv4(host) ? new URL(`http://${host}:${port}/video`) : null;
}

function openCamera(url, signal) {
  return new Promise((resolve, reject) => {
    const request = get(url, { signal }, (response) => {
      clearTimeout(connectTimeout);
      resolve(response);
    });
    const connectTimeout = setTimeout(() => request.destroy(Object.assign(new Error('Camera connection timeout'), { code: 'ETIMEDOUT' })), 4000);
    request.setTimeout(12000, () => request.destroy(Object.assign(new Error('Camera idle timeout'), { code: 'ETIMEDOUT' })));
    request.on('error', (error) => {
      clearTimeout(connectTimeout);
      reject(error);
    });
  });
}

export async function streamCamera(url, res, signal, open = openCamera, onFrame = () => {}) {
  const upstream = await open(url, signal);
  const type = mjpegType(upstream.headers['content-type'] ?? '');
  if (upstream.statusCode !== 200 || !type) {
    upstream.destroy();
    throw new CameraResponseError(upstream.statusCode, upstream.statusCode !== 200 ? 'camera-http-status' : 'camera-content-type');
  }
  res.writeHead(200, {
    'Content-Type': type,
    'X-Accel-Buffering': 'no',
    'Cross-Origin-Resource-Policy': 'same-origin'
  });
  try {
    await pipeline(upstream, (stream) => observeImages(stream, onFrame), res, { signal });
  } catch (cause) {
    throw new CameraReadError('camera-interrupted', { cause });
  }
  return true;
}
