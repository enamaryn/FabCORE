import Type from 'typebox';
import type { RawHandler, RouteModule } from '../app.ts';
import { errorResponses } from '../errors.ts';

/**
 * Opérations sur les machines, en mode brut : le socle applique hôte, en-têtes et premier
 * contrôle de droits ; le gestionnaire garde l'ordre historique des contrôles suivants (machine, origine,
 * corps, état), ses flux (fichiers, caméras), son annulation et son absence de rejeu.
 */
export interface OperationHandlers {
  klipperConfig: RawHandler;
  tramming: RawHandler;
  camera: RawHandler;
  command: RawHandler;
  controls: RawHandler;
  terminal: RawHandler;
  files: RawHandler;
}

const id = ':id([a-f0-9-]{36})';
const Params = Type.Object({ id: Type.String() });
const session = [{ session: [] }];
const json = (description: string) => ({ description, content: { 'application/json': { schema: Type.Object({}, { additionalProperties: true }) } } });

export const operationRoutes = (handlers: OperationHandlers): RouteModule => (app, guards) => {
  const admin = (request: Parameters<typeof guards.admin>[0]) => guards.admin(request);
  const signedIn = (request: Parameters<typeof guards.signedIn>[0]) => guards.signedIn(request);
  // MVP-04.1 · administrateur ou opérateur ; la machine attribuée est vérifiée par le gestionnaire.
  const operator = (request: Parameters<typeof guards.operator>[0]) => guards.operator(request);
  const none = async () => undefined;

  // Caméras : session, machine visible (opérateur : machines attribuées) et caméra permise au compte (MVP-07.3) ;
  // flux MJPEG partagé ou image JPEG (aperçu). `?r=` (MVP-07.2) ne sert qu'à forcer une nouvelle requête du navigateur.
  for (const [path, summary] of [
    [`/api/machines/${id}/camera`, 'Flux caméra MJPEG'],
    [`/api/machines/${id}/camera/:view(side|far|near)`, 'Flux caméra MJPEG d’une vue xTool'],
    [`/api/machines/${id}/camera/preview`, 'Aperçu caméra'],
    [`/api/machines/${id}/camera/preview/:view(side|far|near)`, 'Aperçu caméra d’une vue xTool'],
  ] as const) {
    app.get(path, {
      config: { query: true }, onRequest: guards.raw(handlers.camera, signedIn),
      schema: { summary, tags: ['caméras'], security: session, response: { 200: { description: 'Flux `multipart/x-mixed-replace` ou image `image/jpeg`.' }, ...errorResponses(401, 403, 404, 421, 429, 502, 503, 504) } },
    }, none);
  }

  for (const [method, endpoint] of [['GET', 'klipper-config'], ['POST', 'klipper-config'], ['POST', 'klipper-restart'], ['POST', 'klipper-firmware-restart'], ['POST', 'moonraker-restart']] as const) {
    app.route({ method, url: `/api/machines/${id}/${endpoint}`, config: { query: method === 'GET' },
      onRequest: guards.raw(handlers.klipperConfig, admin), schema: { summary: endpoint === 'moonraker-restart' ? 'Redémarrer le service Moonraker pour relire moonraker.conf (confirmation, hors impression)' : endpoint === 'klipper-firmware-restart' ? 'FIRMWARE_RESTART après arrêt d’urgence ou erreur Klipper (confirmation, état shutdown/error requis)' : endpoint === 'klipper-restart' ? 'Redémarrer Klipper uniquement (confirmation)' : method === 'GET' ? 'Lire les fichiers cfg Klipper et moonraker.conf (administrateur)' : 'Sauvegarder une configuration Klipper avec copie de secours et révision', tags: ['configuration Klipper'], security: session, params: Params,
        response: { 200: json('Lecture/configuration sauvegardée ; restart accepté, refusé ou inconnu.'), ...errorResponses(400, 401, 403, 404, 409, 415, 421, 429, 502) } }, handler: none });
  }

  for (const method of ['GET', 'POST'] as const) {
    app.route({ method, url: `/api/machines/${id}/tramming`,
      onRequest: guards.raw(handlers.tramming, admin), schema: { summary: method === 'GET' ? 'Nivellement 4 points : points de palpage (sonde décalée) et dernière planéité (administrateur)' : 'Palper un point du nivellement 4 points ({ point: 0..3, confirm }) ; le 4e enregistre la planéité', tags: ['configuration Klipper'], security: session, params: Params,
        response: { 200: json('Géométrie ou mesure ; au 4e point, résultat avec écarts par coin et planéité.'), ...errorResponses(400, 401, 403, 404, 409, 415, 421, 429, 502) } }, handler: none });
  }

  // Commandes et contrôles : confirmations, état requis, verrou par machine, aucun rejeu (MIG-03.2.1).
  app.post(`/api/machines/${id}/command`, {
    onRequest: guards.raw(handlers.command, operator),
    schema: { summary: 'Pause, reprise, annulation, urgence logicielle selon capacités ou lancement préparé (confirmation pour annulation, urgence et lancement)', tags: ['commandes'], security: session, params: Params,
      response: { 200: json('État observé ; urgence : issue accepted/confirmed/rejected/unknown et code HTTP natif, sans garantie de coupure matérielle.'), ...errorResponses(400, 401, 403, 404, 409, 415, 421, 429, 502, 504) } },
  }, none);
  for (const method of ['GET', 'POST'] as const) {
    app.route({ method, url: `/api/machines/${id}/controls`,
      onRequest: guards.raw(handlers.controls, signedIn),
      schema: { summary: method === 'GET' ? 'Contrôles manuels disponibles et état' : 'Exécuter un contrôle manuel (chauffe, ventilateur, lumière, déplacement)', tags: ['commandes'], security: session, params: Params,
        response: { 200: json(method === 'GET' ? 'Contrôles relus côté serveur.' : 'Issue : executed, accepted ou confirmed.'), ...errorResponses(400, 401, 403, 404, 409, 415, 421, 429, 502, 504) } },
      handler: none });
  }
  app.post(`/api/machines/${id}/gcode`, {
    onRequest: guards.raw(handlers.terminal, admin),
    schema: { summary: 'Terminal G-code (confirmation pendant une fabrication)', tags: ['commandes'], security: session, params: Params,
      response: { 200: json('Issue : executed, accepted ou rejected.'), ...errorResponses(400, 401, 403, 404, 409, 415, 421, 429, 504) } },
  }, none);

  // Fichiers : session ; écritures réservées aux administrateurs et aux opérateurs de la machine (MVP-04.1).
  const files: [ 'GET' | 'POST', string, string ][] = [
    ['GET', 'files', 'Inventaire des fichiers de la machine (300 plus récents au plus) : `files[]` avec `path`, `size`, `modified` et `storage` (`internal`, `sd`, `usb`, `cache`, `machine` ou `fabcore` pour une copie FabCore), `limit`, `truncated`'],
    ['GET', 'file', 'Lire un fichier (`path`), télécharger l’original (`download=1`) ou préparer les choix AMS P2S (`ams=1`) ou CANVAS CC2 (`canvas=1`)'],
    ['POST', 'files', 'Envoyer un fichier (`name`, corps `application/octet-stream`), sans lancement'],
    ['POST', 'transfer', 'Copier un fichier vers une autre machine compatible'],
    ['POST', 'print', 'Lancer avec confirmation. AMS P2S sur 3MF ou CANVAS CC2 sur G-code avec filamentMode=ams ou canvas, revision et slots par filament utilisé.'],
  ];
  for (const [method, route, summary] of files) {
    app.route({ method, url: `/api/machines/${id}/${route}`, config: { query: true },
      onRequest: guards.raw(handlers.files, signedIn),
      schema: { summary, tags: ['fichiers'], security: session, params: Params,
        response: { [method === 'GET' ? 200 : route === 'print' ? 200 : 201]: { description: 'Réponse JSON, ou contenu du fichier pour `file`.' }, ...errorResponses(400, 401, 403, 404, 409, 411, 413, 415, 421, 502, 504) } },
      handler: none });
  }
};
