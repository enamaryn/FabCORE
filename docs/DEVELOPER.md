# Guide développeur

Ce guide présente l’organisation du code de FabCore et les conventions à suivre pour le modifier. Il s’adresse à une personne qui découvre le dépôt. Pour installer l’environnement et proposer une PR, lire d’abord [CONTRIBUTING.md](../CONTRIBUTING.md). Pour trouver rapidement un fichier et son test, utiliser la [carte du code](ai/CODEMAP.md) ou `node scripts/ai-context.mjs <sujet>`.

## Vue d’ensemble

FabCore est un **monolithe modulaire** : un seul processus Node.js sert l’API, l’interface web et les flux temps réel, et dialogue directement avec les machines du réseau local. Les choix sont consignés dans les [décisions d’architecture](adr/README.md).

| Brique | Choix | ADR |
| --- | --- | --- |
| Langage | TypeScript strict, exécuté par Node.js 24 LTS (ou 26) | [0001](adr/0001-socle-technique.md), [0002](adr/0002-outillage.md) |
| HTTP | Fastify, schémas TypeBox, spécification OpenAPI générée et contrôlée en CI | [0002](adr/0002-outillage.md) |
| Temps réel | Server-Sent Events sur `/api/events` | [0004](adr/0004-sse.md) |
| Stockage | `state.json` par défaut, PostgreSQL 16 ou plus en option, avec migrations Kysely | [0002](adr/0002-outillage.md), [0007](adr/0007-profils-installation.md) |
| Interface | React et Vite, servie sur `/app`, installable (PWA) | [0001](adr/0001-socle-technique.md) |
| Langues | i18next, messages ICU, français source et anglais obligatoire | [0005](adr/0005-i18n.md) |
| Connecteurs | Paquets autonomes, contrat du SDK, livrés avec FabCore | [0006](adr/0006-connecteurs-autonomes.md) |

La migration depuis le POC est progressive : une partie des gestionnaires de routes vit encore dans `poc/server.mjs` et appelle les services TypeScript. Une responsabilité n’a jamais deux implémentations actives ([ADR 0003](adr/0003-frontieres.md)).

## Arborescence

```text
src/domain/          types et règles purs : machine, capacités, télémétrie, commande, événement, erreur
src/application/     cas d’usage : comptes, droits, alertes, historique, bibliothèque, projets, notifications
src/persistence/     PostgreSQL (Kysely), migrations versionnées, import de state.json
src/http/            Fastify : gardes de sécurité, routes, OpenAPI, corrélation des requêtes
src/config/          lecture et validation de la configuration
packages/connector-sdk/   contrat public des connecteurs et utilitaires injectés
connectors/<famille>/     un paquet par famille de machines (bambu, elegoo, moonraker, octoprint…)
poc/                 serveur historique encore actif (server.mjs), adaptateurs des connecteurs
web/                 interface React : src/, locales/, test/, pwa/
scripts/             commande fabcore, installation, simulateurs, outils de CI
docs/                documentation produit, protocoles, ADR, guides
```

Les dépendances vont dans un seul sens : `http`, `persistence` et `config` dépendent de `application`, qui dépend de `domain`. Les connecteurs n’importent que `packages/connector-sdk`. Le lint refuse les imports qui violent ces frontières.

## Parcours d’une requête

1. **Gardes** (`src/http/app.ts`, `createHttpApp`) : hôte connu, origine exacte pour toute écriture (CSRF), taille et type du corps, limitation de débit, en-têtes de sécurité.
2. **Route** (`src/http/routes/*.ts`, toutes déclarées dans `routes/index.ts`) : schéma TypeBox, puis appel du service ou du gestionnaire `handle*` de `poc/server.mjs`.
3. **Droits** (`src/application/access.ts`) : rôle Administrateur, Opérateur ou Observateur, machines et types de commande attribués. Les droits se vérifient côté serveur, jamais seulement dans l’interface.
4. **Connecteur** : la commande passe au connecteur de la machine. Son résultat distingue *accepté*, *confirmé* par la supervision et *inconnu*. Aucune commande n’est rejouée automatiquement.
5. **Journal d’audit** : toute écriture `POST /api/*` est tracée avec son auteur et son issue, sans corps ni secret (`src/application/audit.ts`).
6. **Événements** : les changements d’état sont diffusés en SSE (`src/application/events.ts`) et l’interface se met à jour sans rechargement.

Le serveur ne renvoie pas de texte affiché : il renvoie des **codes** et des paramètres que l’interface traduit.

## Ajouter ou modifier une route

1. Déclarer la route dans le fichier de `src/http/routes/` du domaine concerné, avec ses schémas.
2. Mettre le contrôle d’accès dans le service (`src/application/`), pas dans la route.
3. Classer la route dans la matrice des permissions `poc/permissions-matrix.test.mjs` : le test échoue tant qu’une route de l’OpenAPI n’y figure pas.
4. Régénérer la spécification : `npm run openapi` (`docs/api/openapi.json`). La CI vérifie qu’elle est à jour.
5. Ajouter les codes d’erreur nouveaux dans `web/locales/fr/codes.json` et `web/locales/en/codes.json`.

