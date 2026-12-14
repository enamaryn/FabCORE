import Type from 'typebox';
import { JsonBody, type RouteModule, type Viewer } from '../app.ts';
import { errorResponses } from '../errors.ts';

const Mode = Type.Union([Type.Literal('local'), Type.Literal('hybrid'), Type.Literal('oidc')]);
const Optional = (description: string) => Type.Union([Type.String(), Type.Null()], { description });
export const OidcTest = Type.Object({
  username: Type.String(), role: Type.Union([Type.Literal('admin'), Type.Literal('operator'), Type.Literal('observer'), Type.Null()], { description: 'Rôle donné par les groupes ; `null` : aucun groupe FabCore.' }),
  groups: Type.Array(Type.String()), at: Type.Number(),
  linkedAdmin: Type.Boolean({ description: 'Ce compte Pocket ID est celui associé à l’administrateur.' }),
}, { additionalProperties: false });
export const OidcSettingsView = Type.Object({
  source: Type.Union([Type.Literal('env'), Type.Literal('stored'), Type.Literal('none')], { description: '`env` : variables FABCORE_OIDC_* prioritaires, assistant en lecture seule.' }),
  secure: Type.Boolean({ description: 'FabCore servi en HTTPS : condition de Pocket ID.' }),
  redirectUri: Type.String({ description: 'URL de retour à déclarer dans le client Pocket ID.' }),
  issuer: Optional('URL HTTPS de Pocket ID'), clientId: Optional('Identifiant du client'), secretSet: Type.Boolean(),
  adminGroup: Optional('Groupe administrateur'), operatorGroup: Optional('Groupe opérateur'), observerGroup: Optional('Groupe observateur'),
  active: Type.Boolean({ description: 'Client OIDC valide et prêt.' }), mode: Mode,
  adminLinked: Type.Boolean({ description: 'Un compte Pocket ID est associé à l’administrateur.' }),
  test: Type.Union([OidcTest, Type.Null()]),
}, { additionalProperties: false });
type View = Type.Static<typeof OidcSettingsView>;
type Body = Record<string, unknown>;

export interface OidcSettingsDependencies {
  view(viewer: Viewer): View;
  check(data: Body): Promise<{ status: 'ready' | 'unavailable' }>;
  save(data: Body, viewer: Viewer): Promise<View>;
  mode(data: Body, viewer: Viewer): Promise<View>;
  linkAdmin(data: Body, viewer: Viewer): Promise<View>;
}

/** Assistant Pocket ID (MVP-04.3), administrateur seulement : réglages, vérification, mode de connexion, association. */
export const oidcSettingsRoutes = (dependencies: OidcSettingsDependencies): RouteModule => (app, guards) => {
  const body = { body: JsonBody };
  const json = { onRequest: async (request: Parameters<typeof guards.json>[0]) => { guards.json(request); guards.admin(request); } };
  const tags = ['administration'], security = [{ session: [] }];
  app.get('/api/oidc/settings', {
    schema: { summary: 'Réglages Pocket ID, mode de connexion et dernier essai', tags, security, response: { 200: OidcSettingsView, ...errorResponses(401, 403, 421) } },
  }, async request => dependencies.view(guards.admin(request)));
  app.post<{ Body: Body }>('/api/oidc/settings/check', {
    ...json, schema: { summary: 'Découverte OIDC des réglages saisis, sans les enregistrer', tags, security, ...body,
      response: { 200: Type.Object({ status: Type.Union([Type.Literal('ready'), Type.Literal('unavailable')]) }), ...errorResponses(400, 401, 403, 409, 415, 421, 429) } },
  }, async request => { guards.rate('oidc-check'); return dependencies.check(request.body); });
  app.post<{ Body: Body }>('/api/oidc/settings', {
    ...json, schema: { summary: 'Enregistrer les réglages Pocket ID (secret chiffré)', tags, security, ...body, response: { 200: OidcSettingsView, ...errorResponses(400, 401, 403, 409, 415, 421, 503) } },
  }, async request => dependencies.save(request.body, guards.admin(request)));
  app.post<{ Body: Body }>('/api/oidc/mode', {
    ...json, schema: { summary: 'Mode de connexion : local, hybride ou Pocket ID seul', tags, security, ...body, response: { 200: OidcSettingsView, ...errorResponses(400, 401, 403, 409, 415, 421, 503) } },
  }, async request => dependencies.mode(request.body, guards.admin(request)));
  app.post<{ Body: Body }>('/api/oidc/admin-link', {
    ...json, schema: { summary: 'Associer (ou dissocier) le compte Pocket ID du dernier essai à l’administrateur', tags, security, ...body,
      response: { 200: OidcSettingsView, ...errorResponses(400, 401, 403, 409, 415, 421, 503) } },
  }, async request => dependencies.linkAdmin(request.body, guards.admin(request)));
};
