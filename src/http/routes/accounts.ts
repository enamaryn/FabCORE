import Type from 'typebox';
import { JsonBody, type RouteModule, type Viewer } from '../app.ts';
import { HttpError, errorResponses } from '../errors.ts';

export const Credentials = Type.Object({
  username: Type.Optional(Type.String({ maxLength: 40 })),
  password: Type.Optional(Type.String({ maxLength: 128 })),
}, { additionalProperties: true });
export const SignedIn = Type.Object({
  authenticated: Type.Literal(true),
  username: Type.String(),
  role: Type.Union([Type.Literal('admin'), Type.Literal('operator'), Type.Literal('observer')]),
}, { additionalProperties: false });
export const SignedOut = Type.Object({ authenticated: Type.Literal(false) }, { additionalProperties: false });
export const Observer = Type.Object({ username: Type.String() }, { additionalProperties: false });
export const CommandKind = Type.Union([Type.Literal('job'), Type.Literal('start'), Type.Literal('controls'), Type.Literal('files')]);
export const UserAccess = Type.Object({
  username: Type.String(),
  role: Type.Union([Type.Literal('operator'), Type.Literal('observer'), Type.Null()], { description: 'Rôle du compte local ; `null` : compte Pocket ID, rôle donné par son groupe.' }),
  local: Type.Boolean(),
  machines: Type.Array(Type.String(), { description: 'Machines attribuées une à une (opérateur).' }),
  groups: Type.Array(Type.String(), { description: 'Groupes de machines attribués (MVP-04.2).' }),
  commands: Type.Array(CommandKind, { description: 'Types de commande permis (MVP-04.2) ; l’arrêt d’urgence reste toujours permis.' }),
}, { additionalProperties: false });
export const MachineGroup = Type.Object({ id: Type.String(), name: Type.String(), machines: Type.Array(Type.String()) }, { additionalProperties: false });

type Body = Record<string, unknown>;
interface Granted { body: Type.Static<typeof SignedIn>; cookie: string }

export interface AccountDependencies {
  installed(): boolean;
  /** Création de l'administrateur avec le jeton d'activation à usage unique. */
  enrollment(viewer: Viewer, data: Body): Promise<{ active: boolean; remaining?: number; oidc?: true; recoveryCodes?: string[] } | { uri: string; expires: number }>;
  checkSetup(data: Body): Promise<{ totp?: boolean; requiresOidc?: boolean; oidc: 'disabled' | 'ready' | 'observer' | 'unavailable' }>;
  setup(data: Body): Promise<Granted | { body: Type.Static<typeof SignedOut>; cookie: string }>;
  login(data: Body, activeSession: string | null): Promise<Granted>;
  logout(activeSession: string | null): { body: Type.Static<typeof SignedOut>; cookie: string };
  addObserver(data: Body): Promise<Type.Static<typeof Observer>>;
  users(): { users: Type.Static<typeof UserAccess>[] };
  setAccess(data: Body): Promise<Type.Static<typeof UserAccess>>;
  groups(): { groups: Type.Static<typeof MachineGroup>[] };
  saveGroup(data: Body): Promise<Type.Static<typeof MachineGroup>>;
  deleteGroup(data: Body): Promise<{ deleted: true }>;
}

/**
 * Comptes et sessions. L'ordre des contrôles reproduit le POC et précède la lecture du corps :
 * origine, type de contenu, droits ou installation, limite de tentatives, puis corps JSON.
 */
