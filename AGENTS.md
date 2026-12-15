# Travailler sur FabCore

**Phase active · MVP.** [Prompt maître V3](MASTER_PROMPT.md) · [Règles produit](docs/PRODUCT.md).

Community gère un atelier par instance et se connecte aux machines exclusivement en LAN. Le multi-atelier est une piste Pro. Pour Pro, ne développer aucune intégration cloud constructeur, même expérimentale, sans validation explicite de l’API tierce par le constructeur concerné dans le cadre d’un partenariat.

POC clôturé. [Bilan](docs/POC-BILAN.md) · [Plan de migration](docs/MIGRATION-MVP.md) · [Périmètre MVP](docs/MVP.md).

## Accès direct — lire ceci avant d'explorer le dépôt

Ce fichier est la référence commune pour les assistants. Choisir le sujet ci-dessous, ouvrir le symbole et son test ; ne pas parcourir tout le code pour retrouver ces points d'entrée. La carte détaillée et les guides se chargent seulement si nécessaire.

| Sujet | Point d'entrée | Test de départ |
| --- | --- | --- |
| CC2 : session et fichiers | `connectors/elegoo/src/monitor.ts` → `createCC2Services` ; `files.ts` → `createCC2Files` ; adaptateurs `poc/elegoo*.mjs` | `connectors/elegoo/test/monitor.test.ts`, `poc/cc2-native-files.test.mjs` |
| P2S LAN (mode Développeur) | `connectors/bambu/src/monitor.ts` → `createP2SMonitor`, `files.ts` → `createP2SFiles` ; adaptateur `poc/bambu.mjs` ; `poc/manual-controls.mjs` ; comptes cloud retirés le 14 déc. 2026, purge `src/application/cloud-cleanup.ts` → `removeCloudData` | `connectors/bambu/test/monitor.test.ts`, `poc/bambu-auth-http.test.mjs`, `src/application/cloud-cleanup.test.ts` |
| Éditeur configuration Klipper | `connectors/moonraker/src/config.ts` → `createMoonrakerConfig` ; UI `web/src/components/config/KlipperConfigPanel.tsx` | `connectors/moonraker/test/config.test.ts`, `poc/klipper-config-http.test.mjs`, `web/test/klipper-config.test.mjs` |
| Nivellement 4 points / planéité (Klipper) | `connectors/moonraker/src/tramming.ts` → `createMoonrakerTramming`, `trammingPoints` ; route `poc/server.mjs` → `handleTramming` ; UI `web/src/components/tramming/TrammingPanel.tsx` | `connectors/moonraker/test/tramming.test.ts`, `poc/tramming-http.test.mjs`, `web/test/tramming.test.mjs` |
| Moonraker : états, fichiers, commandes et terminal | `connectors/moonraker/src/index.ts` → `createMoonrakerServices` ; adaptateur `poc/moonraker.mjs` | `connectors/moonraker/test/connector.test.ts`, `poc/files.test.mjs`, `poc/terminal.test.mjs` |
| Creality OS LAN | `connectors/creality/src/index.ts` → `createCrealityMonitor` et `poc/creality.mjs` | `connectors/creality/test/monitor.test.ts`, `poc/creality.test.mjs`, `src/application/connector-conformance-creality.test.ts` |
| OctoPrint / PrusaLink | `connectors/octoprint/src/index.ts` → `createOctoPrintServices` ; `connectors/prusalink/src/index.ts` → `createPrusaLinkServices` ; adaptateurs `poc/octoprint.mjs`, `poc/prusalink.mjs` | `connectors/octoprint/test/connector.test.ts`, `connectors/prusalink/test/connector.test.ts`, `poc/octoprint.test.mjs` |
| CC1 : SDCP et transfert | `connectors/elegoo/src/cc1.ts` → `readElegooCC1`, `requestElegooCC1` ; `upload.ts` → `createElegooFileServices` | `connectors/elegoo/test/cc1.test.ts`, `poc/elegoo.test.mjs` |
| Flashforge Adventurer 5M | `connectors/flashforge/src/index.ts` → `createFlashforgeServices` | `connectors/flashforge/test/connector.test.ts` |
| xTool M2 : session, caméra et découverte | `connectors/xtool/src/monitor.ts` → `createXToolServices` ; `camera.ts`, `media.ts`, `discovery.ts` | `connectors/xtool/test/monitor.test.ts`, `poc/xtool.test.mjs` |
| Longer Ray5 : GRBL et carte SD | `connectors/longer/src/monitor.ts` → `createRay5Services` ; `files.ts` → `createRay5FileServices` | `connectors/longer/test/connector.test.ts`, `poc/longer-ray5-controls.test.mjs` |
| Socle HTTP / OpenAPI (MIG-03) | `src/http/app.ts` → `createHttpApp` (gardes, mode brut, repli) ; toutes les routes `src/http/routes/index.ts` → `migratedRoutes` ; services et gestionnaires `handle*` dans `poc/server.mjs` ; corrélation `src/http/correlation.ts` | `src/http/app.test.ts`, `poc/routing-parity.test.mjs`, `poc/write-routes.test.mjs`, `poc/machine-writes.test.mjs`, `poc/correlation-http.test.mjs` |
| Assistant de première installation (8 étapes) | `web/src/components/setup/SetupWizard.tsx` → `SetupInstall` (avant activation), `SetupContinue` (après connexion) ; serveur `src/application/accounts.ts` → `createAccountService`, `poc/server.mjs` → `accounts.setup` | `web/test/setup-wizard.test.mjs`, `src/application/bootstrap.test.ts`, `poc/write-routes.test.mjs` |
| Droits, rôles et authentification | `src/application/accounts.ts` → `createAccountService` ; rôles, machines, groupes et types de commande `src/application/access.ts` → `machineScope`, `canOperate` ; boutons `web/src/roles.ts` → `canPilot` ; UI `web/src/components/admin/AccessPage.tsx` ; sessions dans `poc/server.mjs` → `createFabCore` ; `poc/oidc.mjs` ; assistant Pocket ID `src/application/oidc-settings.ts` → `createOidcSettings`, UI `OidcPanel.tsx` | `src/application/services.test.ts`, `poc/write-routes.test.mjs`, `poc/oidc.test.mjs`, `poc/operator-access.test.mjs`, `src/application/access.test.ts`, `poc/oidc-assistant.test.mjs`, `poc/user-management.test.mjs`, matrice `poc/permissions-matrix.test.mjs` |
| Journal d'audit (MVP-04.5) | `src/application/audit.ts` → `createAuditLog` ; capture des écritures `src/http/app.ts` (`audit`, `auditBody`) ; route `src/http/routes/audit.ts` ; UI `web/src/components/admin/AuditPage.tsx` ; `fabcore logs --audit` | `src/application/audit.test.ts`, `poc/audit-http.test.mjs`, `web/test/audit.test.ts` |
| Historique des fabrications et événements (MVP-09.1) | `src/application/history.ts` → `createHistory` (alimenté par `alerts.ts` → `observe` et par les commandes du journal d'audit, branché dans `poc/server.mjs`) ; route `src/http/routes/history.ts` → `historyRoutes` ; UI `web/src/components/HistoryPage.tsx`, filtres `web/src/history.ts` → `historyFilter` | `src/application/history.test.ts`, `poc/history-http.test.mjs`, `web/test/history.test.ts` |
| Notifications, alertes automatiques / bobine manuelle | `src/application/notifications.ts` → `createNotificationService`, `smtpSettings`, `ntfySettings` ; alertes `src/application/alerts.ts` → `createAlertMonitor` (branché dans `poc/server.mjs`), centre `alert-feed.ts` → `createAlertFeed`, route `src/http/routes/alerts.ts`, UI `web/src/components/alerts/AlertsPage.tsx`, préférences `alert-feed.ts` → `alertFilter` et `AlertFilterFields.tsx` ; push `src/application/web-push.ts` → `createWebPush`, `encryptPush`, UI `PushPanel.tsx`, `web/src/push.ts`, service worker `web/pwa/sw.js` ; écran React `web/src/components/admin/NotificationsPage.tsx` ; `machines.ts` → `createMachineMetadata` ; envoi `poc/notifications.mjs` → `sendNotification`, vérification `checkNtfy` ; surveillance `src/application/ntfy-health.ts` → `createNtfyHealth` (branchée dans `poc/server.mjs`) ; textes envoyés FR/EN `src/application/mail-templates.ts` → `renderMessage` | `src/application/services.test.ts`, `poc/notifications.test.mjs`, `src/application/alerts.test.ts`, `alert-feed.test.ts`, `poc/alerts-http.test.mjs`, `web/test/alerts.test.ts`, `src/application/web-push.test.ts`, `ntfy-health.test.ts`, `poc/ntfy-health-http.test.mjs`, `mail-templates.test.ts`, `poc/user-management.test.mjs` |
| Temps réel SSE (MIG-05) | `src/application/events.ts` → `createEventHub` ; `fleet-events.ts` → `createFleetWatcher`, `observeFleet` ; route `src/http/routes/events.ts` ; flux `handleEvents` dans `poc/server.mjs` | `src/application/events.test.ts`, `poc/events-http.test.mjs` |
| Interface React (MIG-06) | `web/src/App.tsx` → `App` ; composants `web/src/components/` ; SSE `web/src/events.ts` ; build/ressources `src/http/web-build.ts` | `web/test/`, `poc/react-pages.test.mjs` ; [parité](docs/MIG-06-PARITY.md) |
| Parc / fiche machine | `web/src/components/FleetPage.tsx`, `machine/MachineDetail.tsx` → `MachineDetail` | `web/test/cockpit.test.mjs` |
| Ajout / scan / paramètres machine (React) | `web/src/components/machines/AddMachinePage.tsx`, `MachineSettings.tsx`, `MachineForm.tsx` ; catalogue `GET /api/connectors` (`src/http/routes/machines.ts`) ; écritures `poc/server.mjs` → `machineAdmin` | `web/test/machine-admin.test.mjs`, `poc/connector-catalog-http.test.mjs`, `poc/machine-writes.test.mjs` |
| Console G-code React | `web/src/components/console/ConsolePanel.tsx` → `ConsolePanel` ; route `POST /api/machines/{id}/gcode` (`poc/server.mjs` → `handleTerminal`) ; réponses Moonraker `sendMoonrakerGcode` | `web/test/console.test.mjs`, `poc/terminal.test.mjs`, `connectors/moonraker/test/connector.test.ts` |
| Fichiers et transferts React | `web/src/components/files/FilesPanel.tsx`, `TransferDialog.tsx` ; règles de file `web/src/file-batch.ts`, listes/liens `web/src/files.ts` ; API `web/src/api.ts` | `web/test/files-*.test.*`, `web/test/transfers.test.mjs`, `poc/file-transfer.test.mjs` |
| Visualiseur G-code React (MIG-06.2.2) | `web/src/components/viewer/ViewerPage.tsx` → `ViewerPage` ; rendu `web/src/viewer/render.ts`, lecture `load.ts` ; parseur unique `poc/gcode.mjs` | `web/test/viewer.test.ts`, `poc/gcode.test.mjs` |
| Urgence logicielle | `connectors/moonraker/src/index.ts` → `emergencyStopMoonraker` ; `poc/server.mjs` → `handleCommand` ; [matrice](docs/protocols/EMERGENCY-STOP.md) | `poc/emergency-stop.test.mjs`, `poc/machine-writes.test.mjs`, `web/test/cockpit.test.mjs` |
| Commandes et chauffe | `src/domain/control.ts` → `validateControl` partagé HTTP/React ; protocole `poc/manual-controls.mjs` → `createManualControls` ; UI `web/src/components/controls/` | `web/test/controls.test.mjs`, `poc/manual-controls-http.test.mjs` |
| Planning Production autonome / prévu-réalisé | `src/application/projects.ts` → `saveWork` (parent facultatif) ; `src/http/routes/projects.ts` → `/api/production` ; [contrat](docs/protocols/PRODUCTION-PLANNING.md) | `src/application/production.test.ts`, `poc/production-http.test.mjs`, `src/application/production-executions.test.ts` |
| Projets créatifs / Kanban / travaux | `src/application/projects.ts` → `createProjectService` ; UI `web/src/components/projects/ProjectsPage.tsx` ; [périmètre](docs/protocols/PROJECT-KANBAN.md) | `src/application/projects.test.ts`, `poc/projects-http.test.mjs`, `web/test/projects.test.mjs` |
| Découverte / multi-instance | `poc/discovery.mjs` → `scanNetwork`, `detectMoonraker` | `poc/discovery.test.mjs` |
| Ajouter un connecteur / conformité (MIG-07) | `connectors/example/src/index.ts` → `exampleDefinition`, `createSimulatedBench` ; suite `src/application/connector-conformance.ts` → `connectorConformance` ; [guide](docs/ADD-CONNECTOR.md) | `src/application/connector-conformance.test.ts`, `connectors/example/test/simulator.test.ts` |
| Contrats du domaine (MIG) | `src/domain/` → `mergeOutcome` (`command.ts`), `restrictCapabilities` (`capabilities.ts`) ; adaptateur `src/application/connectors.ts` → `createTypedConnectorRegistry` | `src/domain/contracts.test.ts`, `src/application/connectors.test.ts` |
| PostgreSQL / import `state.json` (MIG-04) | configuration `src/config/database.ts` → `loadDatabaseConfig` ; `src/persistence/postgres-store.ts` → `openPostgresStore` ; `import.ts` → `importState` ; `mapping.ts` ; CLI `scripts/import-state.mjs` | `src/config/database.test.ts`, `src/persistence/mapping.test.ts`, `src/persistence/postgres.test.ts` (`FABCORE_TEST_DATABASE_URL`) |
| Commande `fabcore` (update, rollback, backup, restore, database, doctor, logs, setup-token, account) et santé `/api/health` | `scripts/fabcore.sh` → `cmd_update`, `cmd_rollback`, `cmd_logs`, `cmd_backup`, `cmd_restore`, `cmd_database_setup`, `cmd_doctor`, `cmd_account` ; `scripts/update.sh` (contrôle HTTP, retour automatique) ; route `src/http/routes/health.ts` → `healthRoutes` ; `scripts/database.mjs` (check, env) ; `scripts/admin.mjs` (jeton, récupération) ; `src/application/setup-token.ts` ; lanceurs `scripts/install.sh` | `scripts/fabcore-cli.test.mjs`, `src/http/app.test.ts`, `poc/write-routes.test.mjs` |

Autre sujet ou références actuelles avec lignes/empreintes : `node scripts/ai-context.mjs --list`, puis `node scripts/ai-context.mjs <sujet>`. Pas de numéro de ligne figé dans ce fichier. Lors d'un déplacement ou renommage, actualiser cette table et la carte détaillée.

## Reprendre une tâche

1. Vérifier dépôt, branche, état local et référence distante : `git status --short --branch`. Vérifier sur GitHub si la copie est ancienne. Préserver tout travail local ; utiliser une branche/worktree dédié pour un nouveau jalon.
2. Consulter [CODEMAP](docs/ai/CODEMAP.md), ou `node scripts/ai-context.mjs --list` puis `<sujet>`. Lire le symbole, son test et le seul document du jalon utile. Élargir aux dépendances identifiées ; ne pas relire tout le journal POC ou le prompt d'origine.
3. Si une session travaille déjà sur le sujet, reprendre sa branche ou coordonner le périmètre avant d'écrire. Un seul propriétaire par fichier ; worktrees séparés pour travaux parallèles.

## Références à la demande

- Connecteur : [guide d'ajout](docs/ADD-CONNECTOR.md), [contrat](poc/CONNECTORS.md), puis guide fabricant dans `docs/protocols/` ; [compatibilité](docs/COMPATIBILITY.md).
- Contribution et sécurité : [CONTRIBUTING](CONTRIBUTING.md), [SECURITY](SECURITY.md).
- Décisions d'architecture : [ADR](docs/adr/README.md).
- Interface : [règles produit](docs/PRODUCT.md).
- Exploitation : [guide](poc/README.md) ; [HTTPS derrière reverse proxy](docs/REVERSE-PROXY.md).
- Organisation IA/délégation : [routine](docs/ai/WORKFLOW.md) ; [relais court](docs/ai/HANDOFF.md).
- Étapes futures : [développement complet](docs/FULL-DEVELOPPEMENT.md).
- Archive V2 : `MASTER_PROMPT_ORIGIN.md`. Ses consignes de première exécution sont closes.

## Modifier et vérifier

- Livrer le plus petit diff couvrant la demande. Réutiliser interfaces et conventions ; préserver contrats, installations, données et acquis de recette. Migration progressive, sans réécriture des connecteurs.
- Aucun formatage global, renommage en série ou changement de dépendances sans besoin du jalon. Ne modifier le verrouillage que si nécessaire. Ne jamais effacer ou réécrire le travail d'une autre session.
- Avant PR : relire `git diff --stat` et `git diff`, exécuter `git diff --check` et les contrôles adaptés. Pour du code produit : `npm run check` (types, lint, tests, licences). Pour la navigation : `node scripts/ai-context.mjs --check`. Indiquer tests physiques/navigateur restant à faire.
- Si un point d'entrée change : mettre à jour `docs/ai/topics.json`, puis `node scripts/ai-context.mjs --write-map` et `--check`. La carte et les empreintes aident à naviguer ; vérifier les relations réelles dans le code.
- Sorties d'outils : bilan et erreurs utiles ; conserver les détails dans un fichier temporaire sans masquer les codes d'échec. Aucun secret dans les journaux, docs ou PR.

## Agents et livraison

Travail simple : un seul agent. Déléguer une tâche indépendante volumineuse à un spécialiste avec objectif, références, critères et périmètre courts ; deux spécialistes simultanés maximum au départ, sans sous-délégation ni débats répétés sur les décisions acquises. Profils locaux : `.codex/agents/`. Ne pas supposer leur chargement automatique dans ChatGPT Work ; y transmettre les instructions pertinentes explicitement.

Chaque jalon a sa PR et son état de reprise : branche/commit, résultat, vérifications, limites et première action suivante. Distinguer ouvert, fusionné, déployé et testé matériel. Ouvrir la PR pour revue ; fusion et déploiement sur demande. Aucune commande machine implicite dans une tâche de développement. Les profils de lecture seule ne modifient ni fichiers ni matériel ; leurs restrictions textuelles ne remplacent pas les permissions du client.
