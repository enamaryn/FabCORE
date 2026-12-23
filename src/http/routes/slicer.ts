import Type from 'typebox';
import type { RouteModule, Viewer } from '../app.ts';
import { errorResponses } from '../errors.ts';
import { infillPatterns } from '../../application/slicer/settings.ts';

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
  bed: Type.Union([Type.Object({ minX: Type.Number(), minY: Type.Number(), maxX: Type.Number(), maxY: Type.Number(), height: Type.Number() }, { additionalProperties: false }), Type.Null()], { description: 'Zone imprimable du profil (mm).' }),
}, { additionalProperties: false, description: 'Réglages d’impression et matières compatibles avec une imprimante.' });
const Supports = Type.Union([Type.Literal('profile'), Type.Literal('off'), Type.Literal('normal'), Type.Literal('tree')]);
const Settings = {
  printer: Type.String({ minLength: 1, maxLength: 200 }),
  process: Type.String({ minLength: 1, maxLength: 200 }),
  filament: Type.String({ minLength: 1, maxLength: 200 }),
  infill: Type.Optional(Type.Integer({ minimum: 0, maximum: 100, description: 'Remplissage en % ; absent = valeur du réglage.' })),
  supports: Type.Optional(Supports),
  walls: Type.Optional(Type.Integer({ minimum: 1, maximum: 20, description: 'Parois ; absent = valeur du réglage.' })),
  topLayers: Type.Optional(Type.Integer({ minimum: 0, maximum: 50, description: 'Couches pleines du dessus.' })),
  bottomLayers: Type.Optional(Type.Integer({ minimum: 0, maximum: 50, description: 'Couches pleines du dessous.' })),
  infillPattern: Type.Optional(Type.Union(infillPatterns.map(pattern => Type.Literal(pattern)))),
  supportFilament: Type.Optional(Type.String({ minLength: 1, maxLength: 200, description: 'Matière des supports (filament 2), imprimante multi-matière ; supports non désactivés (MVP-13b.8).' })),
  supportFilamentScope: Type.Optional(Type.Union([Type.Literal('all'), Type.Literal('interface')], { description: '`all` : tout le support ; `interface` : couches de contact seulement.' })),
};
const Piece = Type.Object({
  file: Type.String({ pattern: '^[a-f0-9-]{36}$', description: 'Modèle de la bibliothèque (STL ou 3MF tranchable).' }),
  x: Type.Number({ minimum: -5000, maximum: 5000, description: 'Centre de l’empreinte au sol, en mm (repère du plateau).' }),
  y: Type.Number({ minimum: -5000, maximum: 5000 }),
  rotation: Type.Array(Type.Number(), { minItems: 9, maxItems: 9, description: 'Rotation 3 × 3 orthonormée directe (vecteurs ligne, convention 3MF).' }),
  scale: Type.Number({ minimum: 0.01, maximum: 100, description: 'Échelle uniforme.' }),
}, { additionalProperties: false });
const Placement = Type.Array(Piece, { minItems: 1, maxItems: 50, description: 'Pièces placées à la main (MVP-13b.7) ; absent : disposition automatique.' });
const Start = Type.Object({ file: Type.String({ pattern: '^[a-f0-9-]{36}$', description: 'Modèle source de la bibliothèque.' }), ...Settings, placement: Type.Optional(Placement) }, { additionalProperties: false });
const Statistic = Type.Union([Type.Number(), Type.Null()]);
export const SliceJob = Type.Object({
  id: Type.String(),
  state: Type.Union([Type.Literal('running'), Type.Literal('done'), Type.Literal('failed'), Type.Literal('cancelled')]),
  source: Type.Object({ id: Type.String(), name: Type.String() }, { additionalProperties: false }),
  settings: Type.Object(Settings, { additionalProperties: false }),
  placement: Type.Optional(Placement),
  startedBy: Type.String(),
  startedAt: Type.String(),
  finishedAt: Type.Union([Type.String(), Type.Null()]),
  result: Type.Union([Type.Object({
    file: Type.String({ description: 'Fichier rangé dans la bibliothèque.' }), name: Type.String(), durationMs: Type.Number(),
    seconds: Statistic, grams: Statistic, layers: Statistic, changes: Type.Optional(Type.Number({ description: 'Changements de matière.' })),
  }, { additionalProperties: false, description: 'Estimations d’OrcaSlicer : durée d’impression (s), matière (g), couches.' }), Type.Null()]),
  error: Type.Union([Type.String(), Type.Null()]),
}, { additionalProperties: false, description: 'Travail de tranchage (un seul à la fois).' });
const Query = Type.Object({ printer: Type.String({ minLength: 1, maxLength: 200 }) }, { additionalProperties: false });

export interface SlicerDependencies {
  status(viewer: Viewer): Type.Static<typeof SlicerStatus>;
  /** Lève 404 `missing` si l'imprimante n'est pas un profil sélectionnable, 503 `slicer-unavailable` sans module. */
  options(viewer: Viewer, printer: string): Type.Static<typeof SlicerOptions>;
  job(viewer: Viewer): { job: Type.Static<typeof SliceJob> | null };
  /** Lève 403 sans droit « fichiers », 404/400 pour le modèle, 409 `slicer-profile` ou `slicer-busy`, 503 sans module. */
  start(viewer: Viewer, body: Type.Static<typeof Start>): Type.Static<typeof SliceJob>;
  /** Annule le travail en cours (son auteur ou un administrateur). */
  cancel(viewer: Viewer): Type.Static<typeof SliceJob>;
}

/**
 * Slicer local facultatif (MVP-13b.3, 13b.4) : état du module, profils proposés et travail de tranchage. Le résultat
 * est rangé dans la bibliothèque ; rien n'est envoyé ni lancé sur une machine.
 */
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
  app.get('/api/slicer/job', {
    schema: { summary: 'Dernier travail de tranchage (en cours ou terminé)', tags: ['fichiers'], security: session,
      response: { 200: Type.Object({ job: Type.Union([SliceJob, Type.Null()]) }, { additionalProperties: false }), ...errorResponses(401, 421) } },
  }, async request => dependencies.job(guards.signedIn(request)));
  app.post<{ Body: Type.Static<typeof Start> }>('/api/slicer/job', {
    onRequest: async request => { guards.operator(request); guards.json(request); },
    schema: { summary: 'Trancher un modèle de la bibliothèque (arrière-plan) ; le fichier produit est rangé dans la bibliothèque, jamais envoyé ni lancé', tags: ['fichiers'], security: session, body: Start,
      response: { 202: SliceJob, ...errorResponses(400, 401, 403, 404, 409, 415, 421, 503) } },
  }, async (request, reply) => reply.code(202).send(dependencies.start(guards.operator(request), request.body)));
  app.post('/api/slicer/job/cancel', {
    onRequest: async request => { guards.operator(request); guards.json(request); },
    schema: { summary: 'Annuler le tranchage en cours (son auteur ou un administrateur)', tags: ['fichiers'], security: session,
      response: { 200: SliceJob, ...errorResponses(401, 403, 404, 415, 421) } },
  }, async request => dependencies.cancel(guards.operator(request)));
};
