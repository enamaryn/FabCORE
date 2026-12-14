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
  delivery: Type.Union([Type.Literal('sent'), Type.Literal('failed'), Type.Literal('unrouted'), Type.Literal('muted')], { description: '`sent` : accepté par au moins un canal ; `failed` : refusé ; `unrouted` : aucun canal configuré ; `muted` : exclu par les réglages d’envoi.' }),
  channels: Type.Array(Type.Union([Type.Literal('ntfy'), Type.Literal('smtp')])),
  read: Type.Boolean(),
}, { additionalProperties: false });
export const AlertFilter = Type.Object({
  kinds: Type.Array(Kind, { maxItems: 4, description: 'Types retenus.' }),
  muted: Type.Array(Type.String({ maxLength: 64 }), { maxItems: 500, description: 'Machines coupées.' }),
}, { additionalProperties: false });
export const AlertRouting = Type.Object({ ntfy: AlertFilter, smtp: AlertFilter }, { additionalProperties: false });
export const AlertList = Type.Object({ alerts: Type.Array(AlertEntry), unread: Type.Number(), preferences: AlertFilter }, { additionalProperties: false });

export interface AlertDependencies {
  /** Alertes des machines visibles par la session (opérateur : machines attribuées). */
  list(viewer: Viewer): Type.Static<typeof AlertList>;
  /** Marque lues les alertes jusqu'à `upTo` (par défaut maintenant), pour ce compte seulement. */
  markRead(viewer: Viewer, upTo?: string): Type.Static<typeof AlertList>;
  /** MVP-08.3 : types affichés et machines coupées pour ce compte (machines visibles seulement). */
  setPreferences(viewer: Viewer, filter: Type.Static<typeof AlertFilter>): Type.Static<typeof AlertList>;
  /** MVP-08.3 : ce que chaque canal envoie, réglé par l'administrateur. */
  routing(): Type.Static<typeof AlertRouting>;
  setRouting(routing: Type.Static<typeof AlertRouting>): Type.Static<typeof AlertRouting>;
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
  app.post<{ Body: Type.Static<typeof AlertFilter> }>('/api/alerts/preferences', {
    onRequest: async request => { guards.signedIn(request); guards.json(request); },
    schema: { summary: 'Choisir les alertes affichées pour ce compte (types, machines coupées)', tags: ['notifications'], security: [{ session: [] }], body: AlertFilter,
      response: { 200: AlertList, ...errorResponses(400, 401, 403, 415, 421, 503) } },
  }, async request => dependencies.setPreferences(guards.signedIn(request), request.body));
  app.get('/api/alerts/routing', {
    schema: { summary: 'Alertes envoyées par ntfy et par e-mail (types, machines coupées)', tags: ['notifications'], security: [{ session: [] }],
      response: { 200: AlertRouting, ...errorResponses(401, 403, 421) } },
  }, async request => { guards.admin(request); return dependencies.routing(); });
  app.post<{ Body: Type.Static<typeof AlertRouting> }>('/api/alerts/routing', {
    onRequest: async request => { guards.admin(request); guards.json(request); },
    schema: { summary: 'Régler les alertes envoyées par ntfy et par e-mail', tags: ['notifications'], security: [{ session: [] }], body: AlertRouting,
      response: { 200: AlertRouting, ...errorResponses(400, 401, 403, 415, 421, 503) } },
  }, async request => dependencies.setRouting(request.body));
};
