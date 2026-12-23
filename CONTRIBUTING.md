# Contribuer à FabCore

FabCore est développé en français : code commenté, documentation, commits et PR. La référence commune des contributeurs, humains ou assistants, est [AGENTS.md](AGENTS.md) : phase active, points d’entrée du code et tests de départ. Le [guide développeur](docs/DEVELOPER.md) présente l’architecture et les conventions.

En participant, vous acceptez le [code de conduite](CODE_OF_CONDUCT.md). Les issues passent par les [modèles proposés](https://github.com/enamaryn/FabCORE/issues/new/choose) : problème, amélioration ou nouvelle machine. Les contributions en anglais sont bienvenues ; le projet répond en français ou en anglais.

## Préparer l’environnement

- Node.js 24 ou 26 (`engines` : `>=24 <27`) et npm.
- `npm ci` à la racine installe le serveur, l’interface et les workspaces `connectors/*` et `packages/connector-sdk`.
- PostgreSQL 16 ou plus est facultatif en développement. Sans base, FabCore utilise `state.json`. Les tests PostgreSQL s’exécutent seulement si `FABCORE_TEST_DATABASE_URL` est défini (base jetable).

```sh
npm ci
npm run build:web  # construit l’interface React servie sur /app
npm run dev        # serveur avec rechargement
npm run dev:web    # interface React avec Vite, pour travailler sur web/
```

Le [guide d’exploitation](poc/README.md) décrit les variables d’environnement, l’installation LXC et la commande `fabcore`.

## Vérifier

| Commande | Contenu |
| --- | --- |
| `npm run check` | Types, lint, tests, licences, OpenAPI et build de l’interface. Obligatoire avant une PR qui touche du code. |
| `npm run test:e2e` | Parcours principaux (MVP-12.2), affichage téléphone, tablette et bureau en français et en anglais (MVP-12.3) et accessibilité WCAG 2.2 AA avec axe-core dans les deux thèmes (MVP-12.4), dans Chromium contre le vrai serveur et une machine Klipper simulée. Installer le navigateur une fois : `npx playwright-core install chromium`, ou indiquer un Chromium existant dans `FABCORE_E2E_CHROMIUM`. À lancer quand une PR touche un écran ou une route de ces parcours. |
| `npm run simulate` | [Simuler les machines sans matériel](docs/SIMULATORS.md) pour les 12 familles. |
| `node --test <fichiers>` | Tests ciblés pendant le travail. Après un échec, relancer seulement les tests concernés. |
| `npm run openapi` | Régénère `docs/api/openapi.json` après une évolution de route. |
| `node scripts/ai-context.mjs --check` | Cohérence de la carte de navigation après un déplacement de point d’entrée. |
| `git diff --check` | Espaces et fins de ligne. |

La CI rejoue `npm run check` sous Node 24 et 26 avec PostgreSQL 16, puis les parcours navigateur (`npm run test:e2e`) sous Node 24.

## Proposer une modification

1. Partir de `main` à jour, sur une branche dédiée (`feat/`, `fix/`, `docs/`…). Pas de push direct sur `main`.
2. Livrer le plus petit diff qui couvre la demande. Pas de reformatage global, de renommage en série ni de changement de dépendance sans besoin.
3. Préserver contrats, installations et données. Les connecteurs migrent progressivement, sans réécriture. Un changement de schéma PostgreSQL est une nouvelle migration dans `src/persistence/migrations/` (nom triable après la dernière, déclarée dans `migrate.ts`) ; une migration publiée n’est jamais modifiée. Les migrations vont seulement vers l’avant : le retour arrière passe par la sauvegarde prise avant la mise à jour (`fabcore rollback`).
4. Ouvrir une PR par étape, avec trois parties : **Résultat**, **Vérifications** (commandes et résultats, tests matériels restant à faire), **Reprise** (branche, commit, première action suivante). Le [modèle de PR](.github/PULL_REQUEST_TEMPLATE.md) les prépare.
5. Mettre à jour le document de suivi concerné, par exemple [MVP.md](docs/MVP.md), la [matrice de compatibilité](docs/COMPATIBILITY.md) si une capacité change, le [guide utilisateur](docs/guide/README.md) en français et en anglais si un parcours change, et le [journal des modifications](CHANGELOG.md) pour un changement notable.

Fusion et déploiement se font à la demande du propriétaire. Une fusion ne vaut pas recette matérielle : distinguer ouvert, fusionné, déployé et testé sur machine.

## Machines réelles

Aucun test automatique ni tâche de développement n’envoie d’ordre à une machine. Les essais physiques sont explicites, supervisés, sur une machine dégagée, avec un relevé du modèle, du firmware, de l’action et de l’état observé ([fiche de recette](docs/MVP-RECETTE.md)). Un arrêt logiciel ne remplace pas un arrêt d’urgence matériel.

## Ajouter une machine

Suivre le [guide « ajouter un connecteur »](docs/ADD-CONNECTOR.md) : documentation du protocole, paquet `connectors/<fabricant>`, suite de conformité, puis recette par modèle.

## Sécurité

Ne jamais committer de secret, code d’accès, jeton, fichier `state.json` ou journal de machine réel. Pour signaler une vulnérabilité, voir [SECURITY.md](SECURITY.md).

## Licence

FabCore est distribué sous [GPL-3.0](LICENSE). Toute dépendance ajoutée doit avoir une licence compatible ; `npm run check:licenses` le vérifie.
