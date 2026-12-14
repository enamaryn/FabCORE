import Type from 'typebox';
import type { RouteModule } from '../app.ts';
import { HttpError, errorResponses } from '../errors.ts';

const Outcome = Type.Union([Type.Literal('ok'), Type.Literal('refused'), Type.Literal('failed')]);
export const AuditEntry = Type.Object({
  at: Type.String({ description: 'Horodatage ISO 8601.' }),
  actor: Type.Union([Type.String(), Type.Null()], { description: 'Compte à l’origine ; `null` sans session (connexion, invitation).' }),
  role: Type.Union([Type.String(), Type.Null()]),
  action: Type.String({ description: 'Méthode et route, par exemple `POST /api/machines/:id/command`.' }),
  status: Type.Number(),
  outcome: Outcome,
  subject: Type.Optional(Type.String({ description: 'Compte visé (connexion, invitation, droits).' })),
  machine: Type.Optional(Type.String()),
  detail: Type.Optional(Type.String({ description: 'Précision bornée (type de commande, fichier…), jamais de mot de passe ni de secret.' })),
  requestId: Type.Optional(Type.String()),
}, { additionalProperties: false });
export const AuditPage = Type.Object({
  entries: Type.Array(AuditEntry),
  storage: Type.Union([Type.Literal('file'), Type.Literal('memory'), Type.Literal('unavailable')], { description: '`unavailable` : dernière écriture du fichier échouée, entrées récentes gardées en mémoire.' }),
}, { additionalProperties: false });
const Query = Type.Object({
  limit: Type.Optional(Type.String({ pattern: '^[0-9]{1,4}$' })),
  actor: Type.Optional(Type.String({ maxLength: 128 })),
  machine: Type.Optional(Type.String({ maxLength: 64 })),
  outcome: Type.Optional(Outcome),
  text: Type.Optional(Type.String({ maxLength: 80 })),
}, { additionalProperties: false });

type Read = { limit?: number; actor?: string; machine?: string; outcome?: 'ok' | 'refused' | 'failed'; text?: string };
export interface AuditDependencies {
  read(query: Read): Type.Static<typeof AuditPage>;
}

/** Journal d'audit des opérations sensibles (MVP-04.5), réservé aux administrateurs. */
export const auditRoutes = (dependencies: AuditDependencies): RouteModule => (app, guards) => {
  app.get<{ Querystring: Type.Static<typeof Query> }>('/api/audit', {
    config: { query: true },
    schema: {
      summary: 'Journal d’audit : connexions, comptes, droits, réglages, commandes et fichiers (plus récent d’abord)',
      tags: ['administration'], security: [{ session: [] }], querystring: Query,
      response: { 200: AuditPage, ...errorResponses(400, 401, 403, 421) },
    },
  }, async request => {
    guards.admin(request);
    const { limit, actor, machine, outcome, text } = request.query;
    if (limit !== undefined && Number(limit) < 1) throw new HttpError(400, 'invalid');
    return dependencies.read({
      ...(limit ? { limit: Number(limit) } : {}), ...(actor ? { actor } : {}), ...(machine ? { machine } : {}),
      ...(outcome ? { outcome } : {}), ...(text ? { text } : {}),
    });
  });
};
