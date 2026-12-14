# Migration du POC vers le socle MVP

**État au 14 décembre 2026 : MIG-01 à MIG-07 fusionnés, ancienne interface retirée (#164). Restent l’installation propre, la recette sur les machines de l’utilisateur et la bascule officielle (MIG-08).** Référence : [bilan POC v0](POC-BILAN.md). Ce plan détaille MVP-00/01/02/03/12/13 ; il ne remplace pas le périmètre produit du [MVP](MVP.md).

## Règles de passage

Une étape correspond à une petite PR révisable. Elle avance de « À faire » vers « En cours », « En revue », « Fusionné », puis « Déployé/Testé » lorsque cela a réellement eu lieu. Une phase n'est terminée que lorsque ses critères sont démontrés. Une fusion ne vaut pas recette matérielle. Les travaux dépendants attendent leur prérequis ; aucune date arbitraire n'est imposée.

Les connecteurs et leurs comportements sont conservés, les tests existants restent verts. Pas de nouveau protocole pendant la migration hors correction de régression. Aucun ordre machine, rejeu après reconnexion ou lancement d'impression au démarrage. Les essais matériels restent explicites et supervisés. Une machine conserve un seul transport configuré, LAN ou cloud, sans bascule implicite.

| Phase | Objet | Dépendance | État |
| --- | --- | --- | --- |
| MIG-00 | Référence et recette de non-régression | Clôture POC | POC v0 publié ; bilan accepté |
| MIG-01 | Architecture, contrats et outillage | MIG-00 | Fusionné : PR #100 et #101 ([ADR](adr/README.md)) |
| MIG-02 | Domaine et connecteurs TypeScript | MIG-01 | Fusionné (#102 à #107, #109) ; recette physique à faire |
| MIG-03 | Services backend et API | MIG-02 | Fusionné jusqu'à #115 (routage complet Fastify, corrélation, niveaux de journal) |
| MIG-04 | PostgreSQL et reprise des données | MIG-03 | Fusionné (#119, #122 à #124) ; bascule d’une installation réelle à faire en MIG-08 |
| MIG-05 | Événements et SSE | MIG-03/04 | Fusionné (#125) |
| MIG-06 | Interface React par parcours | MIG-05 | Fusionné (#126 à #132, #161 à #163) ; ancienne interface retirée (#164) ; recette navigateur et matériel en MIG-08 ([matrice](MIG-06-PARITY.md)) |
| MIG-07 | Documentation et extensibilité | MIG-02 à 06 | Fusionné (#176) : [guide connecteur](ADD-CONNECTOR.md), exemple simulé et suite de conformité, [matrice de compatibilité](COMPATIBILITY.md), CONTRIBUTING et SECURITY |
| MIG-08 | Installation, recette et bascule | MIG-04 à 07 | En cours : assistant d’installation MVP-02.3 et logique MVP-03.1 fusionnés (#167, #172 à #174) ; [feuille de recette pas à pas](MVP-RECETTE.md) fusionnée (#175) et corrections de recette (#177, #178) ; exécution sur copie en cours chez l’utilisateur, puis bascule |

## MIG-00 · Figer les acquis

### MIG-00.1 · Référence de livraison

- MIG-00.1.1 Consigner le commit accepté, les notes et les limites : [POC v0](releases/POC-v0.md).
- MIG-00.1.2 Enregistrer le brouillon GitHub ; publication et tag définitif après validation du propriétaire.
- MIG-00.1.3 Sauvegarder l'installation et les données avant toute future migration ; ne pas joindre de données personnelles à la release.

### MIG-00.2 · Contrat de recette

- MIG-00.2.1 Conserver les tests existants et constituer des fixtures anonymisées à partir des retours utiles.
- MIG-00.2.2 Relever modèles, versions et modes des machines de recette lors du prochain essai.
- MIG-00.2.3 Séparer acquis CC2/P2S, essais reportés et anomalies connues dans une matrice de parité.

**Sortie :** référence immuable identifiée, limites acceptées et recette reproductible. **Retour arrière :** code POC et données originales préservés.

## MIG-01 · Décisions et fondations

### MIG-01.1 · Décisions d'architecture

Acceptés : [ADR 0001 à 0007](adr/README.md) — TypeBox, Fastify, Kysely, Vite, Node 24 (CI 24 + 26), PostgreSQL ≥ 16, i18n, connecteurs autonomes, profils d'installation.

- MIG-01.1.1 Formaliser les décisions acquises : TypeScript strict, Node.js LTS, monolithe modulaire, React, PostgreSQL et SSE.
- MIG-01.1.2 Choisir et motiver le framework HTTP éventuel, le build frontend, l'accès SQL/ORM et les outils de validation ; ne pas imposer ces choix silencieusement.
- MIG-01.1.3 Définir les frontières domaine, application, transports, persistance et présentation ; une seule implémentation autoritaire par responsabilité.

### MIG-01.2 · Outillage et contrats

Fusionné dans la PR #101 : TypeScript sans build (`npm run typecheck`), ESLint limité à `src/` (`npm run lint`), contrats TypeBox dans `src/domain/`, contrôle des licences (`npm run check:licenses`), CI Node 24 et 26 (`.github/workflows/ci.yml`). `npm run check` enchaîne tout.

- MIG-01.2.1 Ajouter compilation incrémentale JS/TS, typage strict des modules migrés, lint limité et scripts de développement.
- MIG-01.2.2 Définir Machine, Connexion, Capacités, Télémétrie, Commande/Résultat, Événement et Erreur ; distinguer accepté, confirmé et inconnu.
- MIG-01.2.3 Installer la CI tests/typecheck/lint/licences sans mise à jour globale des dépendances.

**Sortie :** décisions écrites, contrats revus, build et tests verts. **Retour arrière :** entrée POC encore exécutable ; changements d'outillage réversibles.

## MIG-02 · Typer les connecteurs sans changer les protocoles

### MIG-02.1 · Domaine et adaptation

Fusionné dans la PR #102 : contrats de cycle de vie, registre typé et normalisation. Le serveur HTTP reste celui du POC jusqu’à MIG-03.

Fusionné (#102) : contrat `ConnectorManifest` et `ConnectorLifecycle` (`src/domain/connector.ts`) ; adaptateur `createTypedConnectorRegistry` (`src/application/connectors.ts`) autour du registre du POC, sans changer protocoles, sessions ni temporisations. Le serveur POC n'utilise pas encore l'adaptateur : branchement progressif à partir de MIG-02.2/MIG-03.

- MIG-02.1.1 Extraire types, validations et contrats de cycle de vie : ouvrir, lire, commander, fermer.
- MIG-02.1.2 Adapter le registre existant ; conserver identifiants, capacités, temporisations et corrélations.
- MIG-02.1.3 Garder inconnue toute donnée non remontée ; ne pas inventer état, couleur, consigne ou succès.

### MIG-02.2 · Migration fabricant par fabricant

**CC2 fusionnée (#103)** : session MQTT, identité et sondes dans `connectors/elegoo/src/monitor.ts`, inventaire/téléchargement/lancement dans `files.ts`. Les points d’entrée POC sont des adaptateurs de composition ; le serveur existant passe déjà par ces modules typés, une seule implémentation du protocole. Helpers communs de projection (chauffe/CANVAS), décodage HTTP et transfert segmenté CC1/CC2 injectés, sans copie ni migration de CC1. Ports internes initiaux dans `packages/connector-sdk`, workspaces privés ; SDK public, manifestes/fiches autonomes et chaîne complète de conformité restent à compléter aux jalons dédiés, pas déclarés livrés par cette extraction.

Validation locale Node 24 : types, lint, **154 tests**, licences et navigation. Pas de commande matérielle, de déploiement ni de nouvelle validation firmware. Recette courte après mise à jour : températures/CANVAS, liste interne, téléchargement et pause/stop sur une fabrication supervisée. **P2S LAN fusionnée (#104)** : session MQTT/TLS, corrélation `sequence_id`, refus `bambu-authorization` et sondes dans `connectors/bambu/src/monitor.ts` ; inventaire FTPS, téléchargement, envoi et lancement dans `files.ts`. `poc/bambu.mjs` et `poc/bambu-files.mjs` deviennent des adaptateurs ; certificat, projection des contrôles et AMS injectés. Caméra P2S, découverte et pilote cloud inchangés. 157 tests. Recette courte après mise à jour : télémétrie/AMS, liste FTPS, téléchargement, pause/reprise/arrêt supervisés et refus d'autorisation en mode non développeur.

**Moonraker fusionnée (#105)** (première partie de MIG-02.2.2) : supervision HTTP, Pause/Reprise/Cancel, fichiers natifs et terminal dans `connectors/moonraker/src/index.ts`. `poc/moonraker.mjs` compose le module avec les helpers HTTP/fichiers communs, sans implémentation parallèle ; exports utilitaires conservés pour les autres appelants. Aucun changement du registre, de la découverte ou des contrôles partagés. Ports HTTP internes ajoutés au SDK, workspace privé sans nouvelle dépendance externe. **164 tests** locaux Node 24, typage/lint/licences/navigation vérifiés. Pas de déploiement ni de commande matérielle. Recette physique après mise à jour demandée ; OctoPrint et PrusaLink ont suivi dans #106.

**OctoPrint et PrusaLink fusionnés (#106)** (deuxième partie de MIG-02.2.2) : lecture, Pause/Reprise/Cancel, fichiers et terminal OctoPrint dans `connectors/octoprint/src/index.ts` ; statut, commandes sur la tâche courante et stockages PrusaLink dans `connectors/prusalink/src/index.ts`. `poc/octoprint.mjs` et `poc/prusalink.mjs` deviennent des adaptateurs composés avec les helpers HTTP/fichiers communs ; exports, endpoints, délais, intervalle 5 s et tolérances de sonde inchangés, aucune capacité ajoutée. **170 tests** locaux, typage/lint/licences/navigation vérifiés. Pas de déploiement ni de commande matérielle. La dernière extraction CC1/xTool/Ray5/Bambu Cloud est décrite ci-dessous.

**CC1, xTool M2, Longer Ray5 et pilote Bambu Cloud fusionnés (#107)** (dernière partie de MIG-02.2.2) : SDCP et transfert segmenté partagé Elegoo dans `connectors/elegoo/src/cc1.ts` et `upload.ts` ; session, découverte et caméra M2 dans `connectors/xtool/src/` ; GRBL TCP/ESP3D et carte SD Ray5 dans `connectors/longer/src/` ; HTTPS d’authentification/inventaire et suivi MQTT cloud dans `connectors/bambu/src/cloud-http.ts` et `cloud-monitor.ts`. Les adaptateurs POC composent ces implémentations uniques. Gestion des comptes, chiffrement, autorisations et journaux restent au POC jusqu’à MIG-03. CC1 conserve les copies FabCore, M2 son absence de transfert natif, ESP3D ses contrôles non exposés et Bambu Cloud la lecture seule. Aucun élargissement de capacités ni nouvelle dépendance externe. **191 tests** locaux Node 24, typage/lint/licences vérifiés ; navigation actualisée. Pas de commande matérielle ni de déploiement. MIG-02.2.2 sera fusionné après acceptation de cette PR ; la vérification transversale MIG-02.2.3 reste à mener avant MIG-03. Point préexistant relevé en revue à traiter à ce jalon : rejet des enveloppes MQTT cloud JSON non objet (notamment `null`) avant accès aux champs ; le typage ne valide pas à lui seul les données réseau.

**MIG-02.2.3 fusionnée (#109)** · fiabilisation du cycle de vie. Défauts corrigés : (1) une lecture de supervision lancée avant la suppression ou la modification d'une machine pouvait, après le chargement du connecteur, rouvrir une session avec l'ancienne configuration que plus rien ne fermait — `registry.read(kind, machine)` vérifie désormais que la machine est toujours celle du stockage (`isCurrent`) et le serveur l'utilise pour `GET /api/machines` et la supervision périodique ; une machine seulement remplacée (bobine, édition) garde son dernier état au lieu d'un faux « hors ligne » ; (2) P2S, CC2 et xTool M2 pouvaient rouvrir une session après `close()` ; ils refusent désormais tout appel tardif, comme Ray5 et Bambu Cloud. Tests ajoutés : isolation P2S entre deux machines, reconnexion P2S sans état périmé ni renvoi, absence de réouverture après fermeture pour P2S/CC2/M2/Ray5, fermeture CC2 pendant l'identification, lecture concurrente du registre. Vérification négative : les cinq tests visés échouent sans les corrections. **200 tests**. Couverture déjà existante conservée : isolation CC2/Moonraker, reconnexion Ray5 sans rejeu, perte de réponse inconnue sur tous les connecteurs. Moonraker, OctoPrint et PrusaLink (HTTP) et CC1 (WebSocket ouvert puis fermé à chaque lecture/commande) n'ont pas de session persistante ; isolation par origine testée pour Moonraker. Recette physique à faire après déploiement : suppression et modification d'une machine connectée sans connexion résiduelle (journal diagnostic), coupure réseau puis retour sur P2S et CC2.

- MIG-02.2.1 Migrer d'abord CC2 et P2S LAN dans deux étapes séparées, avec les tests des fichiers internes et refus d'autorisation.
- MIG-02.2.2 Migrer Moonraker, OctoPrint/PrusaLink, puis les autres connecteurs et le pilote cloud sans élargir leurs capacités.
- MIG-02.2.3 Vérifier fermeture des sessions, isolation des machines, déconnexion et reconnexion sans état périmé ni rejeu.

**Sortie :** parité des tests et des contrats, tableau fabricant actualisé ; essais physiques ciblés sur les comportements touchés. **Retour arrière :** revenir au connecteur précédent par version déployée, sans deux connexions concurrentes.

## MIG-03 · Découper le backend et documenter l'API

### MIG-03.1 · Services et routes

**Socle HTTP fusionné (#110)** (première étape) : `src/http/app.ts` → `createHttpApp`, Fastify 5 en étrangleur (ADR 0002). Le serveur public reste `node:http` du POC ; il délègue à Fastify uniquement les routes migrées (méthode et chemin exacts), le reste passe par le routeur POC sans changement. Centralisé dans le socle : en-têtes de sécurité, refus d'hôte (421), gardes `signedIn`/`admin` (401 `sign-in`, 403 `forbidden`), format `{ error: code }`, erreur interne sans détail (500 `internal`), validation (400 `invalid`). Premières routes migrées, contrats inchangés : `GET /api/session` et `GET /api/diagnostics` (`src/http/routes/`), une seule implémentation. OpenAPI 3.1 générée depuis les schémas TypeBox : `GET /api/openapi.json` (session requise) et [`docs/api/openapi.json`](api/openapi.json) versionné, vérifié par `npm run check` et la CI (`npm run openapi` pour le régénérer). Dépendances ajoutées : `fastify`, `@fastify/swagger` (MIT). Prochaines étapes : routes de lecture (machines, notifications, journaux), puis écritures avec validation de corps, origine et limitation centralisées, puis commandes (MIG-03.2).

**Routes de lecture fusionnées (#111)** (deuxième étape) : `GET /api/machines` (`routes/fleet.ts`), `GET /api/notifications` (`routes/notifications.ts`), `GET /api/machines/{id}/logs` et `logs-download`, `GET /api/cloud-accounts`, `GET /api/cloud-accounts/{id}/logs` et `logs-download` (`routes/logs.ts`). Contrats inchangés, anciens blocs retirés du routeur POC. La délégation reconnaît maintenant les identifiants contraints (`:id([a-f0-9-]{36})`, même expression que le POC) : un identifiant invalide reste servi par le POC et répond comme avant. Pendant la migration, la logique métier reste dans le POC et est injectée : `listFleet` (registre de connecteurs, cache de supervision, flux caméra par session), réglages publics des notifications, journaux et module cloud (`cloudFailure` traduit `CloudError` ou `cloud-storage`). Extraction de ces services vers `src/application/` à l'étape « services ». OpenAPI : 9 chemins.

**Écritures comptes et notifications fusionnées (#113)** (troisième étape) : `POST /api/setup`, `/api/login`, `/api/logout`, `/api/observers` (`routes/accounts.ts`), `POST /api/notifications` et `/api/notifications/test` (`routes/notifications.ts`). Centralisé dans le socle et vérifié **avant la lecture du corps**, dans l'ordre du POC : droits éventuels, origine exacte (403 `origin`), `Content-Type: application/json` (415 `invalid`), installation déjà faite (409), limite de tentatives partagée avec le POC (429 `rate`), puis corps JSON objet de 4 Kio au plus (400 `invalid`). Les notifications gardent leur ordre propre (droits avant origine). Services injectés depuis le POC (`accounts`, `notificationService`) : jeton d'activation, scrypt, rotation et révocation de session, cookies, secrets jamais renvoyés. Parité démontrée par `poc/write-routes.test.mjs`, exécuté à l'identique sur l'ancien routeur et sur le nouveau. Restent servies par le POC : écritures machines (ajout, test, appairage, édition, suppression), bobine, découverte, actions cloud, fichiers, commandes et contrôles (MIG-03.2). OpenAPI : 14 chemins.

**Administration du parc fusionnée (#114)** (quatrième étape) : `POST /api/machines`, `/api/machines/test`, `/pair`, `/edit`, `/delete`, `POST /api/machines/{id}/spool`, `GET` et `POST /api/discovery` (`routes/machines.ts`). Ordres du POC conservés : écritures machines → origine, type de contenu, puis administrateur ; bobine et découverte → administrateur, puis origine et type de contenu ; tous avant lecture du corps. Service `machineAdmin` injecté depuis le POC, converti mécaniquement (mêmes conditions, codes et effets : sondes limitées à deux, appairage M2 exclusif, test CC2 mémorisé 60 s par session, doublons, limite de huit machines, fermeture des sessions et flux caméra à la suppression ou modification). Annulation par la fermeture de la requête conservée (`signal` lié à `close`), y compris pour la découverte. Parité démontrée par `poc/machine-writes.test.mjs` (cinq scénarios, identiques sur l'ancien et le nouveau routeur). Restent servies par le POC : actions des comptes cloud, fichiers et transferts, caméras, commandes, contrôles et terminal (MIG-03.2). OpenAPI : 20 chemins.

**Routage complet en revue** (cinquième et dernière étape) : Fastify route **toutes** les requêtes et la fonction `route()` du POC est supprimée. Actions des comptes cloud, caméras (flux et aperçus), commandes, contrôles, terminal, fichiers et transferts, pages et OIDC sont des routes explicites (`routes/operations.ts`, `routes/pages.ts`) branchées en **mode brut** (`guards.raw`) : le socle applique hôte, en-têtes, premier contrôle de droits et 500 sans détail, puis le gestionnaire écrit la réponse Node sans que Fastify lise le corps (flux de fichiers, MJPEG, annulation). Le reste du code de chaque gestionnaire est inchangé, ce qui conserve l'ordre historique des contrôles suivants. Chaîne de requête refusée (404) hors des routes qui la prévoient ; requêtes sans route servies par `handleFallback` (405 historiques après contrôle des droits, sinon 404) avant toute lecture du corps. Parité démontrée par `poc/routing-parity.test.mjs` (identique sur l'ancien et le nouveau routeur). OpenAPI : 34 chemins.

**Limite assumée de MIG-03.1.1** : les services sont séparés des routes (`accounts`, `notificationService`, `machineAdmin`, `listFleet`, gestionnaires `handle*`) mais leur code reste dans `poc/server.mjs`, en JavaScript. Leur extraction en TypeScript vers `src/application/` accompagnera MIG-04, qui remplace le stockage qu'ils manipulent.

- MIG-03.1.1 Extraire authentification/utilisateurs, parc/connexions, télémétrie, commandes, fichiers/caméras, notifications et administration.
- MIG-03.1.2 Conserver les contrats HTTP existants pendant le remplacement progressif ; documenter REST en OpenAPI.
- MIG-03.1.3 Centraliser contrôles d'autorisation, validation, erreurs, délais et annulation des requêtes.

### MIG-03.2 · Commandes et diagnostic

- MIG-03.2.1 Maintenir confirmations, restrictions pendant fabrication, verrouillage par machine et absence de rejeu.
- MIG-03.2.2 Ajouter des identifiants de corrélation, niveaux de logs, masquage des secrets et rétention bornée ; journal par machine et compte.
- MIG-03.2.3 Tester observateur/admin, fichiers, flux, origine des requêtes, refus réseau et résultats inconnus.

**MIG-03.2 en revue** :
- **03.2.1** : confirmations (arrêt, lancement, chauffe et ventilation pendant une fabrication, terminal), état requis, verrou par machine (`pendingCommands`/`pendingUploads`), revérification de session avant envoi et absence de rejeu conservés à l'identique dans les gestionnaires de commandes, contrôles, terminal et lancement.
- **03.2.2** : identifiant de corrélation par requête (`src/http/correlation.ts`) : `X-Request-Id` entrant accepté s'il est court et sans caractère spécial, sinon généré ; renvoyé dans la réponse ; ajouté aux journaux machine, aux journaux des comptes cloud et aux événements de diagnostic écrits pendant la requête, et expiré à la fermeture de la réponse pour ne pas rattacher les traces ultérieures d'une session. Niveaux `debug` (échanges protocolaires), `info`, `warn` (refus, inconnus, déconnexions), `error` (défaillance interne) ; seuil `FABCORE_LOG_LEVEL` (défaut `debug`, comportement inchangé). Masquage des secrets (champs filtrés, secrets de la machine remplacés, jetons et `Bearer`) et rétention bornée (journal machine 2 × 1 Mio, journal cloud 2 × 256 Kio, diagnostic 300 événements) déjà en place, vérifiés.
- **03.2.3** : tests observateur/administrateur, fichiers, flux, origine et ordre des refus (`poc/routing-parity.test.mjs`, `write-routes`, `machine-writes`) ; refus réseau traité en résultat inconnu sans rejeu et journal corrélé (`poc/correlation-http.test.mjs`) ; tests existants des fichiers, caméras, terminal, contrôles et autorisations P2S conservés.

**Sortie :** parité API et tests négatifs ; aucun faux succès ni secret dans les journaux. **Retour arrière :** application précédente compatible avec les données avant MIG-04.

## MIG-04 · PostgreSQL et migration des installations

### MIG-04.1 · Modèle et migrations

- MIG-04.1.1 Définir schéma versionné : utilisateurs, organisation/site/ferme, machines, connexions, comptes cloud, bobines manuelles et préférences.
- MIG-04.1.2 Préserver identifiants et liens ; poser contraintes d'unicité machine/connexion et droits d'accès.
- MIG-04.1.3 Isoler état courant, historique borné et métadonnées fichiers ; ne pas déplacer arbitrairement les gros fichiers dans SQL.

### MIG-04.2 · Import et sauvegarde

- MIG-04.2.1 Écrire un import `state.json` en simulation, puis transactionnel et idempotent, avec rapport d'anomalies sans secrets.
- MIG-04.2.2 Préserver mots de passe hachés, références de fichiers et secrets chiffrés avec leurs clés ; tester que les accès restent utilisables.
- MIG-04.2.3 Comparer comptes, machines et relations avant/après ; sauvegarder JSON, fichiers, clés et base ; répéter restauration sur copie.

**MIG-04.1 et import en revue** :
- **04.1.1** : schéma versionné (`src/persistence/migrations/0001-initial.ts`, migrateur Kysely appliqué au démarrage) : `installation`, `organizations` → `sites` → `farms` (un ensemble par défaut), `users` (admin unique, observateurs), `machines` et `machine_connections`, `cloud_accounts`, `settings` (notifications et clés d'état inconnues). Bobine manuelle en colonne JSONB de la machine.
- **04.1.2** : UUID des machines et comptes cloud conservés ; unicité adresse LAN (hors broker cloud partagé) et série par type (`bambu`/`bambu-cloud` communs) ; compte cloud utilisé non supprimable (clé étrangère) ; un seul processus par base et schéma (verrou consultatif).
- **04.1.3** : seul l'état d'installation passe en base ; télémétrie courante en mémoire, journaux en fichiers bornés, fichiers et `cloud-secret.key` dans `FABCORE_DATA`. Aucun historique ni gros fichier en SQL à ce stade.
- **Magasin** (`openPostgresStore`) : même contrat que `state.json`, choisi par `FABCORE_DATABASE_URL` (JSON par défaut, inchangé). Lecture synchrone en mémoire ; chaque écriture est attendue avant la réponse, par différence dans une transaction ; échec : 503 `storage-unavailable`, état mémoire ramené au dernier état durable, lot entier refusé.
- **04.2.1–04.2.2** : `scripts/import-state.mjs` : simulation par défaut (écriture, contraintes et relecture puis annulation), `--apply` transactionnel, idempotent (`already-imported`), refus d'une base différente ; rapport de codes et chemins sans valeur ; sels/hachages et jetons chiffrés repris tels quels, lisibilité des jetons vérifiée avec la clé. Comparaison complète avant/après dans la transaction.
- **04.2.3** (PR séparée) : commande `fabcore` (`update`, `backup`, `backups`, `restore`, `import`, `status`) ; archive données + clés + `pg_dump` du schéma, empreinte SHA-256, rétention ; restauration vérifiée (`--check`), confirmée, précédée d'une sauvegarde, en une transaction PostgreSQL, refusée si une instance tient la base ou si le schéma diffère ; répétition sur copie par `FABCORE_DATA`/`FABCORE_DATABASE_URL`. Sauvegarde automatique avant `fabcore update`.
- **Services en TypeScript** : `src/application/` porte les cas d'usage qui écrivent l'état : comptes (`createAccountService` : activation, identifiants, observateurs), notifications (`createNotificationService`, validation `notificationSettings`), bobine manuelle (`createMachineMetadata`, règle `src/domain/spool.ts`), écriture `createPersist` (503 `storage-unavailable`). `ServiceError` est l'erreur commune (`HttpError` en est l'alias). `poc/notifications.mjs` et `poc/manual-spool.mjs` ne font que réexporter ; sessions, cookies et OIDC restent côté HTTP dans `poc/server.mjs`.
- **Configuration et mise en place** : `src/config/database.ts` (schéma TypeBox : URL, TLS `disable|require|verify-full`, autorité de certification, pool, délai ; environnement puis fichier `FABCORE_CONFIG` 0600 ; refus de démarrer en nommant la variable). `fabcore database check` (connexion, TLS, version ≥ 16, création de tables par essai annulé) et `fabcore database setup` (tout-en-un : PostgreSQL local, rôle et base, configuration, sauvegarde, import, bascule du service avec retour à `state.json` en cas d'échec). Chemin sans navigateur de l'ADR 0007 ; l'assistant d'installation reste en MIG-08 / MVP-03.
- **Reste** : création/édition/suppression de machines (`machineAdmin.write`, liée aux sondes et connecteurs), lecture du parc et gestionnaires `handle*` encore dans `poc/server.mjs` ; assistant d'installation dans le navigateur (MIG-08). Codes d'accès machine encore en clair dans la colonne JSONB, comme dans `state.json`.

**Sortie :** import reproductible sans perte et restauration prouvée ; même chemin PostgreSQL auto-hébergement/cloud. **Retour arrière :** arrêter les écritures, sauvegarder les changements intervenus, restaurer version et sauvegarde pré-migration. Aucun retour aveugle au JSON qui perdrait des changements.

## MIG-05 · Temps réel SSE

### MIG-05.1 · Événements

- MIG-05.1.1 Publier les changements d'état depuis les services, avec identifiants, horodatage et portée utilisateur/site/machine.
- MIG-05.1.2 Borne mémoire, fréquence et taille des messages ; isoler les abonnés lents.
- MIG-05.1.3 Définir reconnexion, reprise limitée et resynchronisation complète si l'historique a expiré.

### MIG-05.2 · Remplacement du polling

- MIG-05.2.1 Ajouter flux authentifié, heartbeat, nettoyage à la fermeture et tests de révocation des droits.
- MIG-05.2.2 Remplacer les interrogations navigateur périodiques ; conserver les lectures initiales et actualisations explicites utiles.
- MIG-05.2.3 Mesurer connexions, charge et fraîcheur sur un parc simulé ; ne pas ouvrir de caméra en arrière-plan.

**MIG-05 en revue** :
- **05.1.1** : bus `src/application/events.ts` (`createEventHub`) : identifiant `<démarrage>:<numéro>` croissant, horodatage, données validées par le schéma `DomainEvent` (ajout de `fleet.changed`), portée `all` (toute session) ou `admin`, filtrée avant émission. Sources : `observeFleet` publie `fleet.changed` après chaque écriture d'état durable (ajout, édition, suppression, bobine, import cloud) ; `createFleetWatcher` lit le parc toutes les 2 s **tant qu'un flux est ouvert** (une seule boucle pour tous les navigateurs, mêmes lectures que `GET /api/machines`) et publie `machine.telemetry` au changement (horodatage exclu), au format du domaine (`connecting` → `unknown`, fichier vide → `null`).
- **05.1.2** : tampon de 500 événements, message de 16 Kio au plus, abonné lent (256 trames non écrites) fermé ; il se reconnecte avec reprise ou resync.
- **05.1.3** : `Last-Event-ID` du même démarrage encore couvert par le tampon → suite seulement ; sinon un `resync` unique (recharger par REST). `retry: 3000`.
- **05.2.1 (serveur)** : `GET /api/events` (session requise, 401 sinon), `X-Accel-Buffering: no`, maintien toutes les 15 s, fermeture à l'expiration de session, à la déconnexion, à la nouvelle connexion ou à l'éviction ; quatre flux au plus par session (les plus anciens fermés).
- **05.2.2** : `poc/live.js` remplace l'interrogation de `GET /api/machines` toutes les 2 s par `EventSource('/api/events')` : `machine.telemetry` et `fleet.changed` déclenchent une relecture REST regroupée (une par seconde au plus), `resync` une relecture immédiate ; lecture initiale, boutons d'actualisation et relecture de sécurité toutes les 30 s conservés. Flux indisponible (proxy, erreur, navigateur sans SSE) : retour automatique au rafraîchissement de 2 s jusqu'à la reconnexion (retour arrière prévu), sans double abonnement ; flux fermé (session expirée) : la lecture REST ramène à l'écran de connexion.
- **05.2.3** (mesure locale, Chromium, 8 machines simulées, 3 navigateurs SSE + 1 navigateur au flux bloqué) : parc stable pendant 10 s → **0** lecture `GET /api/machines` par les navigateurs SSE (15 auparavant), 5 pour le navigateur de secours ; lectures machine bornées par la boucle serveur (8 machines toutes les 2 s, indépendamment du nombre de navigateurs) ; changement de température affiché en ≈ 3,4 s (boucle 2 s + instantané en cache + regroupement 1 s, comparable à l'interrogation précédente). Aucune caméra ouverte en arrière-plan : la boucle ne lit que la télémétrie.

**Sortie :** reconnexions sans fuite, parité des états et charge mesurée. **Retour arrière :** réactiver temporairement le rafraîchissement existant, sans doubler les abonnements machine.

## MIG-06 · React sans régression des parcours

Premier lot fusionné dans #126 : React, TypeScript, TanStack Query invalidé par SSE et i18next/ICU, parc complet sur `/app`. Deuxième lot fusionné dans #127 : fiche à six blocs stables, modules et humidité, bobine informative, chauffe/éclairage/ventilation/vitesse/déplacements et commandes de fabrication selon les capacités existantes. Le cloud reste en lecture seule. La caméra utilise les relais serveur, avec aperçu à l’ouverture et direct uniquement à la demande. Aucune réécriture des protocoles : la validation pure des paramètres est partagée entre React et le chemin HTTP existant. Troisième lot en revue sur `mig/06-files-transfers` : inventaire, tri/recherche/pages, téléchargement original, envoi avec progression et confirmation du stockage, transferts séquentiels simples/multiples et lancements séparés avec confirmation. Le visualiseur reste relié au fichier exact par lien entrant contrôlé ; logs et consoles restent dans l’interface conservée. Compilation locale automatique au premier accès ; la mise à jour habituelle conserve les outils de build. MIG-06 reste ouverte : visualiseur et administration suivent. *Mise à jour du 13/12/2026 : ces lots sont fusionnés (#129 à #132, #161 à #163) et l’ancienne interface est retirée (#164) ; voir le tableau d’état ci-dessus.* État précis et recette restante : [matrice MIG-06](MIG-06-PARITY.md). Aucune recette physique ni navigateur complète revendiquée.

### MIG-06.1 · Interface commune

- MIG-06.1.1 Reprendre identité, tokens, thèmes et catalogues FR/EN ; composants accessibles, formulaires et dialogues communs.
- MIG-06.1.2 Migrer navigation, vue d'ensemble et parc dense responsive ; toutes les machines visibles, pastilles compactes et multi-modules conservés.
- MIG-06.1.3 Migrer fiche avec six blocs stables, indisponibilités explicites, saisie préservée et contrôles selon droits/capacités.

### MIG-06.2 · Parcours complets

- MIG-06.2.1 Migrer fichiers : recherche/tri/pages, lecture, téléchargement, envoi, transfert simple/multiple et confirmations séparées de lancement.
- MIG-06.2.2 Migrer visualiseur et caméra ; libérer animations, ressources et abonnements à chaque navigation.
- MIG-06.2.3 Migrer comptes cloud/logs, diagnostics, notifications, accès et installation ; tests parcours, mobile, clavier et clair/sombre.

**Sortie :** matrice de parité complète et recette CC2/P2S sans régression ; aucune fonction pilote promue implicitement. **Retour arrière :** conserver une version antérieure complète et compatible avec le schéma, pas deux interfaces actives concurrentes sur les commandes.

## MIG-07 · Évolution et contribution

### MIG-07.1 · Contrats publiés

- MIG-07.1.1 Documenter types/versionnement, capacités, erreurs, sécurité et cycle de vie des connecteurs : [contrat](../poc/CONNECTORS.md) et [guide d’ajout](ADD-CONNECTOR.md).
- MIG-07.1.2 Fournir un exemple de connecteur simulé et une suite de conformité ; documenter ajout d'un fabricant et recette par modèle : [`connectors/example`](../connectors/example/src/index.ts), [`connectorConformance`](../src/application/connector-conformance.ts).
- MIG-07.1.3 Mettre à jour OpenAPI, guides locaux, commandes et sources, procédures de contribution et matrice de compatibilité : [CONTRIBUTING](../CONTRIBUTING.md), [SECURITY](../SECURITY.md), [compatibilité](COMPATIBILITY.md). OpenAPI inchangé : aucune route modifiée.

### MIG-07.2 · Limites de l'extensibilité

- MIG-07.2.1 Stabiliser les points d'extension internes ; ne pas charger de plugins tiers arbitraires.
- MIG-07.2.2 Reporter le SDK complet, l'isolation de plugins et le catalogue au développement complet.
- MIG-07.2.3 Garder production Kanban/planification dans #94 jusqu'à stabilisation du socle.

**Sortie :** un contributeur peut lancer les tests et ajouter un connecteur simulé sans lire tout le serveur. **Retour arrière :** contrats versionnés ; aucune installation de plugin utilisateur à convertir.

## MIG-08 · Bascule contrôlée

La [feuille de recette MVP](MVP-RECETTE.md) déroule pas à pas, sur une copie de l’installation, la sauvegarde, la mise à jour, le passage à PostgreSQL, les parcours navigateur, l’assistant, le 2FA, Pocket ID, les notifications, la découverte, l’état des machines, les commandes supervisées, le retour arrière puis la bascule officielle. Chaque étape donne l’action, le résultat attendu et la conduite en cas d’échec. Son relevé final accompagne le passage de MIG-08 à « Déployé/Testé ».

### MIG-08.1 · Packaging et exploitation

- MIG-08.1.1 Produire build reproductible, installation LXC, configuration minimale et contrôle de santé sans action machine.
- MIG-08.1.2 Ajouter sauvegarde préalable, migrations explicites, contrôle de version du schéma et procédure de restauration.
- MIG-08.1.3 Vérifier journaux bornés, rotation, secrets, expiration des sessions et limites réseau/fichiers.

### MIG-08.2 · Recette et livraison

- MIG-08.2.1 Répéter l'import sur copie puis les tests automatiques et les scénarios admin/observateur, pertes réseau et reconnexions.
- MIG-08.2.2 Effectuer une recette supervisée CC2/P2S : connexion, caméra, températures, fichiers, lancement, Pause/Stop et reprise uniquement si prise en charge.
- MIG-08.2.3 Mesurer un parc simulé, documenter les limites, répéter le rollback et préparer une release candidate.
- MIG-08.2.4 Faire valider la candidate avant fusion/déploiement demandé ; publier le bilan de parité et les réserves restantes.

**Sortie :** socle migré accepté et installation récupérable. La fin de cette migration n'équivaut pas à la livraison de toutes les fonctions commerciales du MVP.

## Préalable IA avant MIG-01

Organisation, carte et profils proposés dans [docs/ai/WORKFLOW.md](ai/WORKFLOW.md). Le [pilote Serena](ai/SERENA.md) reste facultatif et évalué séparément ; ni serveur de production ni dépendance runtime ajoutés. Valider ce préalable avant les changements techniques du MVP.

## Première action après validation du plan

Ouvrir une PR MIG-01.1 de décisions et contrats, puis MIG-01.2 pour l'outillage minimal. Ne pas commencer par réécrire les connecteurs, déplacer tout le dépôt ou changer les dépendances en bloc.
