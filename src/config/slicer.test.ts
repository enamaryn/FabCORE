import test from 'node:test';
import assert from 'node:assert/strict';
import { loadSlicerConfig } from './slicer.ts';

test('configuration du slicer : désactivé par défaut, chemins absolus, bornes', () => {
  assert.equal(loadSlicerConfig({}), null);
  assert.deepEqual(loadSlicerConfig({ FABCORE_SLICER_COMMAND: '/opt/orcaslicer/AppRun', FABCORE_SLICER_PROFILES: '/opt/orcaslicer-profiles' }),
    { command: '/opt/orcaslicer/AppRun', profiles: '/opt/orcaslicer-profiles', memoryLimitMb: 1024, timeoutMs: 600_000 });
  assert.deepEqual(loadSlicerConfig({ FABCORE_SLICER_COMMAND: '/a', FABCORE_SLICER_PROFILES: '/b', FABCORE_SLICER_MEMORY_MB: '1536', FABCORE_SLICER_TIMEOUT_S: '120' }),
    { command: '/a', profiles: '/b', memoryLimitMb: 1536, timeoutMs: 120_000 });
  for (const [env, variable] of [
    [{ FABCORE_SLICER_COMMAND: '/a' }, 'FABCORE_SLICER_PROFILES'],
    [{ FABCORE_SLICER_COMMAND: 'orca-slicer', FABCORE_SLICER_PROFILES: '/b' }, 'FABCORE_SLICER_COMMAND'],
    [{ FABCORE_SLICER_COMMAND: '/a', FABCORE_SLICER_PROFILES: '/b', FABCORE_SLICER_MEMORY_MB: '100' }, 'FABCORE_SLICER_MEMORY_MB'],
    [{ FABCORE_SLICER_COMMAND: '/a', FABCORE_SLICER_PROFILES: '/b', FABCORE_SLICER_TIMEOUT_S: '10m' }, 'FABCORE_SLICER_TIMEOUT_S'],
  ] as const) assert.throws(() => loadSlicerConfig(env), (error: Error & { variable?: string }) => error.message === 'config-invalid' && error.variable === variable);
});
