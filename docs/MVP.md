# Phase 2 · MVP — produit utilisable au quotidien

**Point du 13 décembre 2026.** Le [POC](POC-BILAN.md) est clôturé depuis le 22 novembre. Le [plan de migration](MIGRATION-MVP.md) décrit les travaux techniques. La [fiche de recette](MVP-RECETTE.md) ajoutée par [#168](https://github.com/enamaryn/FabCORE/pull/168) définit les essais à réaliser avant la bascule. Une fusion ne confirme ni le déploiement ni la validation sur machine.
Objectif ([prompt d’origine](../MASTER_PROMPT_ORIGIN.md#phase-mvp--produit-utilisable)) : un produit assez fiable pour un usage réel, sans repousser la sécurité ni les autorisations.

Le découpage suit la même convention que le [POC](POC.md#lire-ce-plan) : étapes `MVP-xx`, sous-étapes `MVP-xx.y`, états `À faire` · `En cours` · `Ouvert` · `Fusionné` · `Déployé` · `Testé matériel` · `Reporté`. L’ordre des étapes est l’ordre de travail recommandé. MVP-00 est un préalable bloquant.

Recherche initiale, abandonnée le 14 décembre 2026 avec les comptes cloud constructeur : [Bambu Cloud et comptes multiples](protocols/BAMBU-CLOUD.md), [pilote #79](https://github.com/enamaryn/FabCORE/issues/79). Le pilote demandé après l’urgence #78 ne signifie pas que le socle SaaS multisite du MVP est implémenté.

## Vue d’ensemble

| Étape | Contenu | État |
| --- | --- | --- |
| MVP-00 | Cadrage et décisions d’architecture | En cours |
| MVP-01 | Socle technique et migration TypeScript | En cours : outillage/contrats fusionnés, connecteurs en migration |
| MVP-02 | Interface complète de la maquette UX/UI | En cours |
| MVP-03 | Installation, mise à jour et administration | En cours |
| MVP-04 | Comptes, rôles et permissions | Fusionné (recette à faire) |
| MVP-05 | Connecteurs P0 validés modèle par modèle | En cours |
| MVP-06 | Supervision et pilotage | En cours |
| MVP-07 | Caméras | En cours |
| MVP-08 | Notifications et alertes | À faire |
| MVP-09 | Historique et fichiers | En cours |
| MVP-10 | Agent local et FabCore Cloud | À faire |
| MVP-10b | Comptes constructeur multiples et parc mixte LAN/cloud | Retiré (14 décembre 2026) |
| MVP-11 | Offre professionnelle et tarification | À faire |
| MVP-12 | Sécurité, accessibilité et qualité | À faire |
| MVP-13 | Open source et documentation | À faire |
| MVP-14 | Bêta et recette de sortie | À faire |

## MVP-00 · Cadrage

En cours. Décisions acquises synthétisées dans le [bilan](POC-BILAN.md) ; choix d’outillage acceptés dans les [décisions d’architecture](adr/README.md) (PR #100/#101). Matériel prioritaire : P2S LAN et deux CC2 ; versions firmware exactes à relever.

- [x] MVP-00.1 Bilan du POC ([POC-11](POC.md#poc-11--clôture-du-poc-et-passage-au-mvp)) : [conservé, migré et différé](POC-BILAN.md#conserver-migrer-différer).
- [x] MVP-00.2 Architecture · **décidé** : TypeScript strict sur Node.js LTS, monolithe modulaire, migration progressive module par module depuis le POC (pas de réécriture), tests verts à chaque étape. Les connecteurs du POC sont repris, pas réécrits.
- [x] MVP-00.3 Persistance · **décidé** : PostgreSQL en auto-hébergement comme en cloud (un seul chemin de code), installé par l’installateur, avec reprise du `state.json` du POC.
- [x] MVP-00.4 Interface et temps réel · **décidé** : React pour l’interface définitive ([MVP-02](#mvp-02--interface-complète-de-la-maquette-uxui)), SSE à la place de l’interrogation toutes les deux secondes.
- [x] MVP-00.5 Modèle d’hébergement · **décidé** :
  - Auto-hébergement gratuit, sans compte cloud, limité à **10 machines**.
  - Au-delà : **offre professionnelle** avec compte FabCore Cloud, connexion cloud constructeur ou agent local selon les capacités, et abonnement ([MVP-11](#mvp-11--offre-professionnelle-et-tarification)).
- [ ] MVP-00.6 Priorité des connecteurs et liste du matériel de recette disponible.
- [x] MVP-00.7 Licence et modèle économique · **décidé** : le code reste sous GPL-3.0. L’offre professionnelle vend le service FabCore Cloud et tout ce qui l’accompagne (hébergement, agent relié au compte, accès à distance, multi-ateliers, sauvegardes, support). La limite de 10 machines est le réglage de l’édition auto-hébergée, pas une protection technique.
- [x] MVP-00.8 Modèle de connexion · **révisé le 14 décembre 2026** : connexions **LAN uniquement** (mode LAN et/ou mode Développeur des machines), sans compte cloud constructeur ni jeton ; une seule organisation, un seul site, un seul atelier. Décision d’origine du 19 novembre 2026, remplacée : priorité aux connexions cloud lorsque les capacités requises sont validées ; une machine utilise **un seul mode configuré, LAN ou cloud**, sans connexion parallèle ni basculement automatique. Le parc peut mélanger ces modes et plusieurs comptes du même constructeur, sur plusieurs sites et fermes. La disponibilité des API reste à vérifier par marque/modèle. Le socle organisation/site/ferme et les comptes constructeur font partie du MVP.

## MVP-01 · Socle technique et migration TypeScript

En cours. MIG-01 et MIG-02 sont fusionnés. Le socle Fastify et OpenAPI, le stockage PostgreSQL avec import JSON et les événements SSE sont intégrés. La recette de la candidate doit encore confirmer la restauration et le retour arrière sur l’installation cible.

- [x] MVP-01.0 Migration vers TypeScript :
  - [x] Outillage : Node.js LTS, `tsconfig` strict, lint, formatage limité aux fichiers migrés.
  - [x] Types partagés : machine, télémétrie, capacités, événements, erreurs.
  - [x] Connecteurs du POC migrés un par un, tests existants conservés et verts (`connectors/`, MIG-02).
  - [x] Serveur HTTP et routes migrés, comportement inchangé (Fastify, #115). Une partie des gestionnaires reste en JavaScript dans `poc/server.mjs`.
- [ ] MVP-01.1 Structure du monolithe modulaire : présentation, authentification, utilisateurs, registre des machines, connecteurs, commandes, télémétrie, événements, notifications, fichiers, administration.
- [x] MVP-01.2 Persistance et migrations versionnées, avec migration des installations POC (PostgreSQL, `fabcore import`, MIG-04). Bascule d’une installation réelle à faire en recette.
- [x] MVP-01.3 API REST documentée (OpenAPI), contrôlée en CI.
- [x] MVP-01.4 Temps réel (SSE ou WebSocket) sécurisé (`/api/events` réservé aux sessions, MIG-05).
- [ ] MVP-01.5 Isolation des connecteurs : délais, reconnexions et erreurs indépendants par machine.
- [x] MVP-01.6 i18n centralisée FR/EN : catalogues de traductions, dates et unités localisées, test de complétude (ICU, `web/test/components.test.mjs`).
- [ ] MVP-01.7 Application React : design system en tokens repris de [design/](../design/README.md), composants de base, thèmes sombre, clair et système, préférence par utilisateur. Fait sauf la préférence par utilisateur, aujourd’hui enregistrée dans le navigateur.
- [x] MVP-01.8 Intégration continue : tests, lint, typecheck et vérification des licences à chaque PR (Node 24 et 26, PostgreSQL 16).

## MVP-02 · Interface complète de la maquette UX/UI

En cours. Les parcours machine, console, comptes cloud et journaux ont rejoint React ([#161](https://github.com/enamaryn/FabCORE/pull/161), [#162](https://github.com/enamaryn/FabCORE/pull/162), [#163](https://github.com/enamaryn/FabCORE/pull/163)). L’ancienne interface a été retirée dans [#164](https://github.com/enamaryn/FabCORE/pull/164). La PR rapporte 394 tests réussis. Vérifier les redirections des anciens favoris et les parcours sur navigateur avec la [matrice de parité](MIG-06-PARITY.md). Au 13 décembre 2026, les écrans parc, fiche, fichiers, visualiseur, historique, notifications, accès et diagnostics existent en React, mais leurs états n’ont pas encore été revus un par un face à la maquette : les cases MVP-02.x restent ouvertes jusqu’à cette revue.

Objectif de couverture des écrans, états et parcours du [prototype](../design/prototype.html) ([revue](../design/README.md)), reliés aux données réelles, en respectant les [règles produit et interface](PRODUCT.md). Chaque écran est livré quand sa fonction serveur existe (étapes suivantes). En attendant, il affiche clairement que la fonction n’est pas disponible, sans donnée fictive présentée comme réelle. Chaque écran est vérifié en FR/EN, en thème sombre et clair, sur desktop, tablette et mobile.

- [ ] MVP-02.1 Navigation : barre latérale desktop, barre mobile (Atelier, Machines, Alertes, Plus), page « Plus ».
- [x] MVP-02.2 Connexion : compte local et Pocket ID / OIDC, avec second facteur (MVP-03.1). Essai avec le Pocket ID réel à faire en recette.
- [x] MVP-02.3 Assistant d’installation en huit étapes (Activation, Administrateur, Connexion, Notifications, SMTP, Découverte, Machines, Vérification), [parcours](../poc/README.md#première-installation-et-connexion-par-compte). Développé ; recette sur services réels à faire :
  - [x] États du jeton : saisie, expiré, refusé.
  - [x] Pocket ID / OIDC, ntfy intégré ou externe, SMTP avec authentification.
  - [x] Scan en cours, scan sans résultat, ajout manuel, nommage de deux machines identiques.
  - [x] Installation terminée et bootstrap verrouillé.
- [ ] MVP-02.4 Vue d’ensemble de l’atelier : indicateurs, machines, activité récente.
- [ ] MVP-02.5 Parc : grille, liste, filtres, parc vide, filtre sans résultat, chargement, erreur de chargement.
- [ ] MVP-02.6 Fiche machine :
  - [ ] États disponible, en fabrication, en pause, en connexion, hors ligne, en erreur, terminée.
  - [ ] Pilotage en lecture seule pour l’observateur.
  - [ ] Confirmation d’annulation et des commandes sensibles.
- [ ] MVP-02.7 Ajout manuel et découverte depuis le parc.
- [ ] MVP-02.8 Caméras : galerie, caméra agrandie, caméra indisponible.
- [ ] MVP-02.9 Fabrications : en cours, en file, terminées.
- [ ] MVP-02.10 Bibliothèque de fichiers : liste, bibliothèque vide, ajout, transfert vers une machine admissible.
- [ ] MVP-02.11 Alertes et préférences, alertes lues.
- [ ] MVP-02.12 Historique, historique vide, accès à la machine concernée.
- [ ] MVP-02.13 Utilisateurs : liste, ajout, vue en lecture seule.
- [ ] MVP-02.14 Rôles et permissions.
- [ ] MVP-02.15 Paramètres généraux (langue, thème) et paramètres des services (OIDC, ntfy, SMTP).
- [ ] MVP-02.16 Catalogue de connecteurs et association à une machine.
- [ ] MVP-02.17 Fiches par famille : résine, laser et CNC, avec vocabulaire et commandes adaptés.
- [ ] MVP-02.18 États transverses : vides, chargement, erreurs, déconnexion, permissions insuffisantes, installation incomplète.
- [ ] MVP-02.19 Écrans du POC absents de la maquette : diagnostics, AMS et CANVAS, graphique des températures, fichiers de la machine, visualiseur G-code en direct, terminal, appairage xTool et vues caméra M2.
- [ ] MVP-02.20 Recette : les quatre scénarios de revue du [design](../design/README.md#scénarios-de-revue) (première installation, incident et contrôle, fichiers et rôles, mobile et préférences) sur données réelles.

## MVP-03 · Installation, mise à jour et administration

En cours. MVP-03.1 est développé et fusionné ; il reste sa recette sur l’installation de l’utilisateur. La [CLI](../scripts/fabcore.sh) propose sauvegarde, restauration, import, mise à jour et état du service. MVP-03.2 a ajouté la rotation du jeton d’installation, la [récupération locale](../poc/README.md#récupération-locale-avec-la-commande-fabcore) d’un mot de passe ou d’un 2FA et le diagnostic `fabcore doctor` (fusionné, [#179](https://github.com/enamaryn/FabCORE/pull/179) et [#180](https://github.com/enamaryn/FabCORE/pull/180)). MVP-03.4 contrôle la réponse HTTP après une mise à jour, revient automatiquement au code et aux données d’avant en cas d’échec et ajoute `fabcore rollback` ([procédure](../poc/README.md#mise-à-jour-et-retour-arrière), fusionné, [#181](https://github.com/enamaryn/FabCORE/pull/181)). MVP-03.5 a ajouté la santé publique `/api/health`, `fabcore logs` et un `fabcore doctor` enrichi ([détails](../poc/README.md#santé-journaux-et-diagnostic), fusionné, [#182](https://github.com/enamaryn/FabCORE/pull/182)). MVP-03.6 documente la publication HTTPS derrière Zoraxy, Caddy ou Nginx ([guide](REVERSE-PROXY.md), fusionné, [#183](https://github.com/enamaryn/FabCORE/pull/183)).

### MVP-03.1 · État de la première installation

**État au 13 décembre 2026 : fusionné, recette à faire.** Livré par [#167](https://github.com/enamaryn/FabCORE/pull/167), [#172](https://github.com/enamaryn/FabCORE/pull/172) et [#173](https://github.com/enamaryn/FabCORE/pull/173). Tests automatisés réussis en CI (Node 24 et 26, PostgreSQL 16) et parcours 2FA vérifiés dans Chromium. Aucune validation sur l’installation de l’utilisateur ni avec un fournisseur Pocket ID réel : OIDC a été testé avec un fournisseur simulé.

Reste à faire pour clore le jalon :

- Recette sur une copie de l’installation : les sections [R5 (assistant), R7 (2FA) et R8 (Pocket ID)](MVP-RECETTE.md) de la feuille de recette, avec deux applications d’authentification physiques.
- Connexion OIDC et hybride avec le Pocket ID réel de l’atelier.
- L’assistant en huit écrans de [MVP-02.3](#mvp-02--interface-complète-de-la-maquette-uxui) s’appuie sur cette logique ; sa recette se fait avec les services réels.

- [x] Protéger la création du premier administrateur contre les activations concurrentes et refuser une nouvelle activation après installation ([#167](https://github.com/enamaryn/FabCORE/pull/167)).
- [x] Tester la reprise après échec de stockage, le rejet de l’ancien jeton après redémarrage simulé et la connexion de l’administrateur local. Les deux [tests du service](../src/application/bootstrap.test.ts) ont réussi sous Node 24 selon la PR. Les dépendances ont été installées pour la reprise du jalon.
- [x] Vérifier la reprise après rechargement dans Chromium et le refus HTTP `409 installed` après installation.
- [ ] Recette de l’ensemble des huit écrans de MVP-02.3, avec les services réels de la candidate.
- [x] Intégrer le choix local, hybride ou OIDC, les [règles TOTP et OIDC par compte](../poc/README.md#règles-par-identifiant), le secours administrateur avec code distinct, le contrôle du fournisseur et le passage aux tests SMTP et ntfy.

- [x] Activer le [2FA personnel par QR code](../poc/README.md#activer-le-2fa-par-qr-code) depuis le menu Compte, avec vérification du mot de passe et du premier code TOTP.

- [x] [Changer de téléphone ou désactiver le 2FA](../poc/README.md#changer-de-téléphone-ou-désactiver-le-2fa) avec le mot de passe et un code du facteur actuel.

- [x] [Codes de récupération à usage unique](../poc/README.md#codes-de-récupération-2fa) émis à l’activation et au changement de téléphone, stockés en empreintes, utilisables à la connexion et pour remplacer le téléphone, avec compteur et régénération.

### Périmètre du jalon

- [x] MVP-03.1 Logique de l’assistant de première installation (écrans en [MVP-02.3](#mvp-02--interface-complète-de-la-maquette-uxui)) : reprise après interruption, authentification locale, OIDC ou hybride, récupération d’accès, 2FA personnel avec codes de récupération, tests des services et verrouillage du bootstrap. Fusionné ; recette à faire.
- [x] MVP-03.2 CLI d’administration : `fabcore setup-token rotate`, récupération locale (`fabcore account reset-password`, `reset-2fa`), diagnostic `fabcore doctor`. Fusionné ([#179](https://github.com/enamaryn/FabCORE/pull/179), [#180](https://github.com/enamaryn/FabCORE/pull/180)) ; `fabcore doctor` vérifié sur l’installation de l’utilisateur, réinitialisations à essayer en recette.
- [x] MVP-03.3 Sauvegarde et restauration (`fabcore backup`, `fabcore restore`, contrôle `--check`, tests JSON et PostgreSQL). Retour arrière à prouver en recette.
- [x] MVP-03.4 Mise à jour avec migrations et [procédure de retour arrière](../poc/README.md#mise-à-jour-et-retour-arrière) documentée : contrôle HTTP après redémarrage, retour automatique au code et à la sauvegarde `avant-mise-a-jour`, `fabcore rollback`, refus explicite `database-newer-than-code`. Fusionné ([#181](https://github.com/enamaryn/FabCORE/pull/181)) ; mise à jour vérifiée sur l’installation de l’utilisateur, `fabcore rollback` à essayer sur la copie à la prochaine mise à jour.
- [x] MVP-03.5 Healthchecks, journaux et diagnostics système : [`/api/health`](../poc/README.md#santé-journaux-et-diagnostic) public (stockage, 200/503, sans 421), `fabcore logs` (service et machine), `fabcore doctor` enrichi (santé, relances, erreurs 24 h), utilisé par `fabcore update`. Fusionné ([#182](https://github.com/enamaryn/FabCORE/pull/182)) ; supervision Zoraxy sur `/api/health` à brancher.
- [x] MVP-03.6 HTTPS derrière reverse proxy (dont Zoraxy) documenté : [guide](REVERSE-PROXY.md) (exigences, Zoraxy vérifié sur son code 3.3.6, Caddy, Nginx, dépannage) et ligne « Accès public » de `fabcore doctor` (certificat, `Host` transmis). Fusionné (#183) ; à confirmer sur `fabcore.didrod.fr` derrière Zoraxy.
- [ ] MVP-03.7 Docker Compose en cible secondaire, en plus du LXC Debian.

## MVP-04 · Comptes, rôles et permissions

Fusionné ([#184](https://github.com/enamaryn/FabCORE/pull/184) à [#189](https://github.com/enamaryn/FabCORE/pull/189)), recette sur l’installation de l’utilisateur à faire (SMTP et Pocket ID réels). MVP-04.1 a ajouté le rôle Opérateur limité aux machines que l’administrateur coche pour chaque compte (local ou Pocket ID) ; MVP-04.2 a ajouté les groupes de machines et les types de commande par compte ; MVP-04.3 a ajouté l’assistant Pocket ID ; MVP-04.4 a ajouté invitations, désactivation et réinitialisation ; MVP-04.5 a ajouté le journal d’audit ; MVP-04.6 a vérifié les droits de chaque route. MVP-04.7 et MVP-04.8 sont retirés du MVP (une seule organisation, un seul site, un seul atelier ; connexions LAN uniquement, [#190](https://github.com/enamaryn/FabCORE/pull/190)).

- [x] MVP-04.1 Rôle Opérateur : pilotage, transfert et lancement sur les machines autorisées. L’opérateur ne voit que les machines cochées pour son compte (parc, fiches, fichiers, caméras, temps réel) ; il met en pause, reprend, arrête, déclenche l’arrêt d’urgence, chauffe, déplace, envoie, transfère et lance. Console G-code, configuration Klipper, nivellement, journaux machine et administration restent à l’administrateur. Compte local (rôle stocké, migration PostgreSQL 0002) ou groupe Pocket ID `FABCORE_OIDC_OPERATOR_GROUP` ; écran **Comptes et accès**. Rôle et machines relus à chaque requête. Fusionné (#184).
- [x] MVP-04.2 Permissions par machine, groupe de machines, type de commande et utilisateur. Groupes de machines nommés (écran **Comptes et accès**), attribuables à un opérateur en plus de machines une à une ; types de commande cochés par compte : tâche (pause, reprise, arrêt), lancement, réglages (chauffe, ventilateurs, éclairage, déplacements, laser), fichiers (envoi, suppression, transfert). Arrêt d’urgence toujours permis sur une machine attribuée. Comptes MVP-04.1 sans types enregistrés : tous permis. Vérifié côté serveur, boutons masqués selon `commands` de la session. Fusionné (#185).
- [x] MVP-04.3 Correspondance des groupes OIDC, assistant Pocket ID (découverte, test, association de l’administrateur). Section **Connexion Pocket ID** de **Comptes et accès** : réglages du client et groupes administrateur/opérateur/observateur (secret chiffré par `oidc.key`, appliqués sans redémarrage ; variables `FABCORE_OIDC_*` prioritaires), vérification par découverte, connexion d’essai sans session (identité, groupes, rôle obtenu), association du compte Pocket ID à l’administrateur local, choix du mode (local, hybride, Pocket ID seul, ce dernier exigeant un essai donnant accès administrateur). Fusionné (#186).
- [x] MVP-04.4 Gestion des utilisateurs : invitation par e-mail, désactivation, réinitialisation. Écran **Comptes et accès** : invitation d’un observateur ou opérateur (attributions comprises) par lien à usage unique de 72 h, envoyé par e-mail si SMTP est configuré, sinon affiché une fois ; l’invité choisit son mot de passe. Lien de nouveau mot de passe (24 h, ferme les sessions du compte), désactivation et réactivation (compte local ou Pocket ID, sessions coupées aussitôt), retrait du 2FA. Jetons conservés par leur empreinte. L’administrateur se récupère toujours par `fabcore account`. Fusionné (#187).
- [x] MVP-04.5 Journal d’audit des opérations sensibles. Chaque écriture de l’API (connexions par mot de passe ou Pocket ID, comptes, droits, invitations, réglages, machines, commandes, contrôles, G-code, fichiers, projets) est tracée avec son auteur, sa machine, une précision bornée (type de commande, nom de fichier…) et son issue (réussi, refusé, échoué). Jamais de mot de passe, de secret ni de corps de requête. Fichier JSON Lines `audit/audit.log` du dossier de données (droits 0600, rotation 2 Mio × 4, inclus dans les sauvegardes) ; écran administrateur **Journal d’audit** (menu du compte) avec filtres par compte, machine, issue et texte ; `fabcore logs --audit [--errors]`. Lectures et vérifications sans effet non tracées. Fusionné (#188).
- [x] MVP-04.6 Tests de permissions sur toutes les routes, flux vidéo et fichiers. Matrice automatique sur le vrai serveur (`poc/permissions-matrix.test.mjs`) : chaque route publiée dans l’OpenAPI est appelée sans session, en observateur et en opérateur (machine attribuée ou non) ; une route nouvelle doit être classée (publique, lecture, lecture machine, pilotage) sinon elle doit refuser. Corrections : projets et production de l’opérateur limités aux travaux de ses machines (et travaux sans machine) ; flux caméra ouverts coupés dès qu’une machine est retirée d’un compte, qu’un groupe change ou qu’un compte est désactivé (flux temps réel du compte désactivé fermés aussi) ; compte sans rôle (désactivé, groupe Pocket ID retiré) ne voit plus aucune machine ; commande sur une machine hors portée refusée (404) avant lecture du corps. Fusionné (#189).
- [x] MVP-04.7 **Retiré du MVP le 14 décembre 2026** : une instance FabCore = une seule organisation, un seul site, un seul atelier ; pas de multi-sites ni de multi-ateliers. Les groupes de machines (MVP-04.2) suffisent pour organiser le parc. Le besoin d’origine est renvoyé en [FD-05.1](FULL-DEVELOPPEMENT.md#fd-05--production-et-multi-ateliers). Énoncé d’origine : une organisation peut avoir plusieurs sites, chaque site plusieurs fermes/ateliers ; un gestionnaire peut être membre de plusieurs périmètres avec des droits différents. Un administrateur de site ne gagne aucun accès aux autres sites ou organisations. Préparer ces relations dès MVP-01.2.
- [x] MVP-04.8 **Retiré du MVP le 14 décembre 2026** avec les comptes cloud constructeur (FabCore fonctionne en LAN uniquement). Énoncé d’origine : affectation et délégation des comptes constructeur, compte rattaché à l’instance, responsable identifié, import et actions limités aux machines autorisées. Partager un accès FabCore ne révèle ni jeton ni identifiants constructeur. Prévoir la réaffectation du responsable et la révocation des accès.

## MVP-05 · Connecteurs P0 validés modèle par modèle

En cours. Les connecteurs disposent de scénarios de conformité. La recette par modèle et firmware reste à consigner ([#168](https://github.com/enamaryn/FabCORE/pull/168)).

Chaque connecteur déclare constructeur, modèles, firmware validé, protocole, authentification, capacités, limites et maturité (`Expérimental`, `Partiellement compatible`, `Validé`, `Non compatible`).

- [ ] MVP-05.1 Matrice de compatibilité `docs/COMPATIBILITY.md`, alimentée par la recette.
- [ ] MVP-05.2 Contrat des connecteurs stabilisé (capacités : découverte, état, événements, caméras, fichiers, lancement, pause, reprise, annulation, actions).
- [ ] MVP-05.3 Klipper/Moonraker : validé.
- [ ] MVP-05.4 Bambu Lab : P2S validée, puis A1, P1, X1. Fichiers (FTPS) et lancement. Le code MIT de [print-farm-manager](https://github.com/joeltelling/print-farm-manager) peut servir de référence pour le transfert FTPS, Elegoo SDCP et PrusaLink, avec mention de copyright en cas de reprise.
- [ ] MVP-05.5 Elegoo CC1 et CC2 : commandes et fichiers selon le protocole.
- [ ] MVP-05.6 OctoPrint : événements, caméras, commandes.
- [ ] MVP-05.7 PrusaLink : fichiers et commandes.
- [ ] MVP-05.8 Creality : K1, K1C, K1 Max, K2, K2 Plus, Ender selon firmware.
- [ ] MVP-05.9 Anycubic, QIDI Tech, Sovol, Flashforge : étude des protocoles, puis connecteurs.
- [ ] MVP-05.10 Longer (laser) : supervision, sans lancement à distance.
- [ ] MVP-05.11 Simulateurs de toutes les marques visées (Bambu Lab, Elegoo, Creality, Prusa, Anycubic, QIDI Tech, Sovol, Flashforge, Longer, xTool, Klipper, OctoPrint) pour développer et tester sans matériel. Décidé le 17 novembre 2026 ([POC-11.9](POC.md#poc-11--clôture-du-poc-et-passage-au-mvp)).
- [ ] MVP-05.12 Recette sur matériel réel pour chaque connecteur avant le statut `Validé`. Un connecteur testé seulement sur simulateur reste `Expérimental`.

## MVP-06 · Supervision et pilotage

En cours. Le cockpit React intègre la console G-code ([#162](https://github.com/enamaryn/FabCORE/pull/162)). La recette matérielle reste ouverte.

- [ ] MVP-06.1 Durée écoulée, temps restant et travail en cours pour tous les connecteurs qui les fournissent.
- [ ] MVP-06.2 Annulation d’une fabrication avec confirmation.
- [ ] MVP-06.3 Températures, ventilateurs et déplacements d’axes selon capacités, avec confirmations.
- [ ] MVP-06.4 Terminal G-code étendu aux autres connecteurs compatibles après validation.
- [ ] MVP-06.5 Vues grille et liste du parc.

## MVP-07 · Caméras

En cours. Diagnostics CC2 fusionnés dans [#166](https://github.com/enamaryn/FabCORE/pull/166). Le traitement des en-têtes MJPEG reste en revue dans [#169](https://github.com/enamaryn/FabCORE/pull/169). Le [suivi #170](https://github.com/enamaryn/FabCORE/issues/170) distingue la disponibilité caméra MQTT de la réception effective d’images. La cause du refus de connexion reste à confirmer.

- [ ] MVP-07.1 Vue globale de toutes les caméras.
- [ ] MVP-07.2 Plein écran et reconnexion automatique du flux.
- [ ] MVP-07.3 Permissions par caméra.
- [ ] MVP-07.4 Étude WebRTC pour réduire la latence et éviter le transcodage.

## MVP-08 · Notifications et alertes

À faire.

- [ ] MVP-08.1 Alertes automatiques : fabrication terminée ou en erreur, machine déconnectée ou reconnectée, température anormale, intervention requise.
- [ ] MVP-08.2 Centre de notifications dans l’interface.
- [ ] MVP-08.3 Préférences par utilisateur et par machine.
- [ ] MVP-08.4 PWA et Web Push (service worker, VAPID, gestion des abonnements, test).
- [ ] MVP-08.5 ntfy : surveillance de l’état, désactivation et reconfiguration depuis l’interface.
- [ ] MVP-08.6 Modèles d’e-mails FR/EN : invitations, alertes, sécurité.

## MVP-09 · Historique et fichiers

En cours. Les fichiers et transferts sont intégrés dans React. Voir la [matrice de parité](MIG-06-PARITY.md) pour la recette des parcours.

- [ ] MVP-09.1 Historique persistant des fabrications et événements, filtrable.
- [ ] MVP-09.2 Bibliothèque de fichiers FabCore et transfert vers plusieurs machines.
- [ ] MVP-09.3 Visualiseur : fichiers de la carte SD et des autres connecteurs lorsque leur contenu est lisible.
- [ ] MVP-09.4 Inventaire natif des fichiers pour chaque connecteur compatible : interne/cache/SD/USB, dossiers et fichiers préinstallés, indépendamment de l’émetteur. Séparer cet inventaire des copies FabCore et afficher une indisponibilité explicite si la lecture native manque. Première étude à poursuivre : CC2, dont GET_FILE_LIST/1044 reste commenté dans elegoo-link.
- [ ] MVP-09.5 Appliquer le même contrat aux futures familles résine, CNC et laser, avec formats et commandes propres ; ne pas déduire la visualisation ou le lancement d’un fichier natif du seul support G-code. Recherche, tri et pagination communs ; source du stockage et limites de chargement visibles.

## MVP-10 · Agent local et FabCore Cloud

À faire · [Ticket #30](https://github.com/enamaryn/FabCORE/issues/30). Un agent par atelier, sur Raspberry Pi ou LXC, découvre les machines et remonte leur télémétrie par une connexion sortante authentifiée. Il dessert les machines configurées en LAN lorsque le serveur central ne peut pas joindre directement leur réseau ; il n’est pas imposé quand le serveur FabCore est sur le réseau de l’atelier. Toutes les machines restent en LAN (mode LAN ou Développeur) : pas de compte cloud constructeur depuis le 14 décembre 2026, et jamais de double connexion à la même machine.

- [ ] MVP-10.1 Architecture agent / serveur et protocole de liaison.
- [ ] MVP-10.2 Appairage de l’agent avec un atelier.
- [ ] MVP-10.3 Découverte et supervision par l’agent.
- [ ] MVP-10.4 Suivi navigateur fermé et commandes relayées sans renvoi automatique.
- [ ] MVP-10.5 Reconnexion après coupure.
- [ ] MVP-10.6 Isolation entre deux ateliers qui utilisent les mêmes adresses privées.
- [ ] MVP-10.7 Pilote sur un atelier réel.

## MVP-10b · Comptes constructeur multiples et parc mixte LAN/cloud

**Retiré du MVP le 14 décembre 2026** : FabCore se connecte uniquement en LAN (mode LAN et/ou mode Développeur des machines) ; plus de comptes cloud constructeur, de jetons ni de commandes signées. Le pilote livré ([#163](https://github.com/enamaryn/FabCORE/pull/163) et suivantes) est retiré du code par une PR dédiée ; les recherches restent dans `docs/protocols/BAMBU-CLOUD*.md` pour mémoire. Les cases ci-dessous ne seront pas réalisées.

Périmètre · demandes utilisateur des 18 et 19 novembre 2026. Distinguer les comptes constructeur du compte FabCore Cloud et de l’authentification Pocket ID.

**Règle produit : un seul mode actif par machine, LAN ou cloud.** FabCore vise un maximum de fonctions via les clouds constructeur quand elles sont disponibles et validées. Une machine choisie en LAN est suivie et pilotée en LAN ; une machine choisie en cloud l’est via le compte constructeur associé. Une fonction absente du mode choisi reste indiquée indisponible : ne pas ouvrir une connexion dans l’autre mode pour la compléter.

Le parc peut être mixte : par exemple une Centauri Carbon 2 connectée via le compte cloud A et une autre CC2 en LAN, éventuellement liée à un autre compte dans l’application constructeur. Ce second compte n’est pas nécessaire à la connexion LAN FabCore. Plusieurs comptes Bambu Lab, Creality ou Elegoo peuvent être associés à une organisation ; un compte peut présenter des machines réparties sur plusieurs sites. Un compte constructeur n’est pas un site, une ferme ou un utilisateur FabCore.

Préparer le modèle de données dès MVP-01 et les droits en MVP-04 ; l’accès cloud direct doit pouvoir être livré sans attendre le développement de l’agent.

- [ ] MVP-10b.1 Écran « Comptes constructeur » : associer, nommer, reconnecter, révoquer et supprimer plusieurs comptes **du même constructeur**, avec sessions, régions et statuts indépendants. Aucun identifiant ou jeton global unique par marque. Protéger ces actions selon le périmètre organisation/site et le rôle du gestionnaire.
- [ ] MVP-10b.2 Étude puis intégration cloud Bambu Lab, Elegoo et Creality en priorité ; autres marques seulement après vérification de leurs API, conditions d’accès et compatibilités réelles. Références : [OpenBambuAPI](https://github.com/Doridian/OpenBambuAPI) et [elegoo-link](https://github.com/elegooofficial/elegoo-link). Ne pas promettre d’OAuth public ou de toutes les fonctions du logiciel constructeur.
- [ ] MVP-10b.3 Association par un parcours autorisé par le fournisseur, avec code de vérification/2FA si nécessaire ; jetons et secrets chiffrés côté serveur, jamais dans les logs, réponses publiques ou stockage navigateur. Préférer les jetons révocables, ne pas conserver le mot de passe après échange lorsqu’il n’est plus nécessaire. Gérer expiration, renouvellement, révocation et limites de débit.
- [ ] MVP-10b.4 Importer les machines de chaque compte. Détecter les doublons à partir d’une identité constructeur fiable : une machine déjà configurée en LAN ne doit pas être ajoutée une deuxième fois en cloud, et inversement. Signaler le mode actuel et proposer un changement explicite, sans fusion sur le nom ou l’IP.
- [ ] MVP-10b.5 Matrice par modèle, firmware et transport : état, températures, AMS/CANVAS, fichiers, lancement, pause/reprise, arrêt et caméras. Valider chaque fonction séparément ; un accès à la télémétrie ne prouve pas un accès au flux vidéo ou au pilotage.
- [ ] MVP-10b.6 Atelier entièrement en cloud direct, sans agent, lorsque toutes les fonctions demandées sont disponibles et testées via les clouds constructeur. Le serveur FabCore utilise les interfaces cloud authentifiées ; il ne tente pas de scanner un LAN distant.
- [ ] MVP-10b.7 Parc mixte : certaines machines en cloud, d’autres en LAN direct depuis le serveur local ou via un agent sur le réseau de l’atelier. Afficher le mode choisi, le compte constructeur le cas échéant et la dernière synchronisation ; une machine n’a jamais deux connecteurs actifs LAN/cloud.
- [ ] MVP-10b.8 Changement volontaire de mode : vérifier l’autorisation et l’absence de commande en cours, fermer l’ancienne session puis établir la nouvelle après confirmation. Préserver l’identité et l’historique. Aucun envoi parallèle, basculement implicite ni rejeu automatique d’une commande dont le résultat est inconnu.
- [ ] MVP-10b.9 Recette : parcours complet navigateur fermé et sans agent, expiration du jeton, panne cloud, perte agent, plusieurs comptes simultanés du même constructeur, plusieurs gestionnaires et parc mixte. Tester la révocation d’un compte sans perturber les autres, les permissions par compte, les identités de machines similaires et l’absence de double connexion ou de basculement automatique. Indiquer explicitement la perte de fonctionnement hors ligne d’un parcours entièrement cloud.

## MVP-11 · Offre professionnelle et tarification

À faire. Dépend de MVP-00.5, MVP-00.7 et MVP-10.

- [ ] MVP-11.1 Limite de 10 machines en auto-hébergement : comptage côté serveur, message clair à l’ajout de la 11e machine, aucune machine existante désactivée.
- [ ] MVP-11.2 Comptes FabCore Cloud : inscription et accès à l’atelier (une organisation, un site, un atelier par instance ; MVP-04.7 retiré) ; une seule interface selon les droits, sans partager les identifiants constructeur entre gestionnaires.
- [ ] MVP-11.3 Passage de l’auto-hébergement à l’offre professionnelle : association des comptes constructeur et/ou appairage de l’agent selon le besoin, reprise des machines et des réglages.
- [ ] MVP-11.0 Positionnement face à la concurrence :
  - [ ] Étude des offres existantes ([benchmark](../design/README.md#benchmark)) : SimplyPrint (cloud, relevé initial), print-farm-manager (auto-hébergé, relevé initial), Printago (production 3D, cloud et auto-hébergement annoncés ; relevé du 19 novembre 2026), OctoEverywhere, Obico et autres acteurs pertinents. Fonctions, matériel pris en charge, auto-hébergement, prix.
  - [ ] Différences de FabCore à mettre en avant (sécurité et rôles, open source, auto-hébergement gratuit, caméras, lasers et CNC) et fonctions attendues absentes du plan (par exemple tranchage dans le cloud).
  - [ ] Décider si la file d’impression avec répartition automatique, la validation par l’opérateur entre deux impressions et le mode écran mural (aujourd’hui en [FD-05](FULL-DEVELOPPEMENT.md#fd-05--production-et-multi-ateliers)) remontent dans le MVP pour les fermes d’impression.
  - [ ] Approfondir Printago : plusieurs comptes par constructeur, modes par modèle/firmware, rôles multisites, files et routage matière, tranchage cloud, maintenance et auto-hébergement. Comparer sa tarification par tâches simultanées à nos hypothèses sans confondre le nombre de machines et le débit de production. Vérifier ses limites par essai avant d’annoncer une différence FabCore.
  - [ ] Décisions reportées dans le plan (MVP ou [développement complet](FULL-DEVELOPPEMENT.md)).
- [ ] MVP-11.4 Grille tarifaire (par machine, par atelier ou par paliers) et période d’essai, en s’appuyant sur MVP-11.0.
- [ ] MVP-11.5 Abonnement et paiement via un prestataire, factures.
- [ ] MVP-11.6 Isolation des données entre clients, sauvegardes du cloud.
- [ ] MVP-11.7 Conditions d’utilisation, politique de confidentialité et conformité RGPD.
- [ ] MVP-11.8 Inclure [O.D.I.N. / RunsOdin](../design/README.md#odin--runsodin--relevé-du-19-novembre-2026) dans l’analyse de MVP-11.0 avec Printago, SimplyPrint et print-farm-manager : offres et licence, maintenance, OIDC/RBAC, maturité des protocoles, inventaire natif et organisation multisite. Confirmer les informations contradictoires entre pages tarifaires avant de les exploiter.

## MVP-12 · Sécurité, accessibilité et qualité

À faire.

- [ ] MVP-12.1 Audit sécurité : CSRF, SSRF, WebSocket, flux vidéo, secrets, limitation des tentatives.
- [ ] MVP-12.2 Tests de non-régression des parcours principaux.
- [ ] MVP-12.3 Tests responsive (desktop, tablette, mobile) et i18n.
- [ ] MVP-12.4 Accessibilité WCAG 2.2 AA dans les deux thèmes.

## MVP-13 · Open source et documentation

À faire.

- [ ] MVP-13.1 Licence confirmée selon MVP-00.7, après vérification des licences des dépendances.
- [ ] MVP-13.2 `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md`, `CHANGELOG.md`.
- [ ] MVP-13.3 Modèles d’issues et de PR.
- [ ] MVP-13.4 Documentation utilisateur et guide d’installation FR/EN.
- [ ] MVP-13.5 Documentation développeur et guide des connecteurs.
- [ ] MVP-13.6 Vérification du nom (dépôts, domaines, marques), sans valeur juridique.

## MVP-14 · Bêta et recette de sortie

À faire.

- [ ] MVP-14.1 Bêta Community sur un atelier auto-hébergé, toutes machines en LAN (mode LAN ou Développeur), sans compte constructeur, sans abonnement et sans fonction Pro ([prompt maître V3](../MASTER_PROMPT.md#8-parcours-de-référence-du-mvp)) ; les droits par machine, groupe et type de commande sont vérifiés sur le parc réel.
- [ ] MVP-14.2 Critères de sortie : parcours du [résultat recherché](../MASTER_PROMPT_ORIGIN.md#21-résultat-recherché) réalisable de bout en bout.
- [ ] MVP-14.3 Bilan et cadrage du [développement complet](FULL-DEVELOPPEMENT.md).

Pilote de compte constructeur Bambu (abandonné le 14 décembre 2026, voir MVP-10b) : [gestion et journaux](CLOUD-ACCOUNTS.md), proposé sur `feat/cloud-accounts`. Les comptes du POC restent globaux à l’administrateur ; les permissions déléguées restent à implémenter au MVP (MVP-04.8) ; pas d’organisations ni de sites multiples.
