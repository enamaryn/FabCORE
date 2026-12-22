# Reverse Engineering Studio · dossier de décision

Phase 0, 22 décembre 2026 · proposition à valider · aucun écran, moteur ou mouvement livré.
Référence Community [9626e91](https://github.com/enamaryn/FabCORE/tree/9626e91f3076a453197c647ee0fc5f9489697fc6). Un seul atelier. Ce chantier ne change ni l’ordre du [MVP](../MVP.md) ni les droits commerciaux.

## Décisions proposées

1. Étendre un projet créatif avec une fiche pièce. Depuis « Nouvelle pièce », créer ou choisir le projet. Un projet peut avoir plusieurs pièces. Une pièce peut aussi référencer un équipement externe. Conserver le Kanban à cinq colonnes et le Gantt autonome.
2. Distinguer une source, une version validée et un fichier machine. Partager le stockage et le sélecteur de bibliothèque, avec une séparation stricte des droits et des usages. Un STL ne devient jamais un ordre d’impression.
3. Premier parcours hors ligne sur CPU, sans compte Cloud. Choisir Three.js pour les maillages après essai sur les postes cibles. Garder le visualiseur de trajectoires. Reporter le calcul dense à un worker optionnel.
4. Sortie MVP = travail planifiable avec référence de version et export pour tranchage externe. Brancher le slicer Community quand MVP-13b sera livré. Aucun lancement implicite.
5. Cloud reprend la version validée du socle et ses tests. Le service géré ajoute une couche distincte. Aucun second Studio, engagement Smart/Full, multi-site ou accès au cloud constructeur.

## Audit de l’existant

Inventaire des 537 chemins suivis, instructions [AGENTS](../../AGENTS.md), manifestes, contrats, guides, historique et recherches transversales. Lecture ciblée des points d’entrée et tests selon AGENTS. Les captures, archives de conception et chaque ligne de code ne font pas l’objet d’une certification exhaustive. Aucun accès au matériel. Aucun Studio équivalent identifié parmi les issues et PR examinées au 22 décembre.

| Surface et preuves | Réutilisation et limite |
| --- | --- |
| [App](../../web/src/App.tsx), Shell, composants projects, production et files, [règles produit](../PRODUCT.md) | React 19, Vite, TypeScript, TanStack Query, i18next. Même navigation, formulaires, thèmes, droits, erreurs et traductions FR/EN. Charger le rendu à la demande. |
| [Rendu existant](../../web/src/viewer/render.ts), ViewerPage, web/test/viewer.test.ts, #31, PR #213 | Projection de trajectoires G-code, y compris depuis la bibliothèque. Reprendre cadre, gestes, progression et annulation. Aucun moteur de surfaces STL/OBJ/PLY identifié. |
| [HTTP](../../src/http/app.ts), [routes](../../src/http/routes/index.ts), poc/server.mjs | Node 24–26, Fastify, schémas TypeBox, OpenAPI, gardes, erreurs et corrélation. Ajouter un module de routes et injecter le service dans la composition existante. Aucune seconde API autonome. |
| [Projets](../../src/application/projects.ts), [contrat](../../src/domain/projects.ts), [routes](../../src/http/routes/projects.ts), #94 | createProjectService, ProjectBoard v1, expectedRevision, saveWork, ProductionWork, exécutions manuelles ou observées. Conserver les travaux sans parent. Écritures de projets et production réservées à l’admin. |
| [Bibliothèque](../../src/application/library.ts), LibraryPage, SendDialog, PR #212, #209 | Fichiers FDM/laser, dont G-code, BGCode et 3MF. Flux, quota, stockage local library/index.json et UUID.bin. La liste est partagée entre utilisateurs connectés. Ne jamais exposer les sources restreintes via cette liste ou sa route de téléchargement. |
| [État](../../src/application/state-store.ts), [mapping](../../src/persistence/mapping.ts), scripts/fabcore.sh | Instantané en mémoire, JSON ou PostgreSQL via Kysely/pg, clés supplémentaires en settings. Sauvegarde des données locales à vérifier avec les nouveaux objets. Aucun gros binaire en base. |
| [Accès](../../src/application/access.ts), audit.ts, history.ts, events.ts et alert-feed.ts, PR #189 et #211 | Réutiliser périmètre des machines, audit des mutations, historique, SSE et préférences ntfy. Historique observé et approbation de pièce ont des durées et des preuves différentes. |
| [Inventaire et maintenance](../PRODUCT.md), spool.ts, #165 | Inventaires machine, bobines et alertes ne constituent pas une GMAO ni un stock de pièces. Lier des références externes en attendant un contrat métier. Aucun appel vers une GMAO fictive. |
| PR #210, [MVP-13b](../MVP.md#mvp-13b--slicer-local-community) | Slicer local planifié, OrcaSlicer à évaluer dans ce chantier. Mutualiser import STL, futurs profils et interface de traitement. Aucune intégration de slicer ici. |

### Connecteurs et capacité de numérisation

Consulter la [matrice](../COMPATIBILITY.md), le [guide](../ADD-CONNECTOR.md), les [simulateurs](../SIMULATORS.md) de la PR #220 et la [matrice d’urgence](../protocols/EMERGENCY-STOP.md) liée à #78. Les douze profils simulés ne prouvent aucune capacité de scan.

| Familles | Ressource exploitable | Limite |
| --- | --- | --- |
| Klipper/Moonraker, profils Anycubic Rinkhals, QIDI et Sovol | État, axes, commandes typées, caméra déclarée, expérience du nivellement | Premier essai virtuel sur Klipper générique. Qualifier chaque profil, instance, caméra et firmware séparément. |
| OctoPrint, PrusaLink, Creality OS, Flashforge | État et fichiers selon la matrice, caméra sur les configurations prises en charge | OctoPrint candidat ultérieur. Ne pas déduire une capture synchronisée de l’existence d’un flux. |
| Elegoo CC1/CC2, Bambu P2S | SDCP ou MQTT local, fichiers et vidéo selon modèle | Aucun pilotage de scan autorisé par défaut. Respecter le mode LAN et les capacités constructeur. |
| Longer Ray5, xTool M2 | Supervision et préparation de fichiers compatibles | Aucun laser pour le scan. Un profil DXF nécessite une préparation machine distincte. |

## Expérience et maquettes fonctionnelles

Entrée « Reverse Engineering Studio » dans Shell et raccourci sur une fiche projet. Les vues suivantes sont des états du même dossier. Les fonctions futures restent absentes jusqu’à leur livraison.

| Écran | En-tête | Centre | Panneau contextuel et action |
| --- | --- | --- | --- |
| Tableau de bord / Projets | Recherche, filtres existants, Nouvelle pièce | Kanban existant, badge d’étape et version sur la fiche | Équipement, blocage et prochain contrôle. Clic sur toute la fiche, bouton d’édition indépendant. |
| Acquisition / Bibliothèque | Projet › Bague de guidage › v1 | Dépôt ou choix d’une source autorisée, taille et état | Format, unité à confirmer, provenance, Ajouter une version |
| Analyse 3D / Rétroconception | v2, unité mm, outils de vue | Modèle, axes, grille, filaire et points A/B | Cote nominale, mesure, défauts et historique. Valider la version puis Préparer un travail. |
| Reconstruction, phase 2 | Session, moteur et worker | Étapes et progression réelle ou indéterminée | Ressources, journal filtré et Annuler |
| Contrôle qualité, phase 5 | Référence et reproduction identifiées | Superposition, coupe et carte avec légende | Tolérances, couverture, incertitudes et export du rapport |

Sur ordinateur, hauteur disponible pour le modèle, panneau latéral à défilement interne. Sur mobile, panneau repliable sous la vue et liste alternative au Kanban. Navigation clavier, focus visible, contrastes clair/sombre et défauts distinguables sans couleur. Sans WebGL2, garder dossier, historique et téléchargement. Signaler l’impossibilité du rendu.

**Étape pièce** — Identification → Acquisition → Reconstruction → Analyse → Modélisation → Validation → Prêt à fabriquer → Fabrication → Contrôle qualité → Terminé. Un import direct peut passer d’Acquisition à Analyse. La validation est toujours explicite. Reprendre une étape conserve le motif et les anciennes versions. L’archivage est réversible. L’étape pièce ne déplace jamais le projet parent et une tâche planifiée ne suffit pas à constater une fabrication.

## Architecture et modèle de données proposés

Le domaine TypeScript porte les invariants. Le service applicatif coordonne projet, stockage, droits, audit et production. Le navigateur ne décide jamais de la validité d’un fichier. Les ports de calcul échangent identifiants d’objets et paramètres typés, jamais une commande libre.

| Enregistrement | Champs et invariants |
| --- | --- |
| Piece | id, projectId obligatoire, equipmentRef, machineId facultatif, interventionRef, référence constructeur, origine, étape, revision, criticité, restrictions, matériaux initial/cible, contraintes mécaniques, thermiques et de milieu, archivedAt |
| Cote | id, pieceId, caractéristique, nominal, écart inférieur et supérieur signés, unité mm ou degré. Bornes inclusives, valeurs finies ordonnées |
| Source | id, pieceId, nom affiché, type détecté, octets, empreinte SHA-256, auteur, date, objet immuable, provenance et session éventuelle. Aucun chemin client |
| Version | id, pieceId, parentId, sourceId, objet résultant, opération, paramètres, moteur/version, unité, facteur vers mm, transformation, auteur, date. Parent de la même pièce, graphe sans cycle |
| Mesure / diagnostic | versionId, repère, coordonnées, méthode, seuils, résultat et limites. Associer à la géométrie complète, jamais à une vignette simplifiée |
| Décision | versionId, empreinte, révision des spécifications, auteur authentifié, date, motif et résultat. Nouvelle version ou nouvelles contraintes imposent une nouvelle approbation |
| Lien de fabrication | workId, versionId, empreinte, éventuels libraryFileId, profil, matière et exécution. Figer les références réellement utilisées, distinguer prévu et réalisé |
| Session / tâche, phase 2 | pieceId, entrées ordonnées, calibration, référence d’échelle, moteur, ressources, tentative, bail, état, progression, sorties et erreurs bornées |
| Passeport, phases 5–6 | Projection des enregistrements précédents, contrôles, nomenclature, remplacements, stock minimal, coût, délai et restrictions. Ne pas recopier le parc ou la comptabilité |

**Persistance.** Ajouter une clé facultative et versionnée à FabCoreState, via le même mécanisme que projectBoard. Limiter les métadonnées et mesurer le coût de chaque sauvegarde complète. Au-delà du budget mesuré, extraire les historiques volumineux avant extension. Reprendre le flux de createLibrary sous forme de primitive interne commune avec espace réservé aux sources. Garder les fichiers historiques et leur index intacts. Réserver le quota avant écriture concurrente, enregistrer en temporaire privé, contrôler, renommer puis référencer dans l’état durable. Réconcilier après panne, isoler les orphelins avant purge. Refuser toute suppression référencée. Vérifier sauvegarde et restauration JSON et PostgreSQL avec empreintes et rollback sur copie. Pas de retour à un ancien binaire écrivant un schéma inconnu.

### API HTTP à spécifier dans OpenAPI

Les chemins relatifs ci-dessous ont pour base proposée `/api/reverse`. Réponses JSON sauf octets. Conserver les POST et le contrôle de révision de FabCore. Les opérations existantes gardent leurs routes.

| Méthode et chemin proposés | Entrée → résultat |
| --- | --- |
| GET /pieces, GET /pieces/{id} | Filtre projectId, curseur borné → liste paginée ou détail autorisé avec versions et revision |
| POST /pieces, POST /pieces/{id} | projectId et champs pièce, expectedRevision à l’édition → pièce créée ou mise à jour. Créer le parent via POST /api/projects si nécessaire |
| POST /pieces/{id}/sources | Flux binaire, taille déclarée, nom affiché encodé, révision attendue → source et v1 ou nouvelle version après contrôle borné. Aucun fichier partiel visible |
| GET /versions/{id}/file | Contrôle d’accès sur la pièce → octets en téléchargement, sans interprétation active |
| POST /pieces/{id}/versions | parentId, opération autorisée, paramètres et révision → nouvelle version, par exemple calibration. Opérations lourdes via tâche ultérieure |
| POST /versions/{id}/measurements | A, B dans le repère du modèle et révision → longueur recalculée et unité. Interdire la cote en mm sans échelle confirmée |
| POST /versions/{id}/review | Révision, décision, commentaire → décision horodatée. Bloquer si contrôle manquant, format invalide ou usage critique non qualifié |
| POST /api/production/work (existant, extension proposée) | projectId, champs travail, versionId facultatif et identifiant de requête → saveWork et lien en une sauvegarde sérialisée. Un rejeu identique retourne le même travail. fileReference reste lisible et ne fait pas autorité |
| POST /sessions, POST /jobs, GET /jobs/{id}, POST /jobs/{id}/cancel (phase 2) | Entrées autorisées, recette versionnée → tâche 202, état ou annulation. Aucun chemin arbitraire. Progression via /api/events puis relecture après reconnexion |

Valider à nouveau les liens à l’écriture. 400 pour schéma invalide, 401 session absente, 403 droit insuffisant, 404 objet invisible/inconnu, 409 conflit de révision ou d’approbation, 413 quota, 415 type refusé, 503 calcul ou stockage indisponible. Garder codes stables, corrélation et messages FR/EN. Étendre la matrice des permissions à chaque route, aux événements, aux exports et aux vignettes.

**Accès initial proposé.** L’admin écrit et approuve. Accès en lecture aux opérateurs uniquement pour les pièces explicitement liées à leurs machines et autorisées. Refus par défaut aux observateurs et aux dossiers sans affectation hors admin. Vérifier aussi les fuites via titres des travaux libres, audit, cache, SSE et notifications. Toute publication vers la bibliothèque partagée demande une confirmation distincte. Un droit de pilotage ne vaut jamais visa qualité.

## Sécurité, charge et exploitation

- STL ASCII/binaire, OBJ géométrie seule et PLY ASCII/binaire little-endian avec faces triangulaires en premier. Annoncer les variantes réellement testées. Refuser les références externes OBJ/MTL, archives, chemins, fichiers tronqués, indices invalides, NaN, infinis et comptes impossibles avant allocation. Les nuages seuls relèvent d’un mode ultérieur. Ne pas corriger silencieusement les données.
- Hypothèses d’essai, à mesurer avant activation : 32 Mio par source, 250 000 triangles, un traitement simultané, 30 s, 512 Mio de RAM et 1 Gio temporaire. Appliquer le minimum avec les limites d’installation. Valider hors serveur principal dans un processus non privilégié sans réseau, sans secrets ni shell, environnement isolé, entrée en lecture seule, répertoire jetable, limites CPU/mémoire/disque imposées par l’hôte. Si isolation indisponible, bloquer le traitement. Un Web Worker préserve la réactivité mais ne remplace pas cette isolation.
- À l’ouverture future de 3MF/GLTF, refuser les ressources distantes, liens, chemins absolus, remontées, archives imbriquées et bombes de décompression. Borner volume décompressé, ratio, nombre d’entrées, textures et profondeur. Appliquer les limites de pixels aux photos et retirer les métadonnées privées des aperçus uniquement.
- Rendu progressif par tableaux typés transférables, libération GPU au changement de version, aperçu allégé identifié et mesure désactivée sur celui-ci. Journaliser acteur, cible, action, résultat et corrélation, sans images, jetons ou commandes libres.
- Tâches durables en attente → réservée → active → réussie, échouée ou annulée. Bail renouvelable, reprise bornée uniquement pour calcul idempotent, sortie atomique par tentative. Rejeter les résultats tardifs. Annulation avec arrêt du processus et nettoyage. Proxmox héberge l’orchestration. Worker CPU local ou station NVIDIA LAN appairée manuellement, authentification mutuelle, identité révocable, accès limité aux objets du job, aucun partage global. Aucun envoi externe par défaut.
- Capacité de scan distincte, désactivée. Phase 3 sur simulateur avec caméra et plateau indépendant calibrés. Prévisualiser hauteurs, angles, clichés, axes, volumes interdits et trajet complet. Rejeter limites ou positions inconnues, chauffe active, extrusion, machine occupée, vitesse ou accélération hors bornes. Exiger une exclusion effective de tout départ concurrent, y compris depuis un autre client. Si impossible, simulation seule. Validation humaine du parcours exact et revérification avant chaque mouvement. Pause, annulation et arrêt logiciel accessible. Après perte de liaison ou réponse ambiguë, état inconnu, aucun rejeu, réconciliation et nouvelle validation avant reprise. Tracer les commandes. Conserver les protections et l’arrêt physiques. Aucun essai réel sans autorisation explicite.

## Comparatif technique et licences

Community sous GPL-3.0. Contrôle du verrou actuel par scripts/check-licenses.mjs, 306 entrées acceptées. Aucune nouvelle dépendance. Les licences ci-dessous portent sur les projets amont, sous réserve de la version et des composants réellement distribués. Avant chaque adoption, figer source, empreinte et options de compilation, inventorier transitives, modèles, codecs et binaires, documenter obligations de redistribution et notices. Faire examiner séparément toute réutilisation privée. Un processus séparé ne suffit pas à conclure à la compatibilité juridique.

| Option et sources amont | Licence du cœur | Arbitrage |
| --- | --- | --- |
| [Three.js](https://github.com/mrdoob/three.js), [rendu](https://threejs.org/docs/pages/WebGLRenderer.html) | MIT | Premier candidat MVP. Réutiliser chargeurs et contrôles après validation des entrées. WebGL2 requis pour ce rendu. Mesurer mémoire, chargement et précision. |
| [COLMAP](https://github.com/colmap/colmap), [CLI](https://colmap.github.io/cli.html), [FAQ](https://colmap.github.io/faq.html) | BSD-3-Clause, dépendances à vérifier | Seul candidat à prototyper en phase 2. Poses et nuage clairsemé sur CPU. Calcul dense sur worker compatible selon binaire et GPU. Maillage et textures uniquement si la chaîne les produit effectivement. |
| [AliceVision](https://github.com/alicevision/AliceVision) et [Meshroom](https://github.com/alicevision/Meshroom) | MPL-2.0 | Graphe complet, [DepthMap par défaut dépend de CUDA](https://meshroom-manual.readthedocs.io/en/latest/getting-started/requirements.html). Orchestration supplémentaire. |
| [OpenMVG](https://github.com/openMVG/openMVG) | MPL-2.0 | Poses et structure, nécessite un autre moteur pour le dense. |
| [OpenMVS](https://github.com/cdcseacave/openMVS) | AGPL-3.0 | Dense et textures à partir de poses connues. Hors sélection, chaîne supplémentaire et obligations à examiner avant distribution ou service. |
| [Trimesh](https://github.com/mikedh/trimesh) et [NumPy](https://github.com/numpy/numpy) | MIT et BSD-3-Clause | Référence hors ligne pour la topologie. Comparer à un diagnostic minimal TypeScript avant d’imposer Python. |
| [Open3D](https://github.com/isl-org/Open3D) et [VTK](https://vtk.org/about/) | MIT et BSD-3-Clause | Open3D à tester pour recalage et nuages. VTK plus large, redondant pour le rendu web. |
| [PyMeshLab](https://github.com/cnr-isti-vclab/PyMeshLab) et [CGAL](https://www.cgal.org/license.html) | GPL-3.0 et GPL/LGPL selon paquet ou licence commerciale | Réparation avancée après qualification par filtre et par paquet. Aucun embarquement initial. |
| [FreeCAD](https://github.com/FreeCAD/FreeCAD), [OCCT](https://occt3d.com/open-cascade-technology/index.html), [CadQuery](https://github.com/CadQuery/cadquery), [OCP](https://github.com/CadQuery/OCP) | LGPL-2.1, LGPL-2.1 avec exception, Apache-2.0 pour CadQuery et OCP | Essayer CadQuery sur gabarits contrôlés en phase 4. Examiner séparément OCCT et bibliothèques liées. FreeCAD pour reprise manuelle. Aucun script importé exécuté. |

Aucun benchmark moteur effectué. Pour choisir définitivement, rejouer les mêmes photos étalonnées sur CPU puis station NVIDIA LAN. Publier version, matériel, temps, pic RAM/VRAM, disque temporaire, proportion de poses résolues, écart sur cotes témoins et récupération après annulation. Si le dense manque, afficher cette limite et permettre l’export du nuage disponible. Ne jamais présenter le nuage comme un maillage.

## Backlog prêt pour GitHub

**Epic Community · Reverse Engineering Studio — de la pièce physique au travail de production traçable.** Responsable fonctionnel à désigner. Livrer d’abord R1 à R7. Chaque ligne forme une issue indépendante, avec dépendances de livraison. P0 bloque la sécurité ou l’intégrité, P1 livre le parcours de sa phase, P2 reste une extension. Les priorités sont internes au chantier.

| Ticket / phase | Priorité et dépendances | Résultat et critères de clôture |
| --- | --- | --- |
| R1 · 1 · Dossier pièce | P1, validation phase 0 | Créer depuis le menu ou un projet, lier équipement, saisir matières, cotes et contraintes. Retrouver la pièce après redémarrage, gérer conflit et archivage sans modifier le Kanban. |
| R2 · 1 · Stockage protégé | P0, R1 | Partager la primitive de bibliothèque. Vérifier quotas concurrents, accès direct interdit, restauration des deux stockages, réconciliation après panne et refus de suppression référencée. |
| R3 · 1 · Import et versions | P0, R2 | Lire STL, OBJ et PLY documentés en isolation. Garder deux originaux homonymes intacts. Rejeter corpus hostile sans réseau, fuite ni résidu. |
| R4 · 1 · Visualisation et mesures | P1, R3 | Rotation, zoom, déplacement, axes, boîte, grille, filaire et distance A/B. Unité explicite, test du cube, alternative sans WebGL2, mobile et clavier. |
| R5 · 1 · Diagnostic | P1, R3 | Compter arêtes ouvertes, arêtes incidentes à plus de deux faces, doublons et triangles dégénérés. Documenter soudure virtuelle et tolérance pour STL. Repérer défauts connus sans mutation. |
| R6 · 1 · Visa et production | P0, R4 et R5 | Bloquer version obsolète ou non approuvée. Créer une seule tâche planifiable au rejeu, retrouver v1 après création de v2, exporter l’original. Aucun transfert ou démarrage. |
| R7 · 1 · Recette intégrée | P0, R6 | Huit critères ci-dessous, tests de charge, sécurité et non-régression, preuves de restauration et de fonctionnement LAN isolé. |
| R8 · 2 · Sessions photo | P1, R3 | JPG, PNG, TIFF bornés, résolution, estimation de flou, orientation, étalon et calibration. Conserver source et signaler limites. |
| R9 · 2 · File et calcul LAN | P0, R2 | Mutualiser avec MVP-13b si disponible. Démontrer CPU local, worker distant révoqué, déconnexion, annulation et libération des ressources avec faux moteur de test. |
| R10 · 2 · Essai COLMAP | P1, R8 et R9 | Comparatif reproductible, sorties versionnées, export, échelle contrôlée, limites CPU/GPU visibles. Décider de l’intégration après mesures. |
| R11 · 3 · Simulation Moonraker | P0, R8 | Caméra, plateau indépendant, trajectoires multi-hauteurs et captures synchronisées simulées. Tester collision, chauffe, extrusions, départ concurrent, arrêt et perte de liaison. |
| R12 · 3 · Qualification physique | P0, R11 et autorisation distincte | Prouver verrou exclusif, pause/reprise et annulation sûres par configuration. Sans preuve, garder le mode réel fermé. |
| R13 · 4 · Géométrie et réparation | P1, R5 et R9 | Composants isolés, normales, intersections, épaisseurs, échelle, orientation et décimation. Comparer avant/après, enregistrer paramètres et nouvelle version. Étendre progressivement XYZ, PCD, E57, GLB/glTF et 3MF avec tests dédiés. |
| R14 · 4 · Reprise CAO | P2, R13 | Plans, cylindres, sphères, axes, trous, entraxes, sections et profils corrigibles. Tester import STEP/STP et exports STL/OBJ/DXF/STEP selon moteur, FCStd conditionnel. Distinguer solide facetté et historique paramétrique. |
| R15 · 5 · Qualité dimensionnelle | P1, R4 et R9 | Comparer original, nominal, reconstruction et reproduction. Recalage manuel puis ICP optionnel, cartographie, rapport exportable et tests sur écarts connus. |
| R16 · 6 · Passeport maintenance | P1, R6 et R15 | Relier interventions, nomenclature, remplacements, coûts et contrôles au bon exemplaire. Visa humain qualifié obligatoire pour usage critique ou réglementé. |
| R17 · 6 · Production étendue | P2, R6 et MVP-13b pour tranchage | Réutiliser profils et bibliothèque. Tester FDM. Résine, laser et CNC seulement après validation du procédé et de la préparation CAM. Aucun parcours CNC généré automatiquement. |
| R18 · 6 · Assistance facultative | P2, R16 | Évaluer familles de pièces et suggestions matière sur jeu autorisé. Documenter erreurs et refus, choix humain, désactivation sans perte de données. Aucune donnée envoyée par défaut. |

**Ticket Cloud séparé** — après R7, référencer le commit Community qualifié, reprendre ses composants et tests, mesurer la compatibilité de l’agent. Calcul hébergé, collaboration, lots, historique centralisé et rapports restent à arbitrer dans le dépôt privé. Aucun accès Cloud requis pour les workers LAN.

### Recette et risques de décision

1. Créer un dossier en français puis le retrouver en anglais, sans dupliquer le projet.
2. Importer les trois formats et vérifier les empreintes des fichiers restitués.
3. Manipuler le modèle sur ordinateur et mobile, libérer les ressources au changement de version.
4. Sur cube numérique de côté 20 mm, mesurer 20 et 20√3 mm à ±0,01 mm sur sommets connus. Tester aussi pouces, origine décalée et échelle inconnue. Ce seuil concerne le calcul synthétique uniquement.
5. Comparer cube fermé, face manquante, arête à trois faces et doublons. Ne pas conclure à la fabricabilité sur ces contrôles seuls.
6. Retrouver v1 et v2 après restauration. Une réparation ou un nouveau calibrage ne modifie jamais v1.
7. Vérifier le lien équipement/projet et les refus inter-machines, y compris via URL directe et événements après retrait de droits.
8. Créer un travail sur la version validée, le planifier dans le Gantt et exporter le modèle. Vérifier l’absence de commande sur les simulateurs et la continuité des travaux autonomes.

Pour R7, ajouter tests unitaires, API, React et intégration au contrôle npm run check. Tester cinq imports concurrents à la limite du quota, interruption réseau, disque plein, saturation CPU et redémarrage. Comparer latence p95 de supervision au témoin à vide, viser moins de 20 % de dégradation et zéro perte d’état. Revoir les budgets si ce seuil échoue. Aucun de ces résultats futurs n’est acquis.

Pour R15, [ICP](https://www.open3d.org/docs/release/tutorial/pipelines/icp_registration.html) affine un préalignement, avec normales cibles en point-plan. Conserver transformation et couverture. Sur échantillon de surface défini, publier moyenne des distances absolues, maximum, RMS (racine de la moyenne des carrés), zones hors tolérance et zones non observées. Séparer ces résultats de l’erreur des seuls points appariés par ICP. Bloquer les conclusions si symétrie ambiguë, étalon absent ou incertitude trop grande. Indiquer caméra, calibration, résolution et biais d’acquisition. Aucune certification métrologique.
