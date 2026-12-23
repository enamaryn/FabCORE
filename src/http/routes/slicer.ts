import Type from 'typebox';
import type { RouteModule, Viewer } from '../app.ts';
import { errorResponses } from '../errors.ts';

const Printer = Type.Object({
  name: Type.String({ description: 'Nom exact du profil machine OrcaSlicer.' }),
  vendor: Type.String(),
  model: Type.String(),
  nozzle: Type.String({ description: 'Diamètre de buse en mm.' }),
}, { additionalProperties: false });
export const SlicerStatus = Type.Object({
  /** Module facultatif : `false` tant que `FABCORE_SLICER_COMMAND` et des profils lisibles ne sont pas configurés. */
  installed: Type.Boolean(),
  /** Le compte peut trancher (administrateur, opérateur ayant le type de commande « fichiers »). */
  canSlice: Type.Boolean(),
  printers: Type.Array(Printer),
}, { additionalProperties: false, description: 'Slicer local facultatif (MVP-13b).' });
export const SlicerOptions = Type.Object({
  printer: Printer,
  processes: Type.Array(Type.Object({ name: Type.String(), layerHeight: Type.Union([Type.Number(), Type.Null()]) }, { additionalProperties: false })),
  filaments: Type.Array(Type.Object({ name: Type.String(), type: Type.String(), vendor: Type.String(), generic: Type.Boolean() }, { additionalProperties: false })),
}, { additionalProperties: false, description: 'Réglages d’impression et matières compatibles avec une imprimante.' });
const Query = Type.Object({ printer: Type.String({ minLength: 1, maxLength: 200 }) }, { additionalProperties: false });

export interface SlicerDependencies {
  status(viewer: Viewer): Type.Static<typeof SlicerStatus>;
  /** Lève 404 `missing` si l'imprimante n'est pas un profil sélectionnable, 503 `slicer-unavailable` sans module. */
  options(viewer: Viewer, printer: string): Type.Static<typeof SlicerOptions>;
}

/** Slicer local facultatif (MVP-13b.3) : état du module et profils proposés. Lecture seule ; rien n'est tranché ici. */
export const slicerRoutes = (dependencies: SlicerDependencies): RouteModule => (app, guards) => {
  const session = [{ session: [] }];
  app.get('/api/slicer', {
    schema: { summary: 'État du slicer local et imprimantes proposées', tags: ['fichiers'], security: session,
      response: { 200: SlicerStatus, ...errorResponses(401, 421) } },
  }, async request => dependencies.status(guards.signedIn(request)));
  app.get<{ Querystring: Type.Static<typeof Query> }>('/api/slicer/options', {
    // Session vérifiée avant la validation de la requête : 401 plutôt que 400 sans session.
    config: { query: true },
    onRequest: async request => { guards.signedIn(request); },
    schema: { summary: 'Réglages d’impression et matières compatibles avec une imprimante du slicer local', tags: ['fichiers'], security: session, querystring: Query,
      response: { 200: SlicerOptions, ...errorResponses(400, 401, 404, 421, 503) } },
  }, async request => dependencies.options(guards.signedIn(request), request.query.printer));
};
