# Ajouter un connecteur

Guide pas à pas pour brancher une nouvelle famille de machines. Il complète [le contrat des connecteurs](../poc/CONNECTORS.md), qui reste la référence détaillée, et s’appuie sur le [connecteur d’exemple simulé](../connectors/example/src/index.ts). Objectif : un contributeur lance les tests et ajoute un connecteur simulé sans lire tout le serveur.

**Périmètre** — Community prend en charge les connexions machine en LAN exclusivement. Le cloud constructeur est réservé à une éventuelle offre Pro. Avant tout développement, appliquer les [conditions de partenariat](PRODUCT.md#community-et-professionnel).

Ajouter le profil au [banc de simulation](SIMULATORS.md) dès son entrée dans le catalogue.

## Ce qu’un connecteur fait, et ne fait pas

Un connecteur traduit le protocole d’un fabricant vers le contrat commun : lecture d’état, sonde d’identité, commandes déclarées et, si elles existent, fichiers, caméra, terminal et contrôles manuels. Il ne décide ni des droits, ni des confirmations, ni de la persistance : le serveur s’en charge.

Règles qui ne se négocient pas :

- **Aucune commande implicite.** Rien n’est envoyé à l’ouverture, à la reconnexion ou au démarrage du serveur.
- **Aucun rejeu.** Une réponse perdue reste d’issue inconnue ; la commande n’est jamais renvoyée automatiquement.
- **Rien d’inventé.** Une valeur non remontée vaut `null`. Une capacité non prouvée n’est pas déclarée.
- **Une session par machine.** `forget` ferme celle d’une machine, `close` les ferme toutes et interdit toute réouverture.
- **Secrets côté serveur.** Codes d’accès, clés API et jetons ne sortent ni vers le navigateur ni dans le journal.

Pas de plugin tiers chargé dynamiquement : un connecteur est livré avec FabCore, dans ce dépôt (MIG-07.2).

## 1. Documenter le protocole

Avant d’écrire du code, créer `docs/protocols/<FABRICANT>-<TRANSPORT>.md` : modèles couverts, transport, authentification, messages utilisés et sources (documentation du constructeur, projets de référence). Distinguer découverte, connexion authentifiée et supervision. Ne jamais déduire une commande d’un autre modèle ou d’un mapping commenté. Aucun secret, code LAN ou jeton dans ce fichier. Ajouter une ligne dans [l’index des protocoles](protocols/README.md).

## 2. Créer le paquet

```text
connectors/<fabricant>/
  package.json        nom @fabcore/connector-<fabricant>, version 0.0.0, private, GPL-3.0
  src/index.ts        protocole : lecture, sonde, commandes, sessions
  test/*.test.ts      scénarios propres au protocole, réponses simulées
```

Partir de `connectors/example/`, ou du connecteur existant qui partage le même transport (HTTP : `octoprint`, `prusalink`, `moonraker` ; MQTT : `elegoo`, `bambu` ; WebSocket : `xtool`, `elegoo/src/cc1.ts` ; TCP : `longer`). Après création du dossier, lancer `npm install` pour enregistrer le nouveau workspace dans `package-lock.json`.

Le paquet n’importe ni `poc/` ni `src/` : le lint le refuse (ADR 0003). Les utilitaires partagés (lecture JSON bornée, validation d’origine, chemins, multipart) arrivent par les ports de [`@fabcore/connector-sdk`](../packages/connector-sdk/src/index.ts), injectés par l’adaptateur.

## 3. Écrire les services

Le modèle minimal est `createExampleServices` :

| Méthode | Contrat |
| --- | --- |
| `read(machine, { signal })` | Renvoie `status`, `issue`, `nozzle`, `bed`, `progress` (0–100) et `file`. Inconnu : `null` pour les températures, `''` pour le fichier. Machine injoignable : `status: 'offline'` avec un `issue`. |
| `probe(machine, options)` | Renvoie `{ ok, issue }`, plus `serial` (et `fingerprint`) si l’identité est vérifiée avant enregistrement. |
| `command(machine, action)` | `true` = accepté, `false` = refusé avec certitude, exception = issue inconnue. Jamais de rejeu ; aucune commande sans rapport frais. |
| `forget(id, changed)` | Ferme la session de cette machine seulement. |
| `close()` | Ferme tout ; un appel tardif répond hors ligne sans rouvrir de connexion. |

Statuts reconnus : `ready`, `printing`, `paused`, `done`, `error`, `offline`. Tout autre statut devient `unknown`. Un `issue` est un code stable en minuscules (`connection`, `elegoo-print`, `bambu-authorization`…) ; ajouter sa traduction sous `issue` dans `web/locales/fr/codes.json` et `web/locales/en/codes.json`. Un texte libre du firmware n’est jamais un `issue` : l’adaptateur typé le remplace par `connector.issue-unrecognized`.

Fonctions facultatives, à fournir seulement si elles sont prouvées : `files` (`list`, `download`, `upload`, `start`, éventuellement `downloadOriginal`), `camera`, `gcode` pour le terminal, `emergencyStop` (méthode distincte, jamais un repli sur `stop`), `controlState`/`request` pour les contrôles manuels. Leurs contrats sont dans [CONNECTORS.md](../poc/CONNECTORS.md).

## 4. Déclarer la définition

Ajouter un adaptateur `poc/<fabricant>.mjs` qui injecte les ports partagés, puis une entrée dans `definitions` de [`poc/connectors.mjs`](../poc/connectors.mjs). `exampleDefinition` montre la forme attendue :

- `model` : nom affiché. `form` : formulaire d’ajout. `http` convient aux API locales avec clé ; un nouveau formulaire demande une évolution de `web/src/components/machines/MachineForm.tsx`.
- `profile` : suivre le [contrat v1](../poc/CONNECTORS.md#contrat-interne-v1) et le schéma `ConnectorProfile`. Déclarer explicitement la découverte, le lancement de fichier, les limites et la maturité. Commencer avec `experimental` et `validatedFirmware: []`.
- `configure(data, existing)` : valide la saisie côté serveur. Adresse IPv4 privée uniquement (`localConnector`) ou origine HTTP validée (`httpConnector`). Un secret vide conserve l’ancien.
- `load(options)` : importe le protocole au premier accès et accepte des doubles injectés par `options` pour les tests.
- Capacités : `camera`, `commands` et `commandActions`, `files`, `retainedOnly`, `projects`, `externalFilament`, `terminal`, `filaments`, `temperatures`, `printJob`, `controls`, `fileFamily`, `storages`, `unreadStorages`. Une capacité absente vaut `false`. Un connecteur à fichiers déclare les supports qu’il lit (`storages`) et ceux qu’il ne lit pas (`unreadStorages`), et chaque fichier listé porte son `storage` ([contrat](../poc/CONNECTORS.md)). Une nouvelle famille (résine, CNC…) n’hérite ni du visualiseur ni du lancement G-code : déclarer ses formats et sa méthode de lancement après preuve. Temporisation : `live`, `interval` (ms), `verify`.

Le manifeste typé est produit et validé par `connectorManifest` ([`src/application/connectors.ts`](../src/application/connectors.ts)) ; `src/application/connectors.test.ts` échoue si la déclaration est invalide.

## 5. Passer la suite de conformité

Le contrôle des méthodes couvre automatiquement chaque entrée du registre. Pour les essais comportementaux, copier uniquement le banc et l’appel à `connectorConformance` de [`src/application/connector-conformance.test.ts`](../src/application/connector-conformance.test.ts) en `connector-conformance-<fabricant>.test.ts` et remplacer la définition et le banc par ceux du connecteur. Le banc fournit les doubles de transport via `options`, deux machines, les secrets à surveiller et quatre sondes : `unreachable`, `loseNextResponse`, `received`, `connections`.

La suite [`connectorConformance`](../src/application/connector-conformance.ts) vérifie :

| Cas | Attendu |
| --- | --- |
| Manifeste | Valide ; `command`, `emergencyStop`, `files`, `gcode`, `camera` présents si et seulement si déclarés. |
| Saisie | Saisie valide acceptée, adresses publiques et identifiants mal formés refusés. |
| Ouverture et lecture | Aucune commande à l’ouverture ; lecture conforme au schéma `Telemetry` ; hors ligne sans valeur inventée. |
| Isolation | Une commande ne traverse pas vers une autre machine ; `forget` rouvre une session pour cette machine seulement. |
| Fermeture | Après `close`, aucune réouverture ni connexion. |
| Commandes | Action non déclarée refusée avant le transport ; réponse perdue = `unknown`, reçue une seule fois. |
| Journal | Les secrets des machines n’apparaissent pas dans les traces. |

Ajouter ensuite les scénarios propres au protocole dans `connectors/<fabricant>/test/` : décodage, refus natifs, délais, reconnexion sans anciennes valeurs, fichiers confinés et flux libérés à l’annulation. Pour une session persistante, reprendre les cas de `connectors/bambu/test/lifecycle.test.ts`.

```sh
node --test src/application/connector-conformance*.test.ts connectors/<fabricant>/test/*.test.ts
npm run check
```

## 6. Mettre à jour la documentation

- [Matrice de compatibilité](COMPATIBILITY.md) : nouvelle ligne, toutes les cellules en **Code**.
- [CONNECTORS.md](../poc/CONNECTORS.md) : tableau de couverture et particularités du protocole.
- `docs/ai/topics.json` puis `node scripts/ai-context.mjs --write-map` et `--check` ; ligne de la table d’accès direct dans `AGENTS.md`.
- OpenAPI : inchangé tant qu’aucune route n’évolue. Sinon `npm run openapi` et `node scripts/openapi.mjs --check`.

## 7. Recette par modèle

Un connecteur fusionné n’est pas validé. Après déploiement demandé, dérouler sous supervision, sur la machine réelle : identité et ajout, lecture continue, perte et retour de liaison, fichiers sans lancement, puis chaque commande déclarée. Relever date, modèle, firmware exact (ou « non relevé »), mode, action, réponse native et état observé dans la [fiche de recette](MVP-RECETTE.md). Passer ensuite les cellules concernées à **Matériel** dans la matrice. Une commande non confirmée sur la machine reste hors des capacités annoncées.

## Versionnement du contrat

Les paquets `connectors/*` et `@fabcore/connector-sdk` sont des workspaces privés en `0.0.0` : leur version suit celle de FabCore, sans publication npm. Une modification du contrat met à jour ensemble les types du domaine (`src/domain/connector.ts`, `capabilities.ts`), l’adaptateur typé, tous les connecteurs concernés, leurs tests, la suite de conformité et, si une route publique change, OpenAPI. Le SDK public, l’isolation des plugins et un catalogue externe sont reportés au [développement complet](FULL-DEVELOPPEMENT.md).
