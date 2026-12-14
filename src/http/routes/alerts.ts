import Type from 'typebox';
import { JsonBody, type RouteModule, type Viewer } from '../app.ts';
import { HttpError, errorResponses } from '../errors.ts';

const Kind = Type.Union([Type.Literal('job-finished'), Type.Literal('job-error'), Type.Literal('machine-offline'), Type.Literal('machine-online')]);
export const AlertEntry = Type.Object({
  id: Type.String(),
  at: Type.String({ description: 'Horodatage ISO 8601 de la détection.' }),
  kind: Kind,
  machineId: Type.String(),
  name: Type.String({ description: 'Nom de la machine au moment de l’alerte.' }),
  file: Type.Union([Type.String(), Type.Null()]),
  issue: Type.Union([Type.String(), Type.Null()], { description: 'Code natif sûr, sinon `null`.' }),
  delivery: Type.Union([Type.Literal('sent'), Type.Literal('failed'), Type.Literal('unrouted')], { description: '`sent` : accepté par au moins un canal ; `failed` : refusé ; `unrouted` : aucun canal configuré.' }),
  channels: Type.Array(Type.Union([Type.Literal('ntfy'), Type.Literal('smtp')])),
  read: Type.Boolean(),
}, { additionalProperties: false });
export const AlertList = Type.Object({ alerts: Type.Array(AlertEntry), unread: Type.Number() }, { additionalProperties: false });

export interface AlertDependencies {
  /** Alertes des machines visibles par la session (opérateur : machines attribuées). */
  list(viewer: Viewer): Type.Static<typeof AlertList>;
  /** Marque lues les alertes jusqu'à `upTo` (par défaut maintenant), pour ce compte seulement. */
  markRead(viewer: Viewer, upTo?: string): Type.Static<typeof AlertList>;
}

/** Centre de notifications (MVP-08.2) : alertes automatiques et marque « lu » par compte. */
export const alertRoutes = (dependencies: AlertDependencies): RouteModule => (app, guards) => {
  app.get('/api/alerts', {
    schema: { summary: 'Alertes automatiques récentes des machines visibles, avec le nombre de non lues', tags: ['notifications'], security: [{ session: [] }],
      response: { 200: AlertList, ...errorResponses(401, 421) } },
  }, async request => dependencies.list(guards.signedIn(request)));
  app.post<{ Body: Record<string, unknown> }>('/api/alerts/read', {
    onRequest: async request => { guards.signedIn(request); guards.json(request); },
    schema: { summary: 'Marquer les alertes comme lues pour ce compte', tags: ['notifications'], security: [{ session: [] }], body: JsonBody,
      response: { 200: AlertList, ...errorResponses(400, 401, 403, 415, 421) } },
  }, async request => {
    const upTo = request.body?.upTo;
    if (upTo !== undefined && (typeof upTo !== 'string' || upTo.length > 40 || Number.isNaN(Date.parse(upTo)))) throw new HttpError(400, 'invalid');
    return dependencies.markRead(guards.signedIn(request), upTo as string | undefined);
  });
};