export const accountRoutes = (dependencies: AccountDependencies): RouteModule => (app, guards) => {
  const body = { body: JsonBody };
  app.post<{ Body: Body }>('/api/account/totp', {
    onRequest: async request => {
      guards.json(request);
      guards.signedIn(request);
    },
    schema: { summary: 'Activer, remplacer ou désactiver TOTP et régénérer ses codes de récupération', tags: ['session'], security: [{ session: [] }], ...body,
      response: { 200: Type.Union([Type.Object({ active: Type.Boolean(), remaining: Type.Optional(Type.Integer({ minimum: 0 })),
        oidc: Type.Optional(Type.Literal(true, { description: 'Compte lié à Pocket ID : sans 2FA, le mot de passe seul est refusé.' })),
        recoveryCodes: Type.Optional(Type.Array(Type.String(), { description: 'Codes de récupération à usage unique, renvoyés une seule fois (confirm, codes).' })) }),
      Type.Object({ uri: Type.String(), expires: Type.Number() })]),
        ...errorResponses(400, 401, 403, 409, 410, 415, 421, 429, 503) } },
  }, async request => dependencies.enrollment(guards.signedIn(request), request.body));
  app.post<{ Body: Body }>('/api/setup/check', {
    onRequest: async request => {
      guards.json(request);
      if (dependencies.installed()) throw new HttpError(409, 'installed');
      guards.rate('/api/setup/check');
    },
    schema: { summary: 'Vérifier le jeton et la découverte OIDC sans activer FabCore', tags: ['session'], ...body,
      response: { 200: Type.Object({
        totp: Type.Optional(Type.Boolean()), requiresOidc: Type.Optional(Type.Boolean()),
        oidc: Type.Union(['disabled', 'ready', 'observer', 'unavailable'].map(value => Type.Literal(value))) }),
        ...errorResponses(400, 403, 409, 410, 415, 421, 429) } },
  }, async request => dependencies.checkSetup(request.body));
  app.post<{ Body: Body }>('/api/setup', {
    onRequest: async request => {
      guards.json(request);
      if (dependencies.installed()) throw new HttpError(409, 'installed');
      guards.rate('/api/setup');
    },
    schema: { summary: 'Créer l’administrateur avec le jeton d’activation', tags: ['session'], ...body,
      response: { 200: Type.Union([SignedIn, SignedOut]), ...errorResponses(400, 403, 409, 410, 415, 421, 429, 503) } },
  }, async (request, reply) => {
    const { body: result, cookie } = await dependencies.setup(request.body);
    return reply.header('Set-Cookie', cookie).send(result);
  });
  app.post<{ Body: Body }>('/api/login', {
    onRequest: async request => { guards.json(request); guards.rate('/api/login'); },
    schema: { summary: 'Ouvrir une session locale', tags: ['session'], ...body,
      response: { 200: SignedIn, ...errorResponses(400, 401, 403, 415, 421, 429) } },
  }, async (request, reply) => {
    const { body: result, cookie } = await dependencies.login(request.body, guards.current(request)?.session ?? null);
    return reply.header('Set-Cookie', cookie).send(result);
  });
  app.post('/api/logout', {
    onRequest: async request => { guards.json(request); },
    schema: { summary: 'Fermer la session courante', tags: ['session'],
      response: { 200: SignedOut, ...errorResponses(403, 415, 421) } },
  }, async (request, reply) => {
    const { body: result, cookie } = dependencies.logout(guards.current(request)?.session ?? null);
    return reply.header('Set-Cookie', cookie).send(result);
  });
  app.post<{ Body: Body }>('/api/observers', {
    onRequest: async request => { guards.json(request); guards.admin(request); },
    schema: { summary: 'Créer un compte observateur, ou opérateur (`role`, `machines`)', tags: ['administration'], security: [{ session: [] }], ...body,
      response: { 201: Observer, ...errorResponses(400, 401, 403, 409, 415, 421) } },
  }, async (request, reply) => reply.code(201).send(await dependencies.addObserver(request.body)));
  // MVP-04.1 · rôles et machines attribuées ; administrateur seulement.
  app.get('/api/users', {
    schema: { summary: 'Comptes locaux et identifiants Pocket ID avec machines attribuées', tags: ['administration'], security: [{ session: [] }],
      response: { 200: Type.Object({ users: Type.Array(UserAccess) }), ...errorResponses(401, 403, 421) } },
  }, async request => { guards.admin(request); return dependencies.users(); });
  app.post<{ Body: Body }>('/api/users/access', {
    onRequest: async request => { guards.json(request); guards.admin(request); },
    schema: { summary: 'Rôle d’un compte local (observateur ou opérateur) et machines d’un opérateur', tags: ['administration'], security: [{ session: [] }], ...body,
      response: { 200: UserAccess, ...errorResponses(400, 401, 403, 415, 421, 503) } },
  }, async request => dependencies.setAccess(request.body));
  // MVP-04.2 · groupes de machines attribuables aux opérateurs ; administrateur seulement.
  app.get('/api/machine-groups', {
    schema: { summary: 'Groupes de machines', tags: ['administration'], security: [{ session: [] }],
      response: { 200: Type.Object({ groups: Type.Array(MachineGroup) }), ...errorResponses(401, 403, 421) } },
  }, async request => { guards.admin(request); return dependencies.groups(); });
  app.post<{ Body: Body }>('/api/machine-groups', {
    onRequest: async request => { guards.json(request); guards.admin(request); },
    schema: { summary: 'Créer (sans `id`) ou modifier un groupe de machines', tags: ['administration'], security: [{ session: [] }], ...body,
      response: { 200: MachineGroup, ...errorResponses(400, 401, 403, 404, 409, 415, 421, 503) } },
  }, async request => dependencies.saveGroup(request.body));
  app.post<{ Body: Body }>('/api/machine-groups/delete', {
    onRequest: async request => { guards.json(request); guards.admin(request); },
    schema: { summary: 'Supprimer un groupe de machines (retiré des comptes)', tags: ['administration'], security: [{ session: [] }], ...body,
      response: { 200: Type.Object({ deleted: Type.Literal(true) }), ...errorResponses(400, 401, 403, 404, 415, 421, 503) } },
  }, async request => dependencies.deleteGroup(request.body));
};
