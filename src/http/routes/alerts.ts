import Type from 'typebox';
import { JsonBody, type RouteModule, type Viewer } from '../app.ts';
import { HttpError, errorResponses } from '../errors.ts';

const Kind = Type.Union([Type.Literal('job-finished'), Type.Literal('job-error'), Type.Literal('machine-offline'), Type.Literal('machine-online'), Type.Literal('temperature-abnormal'), Type.Literal('intervention-required')]);
export const AlertEntry = Type.Object({
  id: Type.String(),
  at: Type.String({ description: 'Horodatage ISO 8601 de la détection.' }),
  kind: Kind,
  machineId: Type.String(),
  name: Type.String({ description: 'Nom de la machine au moment de l’alerte.' }),
  file: Type.Union([Type.String(), Type.Null()]),
  issue: Type.Union([Type.String(), Type.Null()], { description: 'Code natif sûr, sinon `null`.' }),
  delivery: Type.Union([Type.Literal('sent'), Type.Literal('failed'), Type.Literal('unrouted'), Type.Literal('muted')], { description: '`sent` : accepté par au moins un canal ; `failed` : refusé ; `unrouted` : aucun canal configuré ; `muted` : exclu par les réglages d’envoi.' }),
  channels: Type.Array(Type.Union([Type.Literal('ntfy'), Type.Literal('smtp'), Type.Literal('push')]), { description: 'Canaux ayant accepté l’alerte ; `push` : au moins un appareil (MVP-08.4).' }),
  read: Type.Boolean(),
}, { additionalProperties: false });
export const AlertFilter = Type.Object({
  kinds: Type.Array(Kind, { maxItems: 6, description: 'Types retenus.' }),
  muted: Type.Array(Type.String({ maxLength: 64 }), { maxItems: 500, description: 'Machines coupées.' }),
}, { additionalProperties: false });
export const AlertRouting = Type.Object({ ntfy: AlertFilter, smtp: AlertFilter }, { additionalProperties: false });
export const AlertList = Type.Object({ alerts: Type.Array(AlertEntry), unread: Type.Number(), preferences: AlertFilter }, { additionalProperties: false });
export const PushStatus = Type.Object({
  publicKey: Type.String({ description: 'Clé publique VAPID (base64url) à passer au navigateur.' }),
  devices: Type.Array(Type.Object({ id: Type.String(), service: Type.String({ description: 'Service de notification du navigateur.' }), createdAt: Type.String() }, { additionalProperties: false })),
}, { additionalProperties: false });
const PushSubscription = Type.Object({
  endpoint: Type.String({ maxLength: 1024 }),
  keys: Type.Object({ p256dh: Type.String({ maxLength: 200 }), auth: Type.String({ maxLength: 100 }) }),
  expirationTime: Type.Optional(Type.Union([Type.Number(), Type.Null()])),
});
const PushRemoval = Type.Object({ endpoint: Type.Optional(Type.String({ maxLength: 1024 })), id: Type.Optional(Type.String({ maxLength: 64 })) }, { additionalProperties: false });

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
  /** MVP-08.4 : appareils du compte abonnés aux notifications Web Push. */
  push: {
    status(viewer: Viewer): Type.Static<typeof PushStatus>;
    subscribe(viewer: Viewer, subscription: Type.Static<typeof PushSubscription>): Type.Static<typeof PushStatus>;
    unsubscribe(viewer: Viewer, removal: Type.Static<typeof PushRemoval>): Type.Static<typeof PushStatus>;
    test(viewer: Viewer): Promise<{ sent: number; failed: number }>;
  };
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
  app.get('/api/push', {
    schema: { summary: 'Clé VAPID et appareils de ce compte abonnés aux notifications push', tags: ['notifications'], security: [{ session: [] }],
      response: { 200: PushStatus, ...errorResponses(401, 421) } },
  }, async request => dependencies.push.status(guards.signedIn(request)));
  app.post<{ Body: Type.Static<typeof PushSubscription> }>('/api/push/subscribe', {
    onRequest: async request => { guards.signedIn(request); guards.json(request); },
    schema: { summary: 'Abonner cet appareil aux notifications push (service de notification d’un navigateur seulement)', tags: ['notifications'], security: [{ session: [] }], body: PushSubscription,
      response: { 200: PushStatus, ...errorResponses(400, 401, 403, 415, 421, 503) } },
  }, async request => dependencies.push.subscribe(guards.signedIn(request), request.body));
  app.post<{ Body: Type.Static<typeof PushRemoval> }>('/api/push/unsubscribe', {
    onRequest: async request => { guards.signedIn(request); guards.json(request); },
    schema: { summary: 'Retirer un appareil de ce compte', tags: ['notifications'], security: [{ session: [] }], body: PushRemoval,
      response: { 200: PushStatus, ...errorResponses(400, 401, 403, 415, 421, 503) } },
  }, async request => dependencies.push.unsubscribe(guards.signedIn(request), request.body));
  app.post('/api/push/test', {
    onRequest: async request => { guards.signedIn(request); guards.json(request); },
    schema: { summary: 'Envoyer une notification d’essai aux appareils de ce compte', tags: ['notifications'], security: [{ session: [] }], body: JsonBody,
      response: { 200: Type.Object({ sent: Type.Number(), failed: Type.Number() }, { additionalProperties: false }), ...errorResponses(401, 403, 415, 421) } },
  }, async request => dependencies.push.test(guards.signedIn(request)));
};
