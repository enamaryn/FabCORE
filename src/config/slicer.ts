// MVP-13b.3 · configuration du slicer local facultatif (désactivé par défaut). Sources : environnement, puis fichier
// `FABCORE_CONFIG`, comme la base de données. Sans `FABCORE_SLICER_COMMAND`, le tranchage n'est pas installé.
import { ConfigError, readConfigFile } from './database.ts';

export interface SlicerConfig {
  /** Exécutable OrcaSlicer (`AppRun` de l'application extraite). */
  command: string;
  /** Profils système JSON de la même version (`resources/profiles` de l'étiquette OrcaSlicer). */
  profiles: string;
  memoryLimitMb: number;
  timeoutMs: number;
}

const keys = { command: 'FABCORE_SLICER_COMMAND', profiles: 'FABCORE_SLICER_PROFILES', memory: 'FABCORE_SLICER_MEMORY_MB', timeout: 'FABCORE_SLICER_TIMEOUT_S' } as const;

/** Configuration du slicer, ou `null` si le module n'est pas installé. Chemins absolus obligatoires. */
export function loadSlicerConfig(env: NodeJS.ProcessEnv = process.env): SlicerConfig | null {
  const file = env.FABCORE_CONFIG ? readConfigFile(env.FABCORE_CONFIG) : {};
  const value = (name: string) => env[name] || file[name] || undefined;
  const command = value(keys.command);
  if (!command) return null;
  const path = (name: string, raw: string | undefined) => {
    if (!raw || !raw.startsWith('/') || raw.length > 4096 || /[\0\r\n]/.test(raw)) throw new ConfigError('config-invalid', name);
    return raw;
  };
  const integer = (name: string, fallback: number, min: number, max: number) => {
    const raw = value(name);
    if (raw === undefined) return fallback;
    const number = /^\d+$/.test(raw) ? Number(raw) : NaN;
    if (!(number >= min && number <= max)) throw new ConfigError('config-invalid', name);
    return number;
  };
  return {
    command: path(keys.command, command),
    profiles: path(keys.profiles, value(keys.profiles)),
    memoryLimitMb: integer(keys.memory, 1024, 256, 65_536),
    timeoutMs: integer(keys.timeout, 600, 30, 7_200) * 1000,
  };
}
