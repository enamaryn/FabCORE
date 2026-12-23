import type { IncomingMessage } from 'node:http';
import Type from 'typebox';
import type { RouteModule, Viewer } from '../app.ts';
import { errorResponses } from '../errors.ts';

export const SessionState = Type.Object({
  installed: Type.Boolean({ description: 'Un administrateur a été créé.' }),
  authenticated: Type.Boolean(),
  username: Type.Union([Type.String(), Type.Null()]),
  role: Type.Optional(Type.Union([Type.Literal('admin'), Type.Literal('operator'), Type.Literal('observer')])),
  secondFactor: Type.Optional(Type.Union([Type.Literal('totp'), Type.Literal('recovery')])),
  oidcOnly: Type.Optional(Type.Literal(true)),
  oidcEnabled: Type.Optional(Type.Literal(true)),
  commands: Type.Optional(Type.Array(Type.Union([Type.Literal('job'), Type.Literal('start'), Type.Literal('controls'), Type.Literal('files')]), {
    description: 'Opérateur (MVP-04.2) : types de commande permis sur ses machines ; l’arrêt d’urgence reste toujours permis.' })),
  theme: Type.Optional(Type.Union([Type.Literal('dark'), Type.Literal('light'), Type.Literal('system')], { description: 'MVP-01.7 : thème enregistré pour ce compte ; absent : préférence du navigateur.' })),
}, { additionalProperties: false });
export type SessionState = Type.Static<typeof SessionState>;

export interface SessionDependencies {
  installed(): boolean;
  /** OIDC configuré, servi en HTTPS et installation terminée. */
  oidcEnabled(): boolean;
  oidcOnly?(): boolean;
  secondFactor?(): 'totp' | 'recovery' | undefined;
  viewer(request: IncomingMessage): Viewer | null;
  /** Types de commande d'un opérateur (MVP-04.2). */
  commands?(username: string): readonly ('job' | 'start' | 'controls' | 'files')[];
  /** Thème enregistré pour le compte (MVP-01.7). */
  theme?(username: string): 'dark' | 'light' | 'system' | undefined;
}

/** État de session public : lu par l'interface avant connexion, sans exiger de session. */
export const sessionRoutes = (dependencies: SessionDependencies): RouteModule => app => {
  app.get('/api/session', {
    schema: {
      summary: 'État de l’installation et de la session courante',
      tags: ['session'],
      response: { 200: SessionState, ...errorResponses(421) },
    },
  }, async (request): Promise<SessionState> => {
    const viewer = dependencies.viewer(request.raw);
    const secondFactor = dependencies.secondFactor?.();
    return {
      ...(secondFactor && dependencies.installed() ? { secondFactor } : {}),
      installed: dependencies.installed(), authenticated: Boolean(viewer),
      username: viewer?.username ?? null, ...(viewer ? { role: viewer.role } : {}),
      ...(viewer?.role === 'operator' && dependencies.commands ? { commands: [...dependencies.commands(viewer.username)] } : {}),
      ...(viewer && dependencies.theme?.(viewer.username) ? { theme: dependencies.theme(viewer.username)! } : {}),
      ...(dependencies.oidcOnly?.() ? { oidcOnly: true as const } : {}),
      ...(dependencies.oidcEnabled() ? { oidcEnabled: true as const } : {}),
    };
  });
};
