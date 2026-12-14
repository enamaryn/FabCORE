import Type from 'typebox';
import type { RouteModule } from '../app.ts';

export const Health = Type.Object({
  status: Type.Union([Type.Literal('ok'), Type.Literal('degraded')]),
  checks: Type.Object({
    storage: Type.Union([Type.Literal('ok'), Type.Literal('unavailable')], { description: 'state.json ou PostgreSQL lisible et accessible.' }),
  }, { additionalProperties: false }),
  uptimeSeconds: Type.Integer({ minimum: 0 }),
}, { additionalProperties: false, description: 'Santé du serveur : aucune donnée, version ni secret.' });
export type Health = Type.Static<typeof Health>;

export interface HealthDependencies {
  /** Rejette si le stockage ne répond pas. */
  storage(): Promise<void>;
  uptimeSeconds(): number;
}

const STORAGE_TIMEOUT_MS = 3_000;

/**
 * MVP-03.5 · santé pour un reverse proxy, une supervision, systemd ou `fabcore update` : publique, sans session,
 * servie aussi en local quel que soit l'hôte (exception au 421, voir app.ts). 200 si tout va bien, sinon 503.
 */
export const healthRoutes = (dependencies: HealthDependencies): RouteModule => app => {
  app.get('/api/health', {
    exposeHeadRoute: true,
    schema: {
      summary: 'Santé du serveur et du stockage',
      tags: ['administration'],
      response: { 200: Health, 503: Health },
    },
  }, async (_request, reply): Promise<Health> => {
    void reply.header('Cache-Control', 'no-store');
    let timer: NodeJS.Timeout | undefined;
    const storage = await Promise.race([
      dependencies.storage().then(() => 'ok' as const),
      new Promise<'unavailable'>(resolve => { timer = setTimeout(() => resolve('unavailable'), STORAGE_TIMEOUT_MS); }),
    ]).catch(() => 'unavailable' as const).finally(() => clearTimeout(timer));
    if (storage !== 'ok') void reply.code(503);
    return { status: storage === 'ok' ? 'ok' : 'degraded', checks: { storage }, uptimeSeconds: Math.max(0, Math.floor(dependencies.uptimeSeconds())) };
  });
};
