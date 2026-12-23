# Interface du slicer local (MVP-13b.5)

Version de l’interface : **1.0.0** (`slicerInterfaceVersion` dans `src/application/slicer/index.ts`).

Ce document décrit le code réutilisable du slicer local de FabCore Community : catalogue des profils OrcaSlicer, réglages, lanceur isolé, travaux de tranchage et placement des pièces. Il sert à reprendre ce code ailleurs, par exemple dans un futur FabCore Cloud, sans le recopier ni le modifier.

Community n’a aucune dépendance envers un service Cloud. Le module n’ouvre aucune connexion réseau et ne fait aucun appel `fetch`. Un test le vérifie (`src/application/slicer/interface.test.ts`). Le tranchage n’a pas besoin de réseau. Le lanceur ne coupe pas pour autant l’accès réseau d’OrcaSlicer lui-même : il lui transmet un environnement minimal, sans aucun secret de FabCore ([étude](../research/SLICER-ORCASLICER.md)).

## Règles

- Tout appelant hors de `src/application/slicer/` importe depuis `src/application/slicer/index.ts`, jamais un fichier interne. C’est le cas du serveur (`poc/server.mjs`), des routes HTTP (`src/http/routes/slicer.ts`) et de `fabcore slicer check` (`scripts/slicer.mjs`). Le test d’interface le vérifie.
- La version suit semver :
  - **majeure** quand un appelant existant doit changer (champ retiré ou renommé, code d’erreur qui change de sens) ;
  - **mineure** pour un ajout compatible (champ facultatif, nouveau code) ;
  - **corrective** pour un changement sans effet visible.
- Le module dépend seulement de Node.js (`node:fs`, `node:path`, `node:os`, `node:child_process`, `node:crypto`, `node:zlib`), du domaine (`src/domain/mesh.ts`, `placement.ts`), de `ServiceError` et de l’inspection des modèles (`model-inspect.ts`).

## Briques

| Brique | Rôle | Entrée | Sortie |
| --- | --- | --- | --- |
| `createSlicerCatalog(dossier)` | Lit les profils système JSON d’OrcaSlicer (héritage, compatibilités) | dossier `resources/profiles` de la même version | `printers()`, `options(imprimante)` → réglages, matières, plateau (`bed`) |
| `sliceSettings(json)` | Vérifie une saisie inconnue | corps JSON | `SliceSettings` ou `slicer-settings` |
| `sliceArguments(catalogue, dossier, réglages)` | Construit la ligne de commande, sans valeur libre | réglages vérifiés | arguments OrcaSlicer ou `slicer-profile` |
| `createSlicerRunner({ command, directory, memoryLimitMb, timeoutMs })` | Lance OrcaSlicer isolé : un seul à la fois, environnement minimal, limite mémoire, délai, annulation, nettoyage | `SliceJob` (modèle, format, arguments, projet `.gcode.3mf`, `arrange`) | `SliceResult` (fichier, statistiques, `cleanup()`) |
| `createSliceJobs({ runner, catalog, profiles, library, directory })` | Travail en arrière-plan, placement à la main, rangement du résultat | modèle, réglages, placement facultatif | `SliceJobView` |
| `placementItems`, `placementMatrix`, `writePlacement` | Placement des pièces sur le plateau (MVP-13b.7) | pièces (`PlacementItem`) | matrices 3MF, 3MF transmis avec `--arrange 0` |

`library` est un `SliceStore`, soit les quatre opérations de la bibliothèque utilisées par le tranchage : `get`, `path`, `freeName`, `add`. Une autre application peut fournir son propre rangement.

## Formats

**Réglages** (`SliceSettings`, corps de `POST /api/slicer/job` avec `file` et `placement`) :

| Champ | Type | Règle |
| --- | --- | --- |
| `printer`, `process`, `filament` | texte | noms exacts des profils, compatibles entre eux ; ni `;`, ni retour à la ligne |
| `infill` | entier 0–100 | facultatif ; absent = valeur du réglage |
| `supports` | `profile`, `off`, `normal`, `tree` | facultatif ; `profile` par défaut |
| `walls` | entier 1–20 | facultatif |
| `topLayers`, `bottomLayers` | entier 0–50 | facultatif |
| `infillPattern` | une des valeurs de `infillPatterns` | facultatif |
| `supportFilament` | nom d’une matière compatible | facultatif ; différente de `filament`, refusée si `supports` vaut `off` (MVP-13b.8) |
| `supportFilamentScope` | `all`, `interface` | seulement avec `supportFilament` ; `all` par défaut |