## Données et migrations

- Sans `FABCORE_DATABASE_URL`, l’état est un fichier `state.json` (droits `0600`) dans `FABCORE_DATA`. Avec PostgreSQL, le même modèle est stocké en base ; les fichiers (bibliothèque, journaux, alertes, clés) restent dans `FABCORE_DATA`.
- Un changement de schéma est une **nouvelle** migration dans `src/persistence/migrations/`, déclarée dans `src/persistence/migrate.ts`. Une migration publiée n’est jamais modifiée et les migrations vont seulement vers l’avant.
- Un nouveau champ de l’état doit être lu par `mapping.ts` et repris par l’import `import.ts`. Les tests `src/persistence/*.test.ts` utilisent PostgreSQL si `FABCORE_TEST_DATABASE_URL` désigne une base jetable.
- Préserver les données existantes : une installation mise à jour doit démarrer avec son ancien `state.json` ou sa base.

## Interface web

- Point d’entrée `web/src/App.tsx`, composants par domaine dans `web/src/components/`, appels API dans `web/src/api.ts`, événements dans `web/src/events.ts`.
- Respecter les [règles produit et interface](PRODUCT.md) : thèmes sombre et clair, mobile, tablette, accessibilité, mesures réelles uniquement. Le rafraîchissement du parc ne doit jamais effacer une saisie en cours.
- Tout texte affiché passe par les catalogues `web/locales/fr/` et `web/locales/en/`. Le test `web/test/components.test.mjs` vérifie que chaque clé existe dans les deux langues.
- Les boutons de pilotage suivent `web/src/roles.ts` (`canPilot`), mais le serveur reste seul juge.
- `npm run dev:web` lance Vite avec rechargement ; `npm run build:web` produit l’interface servie par le serveur.

## Connecteurs

Un connecteur traduit le protocole local d’une famille de machines vers le contrat commun : lecture d’état, sonde d’identité, commandes, et selon les capacités prouvées, fichiers, caméra, terminal et contrôles manuels. Suivre le [guide « ajouter un connecteur »](ADD-CONNECTOR.md), le [contrat détaillé](../poc/CONNECTORS.md) et l’[index des protocoles](protocols/README.md).

Règles à ne pas transgresser :

- connexion en **réseau local uniquement** pour Community, aucun cloud constructeur ([règles produit](PRODUCT.md)) ;
- aucune commande envoyée à l’ouverture, à la reconnexion ou au démarrage ;
- une valeur inconnue vaut `null`, une capacité non prouvée n’est pas déclarée ;
- les secrets (codes LAN, clés API) restent côté serveur.

Les [simulateurs](SIMULATORS.md) (`npm run simulate`) reproduisent les 12 familles sans matériel. La suite de conformité `src/application/connector-conformance.ts` vérifie qu’un connecteur respecte le contrat.

## Tests

| Emplacement | Contenu |
| --- | --- |
| `src/**/*.test.ts` | Domaine, services, persistance, socle HTTP |
| `connectors/*/test/` | Protocoles des connecteurs avec réponses simulées |
| `poc/*.test.mjs` | Parcours HTTP contre le vrai serveur : droits, écritures, fichiers, sécurité |
| `web/test/` | Composants React, règles de l’interface, traductions |
| `scripts/*.test.mjs` | Commande `fabcore`, simulateurs |

`npm test` lance tout avec `node --test`. Pendant le travail, lancer seulement les fichiers concernés : `node --test src/application/history.test.ts`. Avant une PR qui touche du code : `npm run check` (types, lint, tests, licences, OpenAPI, build de l’interface).

Aucun test automatique ne touche une machine réelle. Les essais physiques sont décrits dans la [recette du MVP](MVP-RECETTE.md) et consignés dans la [matrice de compatibilité](COMPATIBILITY.md).

## Documentation à tenir à jour

| Changement | Document |
| --- | --- |
| Comportement visible ou parcours | [Guide utilisateur](guide/README.md), en français et en anglais |
| Commande d’exploitation, variable d’environnement | [Guide d’installation](guide/README.md), [guide d’exploitation détaillé](../poc/README.md) |
| Avancement d’un jalon | [MVP.md](MVP.md) |
| Capacité d’un connecteur | [COMPATIBILITY.md](COMPATIBILITY.md), guide du protocole |
| Point d’entrée déplacé | `docs/ai/topics.json`, puis `node scripts/ai-context.mjs --write-map` |
| Changement notable | [CHANGELOG.md](../CHANGELOG.md) |
| Décision d’architecture | Nouvel [ADR](adr/README.md) |
