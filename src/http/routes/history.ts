import Type from 'typebox';
import type { RouteModule, Viewer } from '../app.ts';
import { HttpError, errorResponses } from '../errors.ts';

const Outcome = Type.Union([Type.Literal('running'), Type.Literal('finished'), Type.Literal('failed'), Type.Literal('cancelled'), Type.Literal('interrupted')]);
const EventKind = Type.Union([Type.Literal('status'), Type.Literal('alert'), Type.Literal('command')]);
const AlertKind = Type.Union([Type.Literal('job-finished'), Type.Literal('job-error'), Type.Literal('machine-offline'), Type.Literal('machine-online'), Type.Literal('temperature-abnormal'), Type.Literal('intervention-required')]);
export const HistoryJob = Type.Object({
  type: Type.Literal('job'),
  id: Type.String(),
  at: Type.String({ description: 'Fin, ou début pour une fabrication en cours (clé de tri).' }),
  machineId: Type.String(),
  name: Type.String({ description: 'Nom de la machine au moment de la fabrication.' }),
  file: Type.Union([Type.String(), Type.Null()]),
  startedAt: Type.String(),
  endedAt: Type.Union([Type.String(), Type.Null()]),
  durationS: Type.Union([Type.Number(), Type.Null()], { description: 'Durée en secondes, pauses comprises.' }),
  outcome: Outcome,
  progress: Type.Union([Type.Number(), Type.Null()], { description: 'Dernière progression connue (0–100).' }),
  approximate: Type.Optional(Type.Boolean({ description: 'Déjà en cours quand FabCore l’a vue : début approximatif.' })),
}, { additionalProperties: false });
export const HistoryEvent = Type.Object({
  type: Type.Literal('event'),
  id: Type.String(),
  at: Type.String(),
  machineId: Type.String(),
  name: Type.String(),
  kind: EventKind,
  status: Type.Optional(Type.String()),
  from: Type.Optional(Type.String()),
  alert: Type.Optional(AlertKind),
  command: Type.Optional(Type.String({ description: 'Commande acceptée : pause, reprise, arrêt, lancement, urgence…' })),
  actor: Type.Optional(Type.String()),
  file: Type.Optional(Type.Union([Type.String(), Type.Null()])),
}, { additionalProperties: false });
export const HistoryPage = Type.Object({
  entries: Type.Array(Type.Union([HistoryJob, HistoryEvent])),
  storage: Type.Union([Type.Literal('file'), Type.Literal('memory'), Type.Literal('unavailable')], { description: '`unavailable` : dernière écriture du fichier échouée.' }),
}, { additionalProperties: false });
const Instant = Type.String({ maxLength: 40, pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}' });
const Query = Type.Object({
  type: Type.Optional(Type.Union([Type.Literal('job'), Type.Literal('event')])),
  machine: Type.Optional(Type.String({ maxLength: 64 })),
  from: Type.Optional(Instant),
  to: Type.Optional(Instant),
  before: Type.Optional(Instant),
  outcome: Type.Optional(Outcome),
  kind: Type.Optional(EventKind),
  text: Type.Optional(Type.String({ maxLength: 80 })),
  limit: Type.Optional(Type.String({ pattern: '^[0-9]{1,3}$' })),
}, { additionalProperties: false });

export type HistoryRead = Omit<Type.Static<typeof Query>, 'limit'> & { limit?: number };
export interface HistoryDependencies {
  /** Entrées des machines visibles par la session (opérateur : machines attribuées). */
  read(viewer: Viewer, query: HistoryRead): Type.Static<typeof HistoryPage>;
}

/** Historique persistant des fabrications et événements (MVP-09.1), filtré selon les droits du compte. */
export const historyRoutes = (dependencies: HistoryDependencies): RouteModule => (app, guards) => {
  app.get<{ Querystring: Type.Static<typeof Query> }>('/api/history', {
    config: { query: true },
    schema: {
      summary: 'Historique des fabrications et événements des machines visibles (plus récent d’abord)',
      tags: ['machines'], security: [{ session: [] }], querystring: Query,
      response: { 200: HistoryPage, ...errorResponses(400, 401, 421) },
    },
  }, async request => {
    const viewer = guards.signedIn(request);
    const { limit, ...rest } = request.query;
    for (const key of ['from', 'to', 'before'] as const) if (rest[key] !== undefined && !Number.isFinite(Date.parse(rest[key]))) throw new HttpError(400, 'invalid');
    if (limit !== undefined && Number(limit) < 1) throw new HttpError(400, 'invalid');
    return dependencies.read(viewer, { ...rest, ...(limit ? { limit: Number(limit) } : {}) });
  });
};