**Placement** (`placement`, facultatif) : de 1 à 50 pièces `{ file, x, y, rotation, scale }`.

- `x`, `y` : centre de l’empreinte au sol en mm, dans le repère du plateau, à ±5 000 mm au plus.
- `rotation` : matrice 3 × 3 orthonormée directe, en vecteurs ligne comme dans le format 3MF.
- `scale` : de 0,01 à 100.

Le 3MF écrit compte au plus 3 millions de triangles.

**Travail** (`SliceJobView`) : `id`, `state` (`running`, `done`, `failed`, `cancelled`), `source`, `settings`, `placement`, `startedBy`, `startedAt`, `finishedAt`, `result`, `error`. `result` contient le fichier rangé et les estimations d’OrcaSlicer : `seconds`, `grams`, `layers` (ou `null`), et `changes` (changements de matière) quand il y en a.

**Fichier produit** : `.gcode.3mf` pour les profils Bambu Lab (`BBL`), G-code texte pour les autres. OrcaSlicer 2.5.4 ne produit pas de `.bgcode`. Le fichier est rangé avec son origine (`LibraryFile.slice`) : source, réglages, nombre de pièces, matière des supports et estimations.

## Codes d’erreur

`slicerErrors` donne chaque code avec son statut HTTP. Les textes affichés sont dans `web/locales/<langue>/library.json` (`slice.errors`).

| Code | Statut | Sens |
| --- | --- | --- |
| `slicer-unavailable` | 503 | slicer non configuré, ou OrcaSlicer impossible à lancer |
| `slicer-settings` | 400 | saisie refusée |
| `slicer-placement` | 400 | placement refusé |
| `slicer-profile` | 409 | profil absent ou incompatible (aussi OrcaSlicer -5, -16, -17, -18) |
| `slicer-busy` | 409 | un tranchage est déjà en cours |
| `slicer-cancelled` | 409 | annulé par son auteur ou un administrateur |
| `slicer-failed` | 422 | échec sans cause reconnue |
| `slicer-outside-bed` | 422 | pièce hors du plateau (-50, -51, -52, -102) |
| `slicer-unprintable` | 422 | rien à imprimer, souvent une pièce qui ne touche pas le plateau (-100) |
| `slicer-memory` | 422 | mémoire insuffisante (-14, ou limite `FABCORE_SLICER_MEMORY_MB` atteinte) |
| `slicer-timeout` | 422 | délai `FABCORE_SLICER_TIMEOUT_S` dépassé |
| `slicer-scripts` | 422 | le modèle demande un script de post-traitement, jamais exécuté (-19) |
| `slicer-mixed-temperature` | 422 | matières aux températures trop éloignées (-62) |
| `model-unreadable` | 422 | modèle illisible (-6) |
| `model-not-sliceable` | 400 | fichier sans géométrie (3MF déjà tranché, par exemple) |
| `mesh-too-large` | 413 | plus de 3 millions de triangles placés |

## Tests

| Test | Ce qu’il couvre |
| --- | --- |
| `src/application/slicer/interface.test.ts` | version, codes d’erreur complets et traduits, aucune dépendance réseau, appelants passant par l’interface |
| `src/application/slicer/slicer.test.ts` | catalogue, réglages, arguments, lanceur (environnement, mémoire, délai, annulation), travaux |
| `src/domain/placement.test.ts`, `web/test/placement.test.ts` | maillages STL/3MF, matrices, 3MF écrit puis relu |
| `poc/slicer-http.test.mjs` | routes, droits, placement transmis |
| `poc/slicer-offline.test.mjs` | parcours complet hors ligne avec le vrai lanceur (MVP-13b.6) |

Les formats réels (arguments, fichiers produits, codes de retour) ont été vérifiés avec OrcaSlicer 2.5.4. Une nouvelle version d’OrcaSlicer demande de refaire ces essais avant de changer la version installée par `fabcore slicer install`.
