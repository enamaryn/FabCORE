import Type from 'typebox';
import type { RawHandler, RouteModule, Viewer } from '../app.ts';
import { errorResponses } from '../errors.ts';

const Family = Type.Union([Type.Literal('fdm'), Type.Literal('laser')]);
export const LibraryFile = Type.Object({
  id: Type.String(),
  name: Type.String({ description: 'Nom du fichier, ASCII, sans dossier.' }),
  size: Type.Number(),
  family: Family,
  uploadedBy: Type.String(),
  uploadedAt: Type.String(),
  model: Type.Optional(Type.Object({
    format: Type.Union([Type.Literal('stl'), Type.Literal('3mf')]),
    triangles: Type.Number(),
    objects: Type.Number(),
    slicedPlates: Type.Number({ description: 'Plaques déjà tranchées (G-code) contenues dans un 3MF.' }),
    sliceable: Type.Boolean({ description: 'Maillage exploitable par le slicer local.' }),
    embeddedScripts: Type.Boolean({ description: 'Script de post-traitement déclaré dans l’archive : jamais exécuté.' }),
  }, { additionalProperties: false, description: 'Modèle 3D source (STL, 3MF) lu au dépôt (MVP-13b.2).' })),
  slice: Type.Optional(Type.Object({
    source: Type.Object({ id: Type.String(), name: Type.String() }, { additionalProperties: false }),
    printer: Type.String(), process: Type.String(), filament: Type.String(),
    infill: Type.Optional(Type.Number()),
    supports: Type.Optional(Type.Union([Type.Literal('profile'), Type.Literal('off'), Type.Literal('normal'), Type.Literal('tree')])),
    walls: Type.Optional(Type.Number()), topLayers: Type.Optional(Type.Number()), bottomLayers: Type.Optional(Type.Number()),
    infillPattern: Type.Optional(Type.String()),
    supportFilament: Type.Optional(Type.String()), supportFilamentScope: Type.Optional(Type.Union([Type.Literal('all'), Type.Literal('interface')])),
    changes: Type.Optional(Type.Number({ description: 'Changements de matière.' })),
    pieces: Type.Optional(Type.Number({ description: 'Pièces placées à la main sur le plateau.' })),
    seconds: Type.Union([Type.Number(), Type.Null()]), grams: Type.Union([Type.Number(), Type.Null()]), layers: Type.Union([Type.Number(), Type.Null()]),
  }, { additionalProperties: false, description: 'Fichier produit par le slicer local (MVP-13b.4) : source, profils et estimations d’OrcaSlicer.' })),
}, { additionalProperties: false });
export const LibraryList = Type.Object({
  files: Type.Array(LibraryFile),
  limits: Type.Object({ fileLimit: Type.Number(), quota: Type.Number(), used: Type.Number() }, { additionalProperties: false }),
  /** Le compte peut déposer et retirer ses fichiers (administrateur, opérateur ayant le type de commande « fichiers »). */
  canUpload: Type.Boolean(),
}, { additionalProperties: false });
const Send = Type.Object({
  machine: Type.String({ maxLength: 64 }),
  name: Type.String({ maxLength: 200 }),
  confirm: Type.Literal(true),
}, { additionalProperties: false });
const Params = Type.Object({ id: Type.String() });
const id = ':id([a-f0-9-]{36})';

export interface LibraryDependencies {
  list(viewer: Viewer): Type.Static<typeof LibraryList>;
  remove(viewer: Viewer, id: string): Type.Static<typeof LibraryList>;
  /** Copie vers UNE machine, sans lancement ; renvoie le chemin enregistré sur la machine. */
  send(viewer: Viewer, id: string, body: Type.Static<typeof Send>, signal: AbortSignal): Promise<{ path: string; destination: string }>;
  /** Dépôt (`application/octet-stream`, `name`, `family` facultatif) et téléchargement : flux bruts. */
  upload: RawHandler;
  download: RawHandler;
}

/** Bibliothèque de fichiers FabCore (MVP-09.2) : dépôt, téléchargement et envoi vers une seule machine. */
export const libraryRoutes = (dependencies: LibraryDependencies): RouteModule => (app, guards) => {
  const session = [{ session: [] }];
  app.get('/api/library', {
    schema: { summary: 'Fichiers de la bibliothèque FabCore (plus récents d’abord)', tags: ['fichiers'], security: session,
      response: { 200: LibraryList, ...errorResponses(401, 421) } },
  }, async request => dependencies.list(guards.signedIn(request)));
  app.post('/api/library', {
    config: { query: true },
    onRequest: guards.raw(dependencies.upload, request => guards.operator(request)),
    schema: { summary: 'Déposer un fichier dans la bibliothèque (corps `application/octet-stream`, `name`, `family=fdm|laser`) ; un STL illisible est refusé (`model-unreadable`)', tags: ['fichiers'], security: session,
      response: { 201: LibraryFile, ...errorResponses(400, 401, 403, 409, 411, 413, 415, 421, 502, 503) } },
  }, async () => undefined);
  app.get(`/api/library/${id}`, {
    onRequest: guards.raw(dependencies.download, request => guards.signedIn(request)),
    schema: { summary: 'Télécharger un fichier de la bibliothèque', tags: ['fichiers'], security: session, params: Params,
      response: { 200: { description: 'Contenu original du fichier.' }, ...errorResponses(401, 404, 421) } },
  }, async () => undefined);
  app.post<{ Params: { id: string } }>(`/api/library/${id}/delete`, {
    onRequest: async request => { guards.operator(request); guards.json(request); },
    schema: { summary: 'Retirer un fichier de la bibliothèque (opérateur : ses propres dépôts)', tags: ['fichiers'], security: session, params: Params,
      response: { 200: LibraryList, ...errorResponses(401, 403, 404, 415, 421, 503) } },
  }, async request => dependencies.remove(guards.operator(request), request.params.id));
  app.post<{ Params: { id: string }; Body: Type.Static<typeof Send> }>(`/api/library/${id}/send`, {
    onRequest: async request => { guards.operator(request); guards.json(request); },
    schema: { summary: 'Envoyer un fichier de la bibliothèque vers UNE machine, sans lancement (confirmation)', tags: ['fichiers'], security: session, params: Params, body: Send,
      response: { 201: Type.Object({ path: Type.String(), destination: Type.String() }, { additionalProperties: false }), ...errorResponses(400, 401, 403, 404, 409, 413, 415, 421, 502, 504) } },
  }, async (request, reply) => {
    const controller = new AbortController();
    // Client parti avant la réponse : l'envoi en cours n'est pas suivi d'un autre.
    reply.raw.once('close', () => { if (!reply.raw.writableEnded) controller.abort(); });
    const result = await dependencies.send(guards.operator(request), request.params.id, request.body, controller.signal);
    return reply.code(201).send(result);
  });
};
