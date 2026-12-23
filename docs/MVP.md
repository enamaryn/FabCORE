# Phase 2 · MVP — produit utilisable au quotidien

**Point du 14 décembre 2026.** Le [POC](POC-BILAN.md) est clôturé depuis le 22 novembre. Le [plan de migration](MIGRATION-MVP.md) décrit les travaux techniques. La [fiche de recette](MVP-RECETTE.md) ajoutée par [#168](https://github.com/enamaryn/FabCORE/pull/168) définit les essais à réaliser avant la bascule. Une fusion ne confirme ni le déploiement ni la validation sur machine.
Objectif du [prompt maître V3](../MASTER_PROMPT.md) · livrer un outil quotidien fiable et sécurisé. Les pistes Pro ne conditionnent pas la bêta Community.

Le découpage suit la même convention que le [POC](POC.md#lire-ce-plan) : étapes `MVP-xx`, sous-étapes `MVP-xx.y`, états `À faire` · `En cours` · `Ouvert` · `Fusionné` · `Déployé` · `Testé matériel` · `Reporté`. L’ordre des étapes est l’ordre de travail recommandé. MVP-00 est un préalable bloquant.

Le [pilote cloud Bambu](CLOUD-ACCOUNTS.md) est archivé depuis son retrait par [#190](https://github.com/enamaryn/FabCORE/pull/190). Les conditions d’un éventuel partenariat Pro figurent dans [les règles produit](PRODUCT.md#community-et-professionnel).

## Vue d’ensemble

| Étape | Contenu | État |
| --- | --- | --- |
| MVP-00 | Cadrage et décisions d’architecture | En cours |
| MVP-01 | Socle technique et migration TypeScript | En cours : outillage/contrats fusionnés, connecteurs en migration |
| MVP-02 | Interface complète de la maquette UX/UI | En cours |
| MVP-03 | Installation, mise à jour et administration | Développement terminé, recette sur site à faire |
| MVP-04 | Comptes, rôles et permissions | Fusionné (recette à faire) |
| MVP-05 | Connecteurs P0 validés modèle par modèle | En cours |
| MVP-06 | Supervision et pilotage | Développement terminé, recettes R12.13 et R12.15 à faire |
| MVP-07 | Caméras | 07.1 à 07.3 fusionnés, recette R12.14 à faire ; 07.4 à faire |
| MVP-08 | Notifications et alertes | Développement terminé, recette R9 à faire |
| MVP-09 | Historique et fichiers | En cours |
| MVP-10 | Agent local et FabCore Cloud | Piste Pro à cadrer |
| MVP-10b | Cloud constructeur | Retiré de Community · Pro sous condition de partenariat |
| MVP-11 | Offre professionnelle et tarification | À faire |
| MVP-12 | Sécurité, accessibilité et qualité | 12.1 à 12.4 fusionnés ; recettes R4.7, R4.8 et R13.4 à faire |
| MVP-13 | Open source et documentation | 13.2 à 13.5 fusionnés, captures des guides en revue ; 13.6 : contrôles de marque et de domaines à faire |
| MVP-13b | Slicer local Community | En cours : 13b.1 à 13b.4 fusionnés, 13b.9 (installation) ouvert, 13b.7 en cours ; module facultatif approuvé le 23 décembre 2026 |
| MVP-14 | Bêta et recette de sortie | À faire |

## MVP-00 · Cadrage

En cours. Décisions acquises synthétisées dans le [bilan](POC-BILAN.md) ; choix d’outillage acceptés dans les [décisions d’architecture](adr/README.md) (PR #100/#101). Matériel prioritaire : P2S LAN et deux CC2 ; versions firmware exactes à relever.

- [x] MVP-00.1 Bilan du POC ([POC-11](POC.md#poc-11--clôture-du-poc-et-passage-au-mvp)) : [conservé, migré et différé](POC-BILAN.md#conserver-migrer-différer).
- [x] MVP-00.2 Architecture · **décidé** : TypeScript strict sur Node.js LTS, monolithe modulaire, migration progressive module par module depuis le POC (pas de réécriture), tests verts à chaque étape. Les connecteurs du POC sont repris, pas réécrits.
- [x] MVP-00.3 Persistance · **décidé** : PostgreSQL en auto-hébergement comme en cloud (un seul chemin de code), installé par l’installateur, avec reprise du `state.json` du POC.
- [x] MVP-00.4 Interface et temps réel · **décidé** : React pour l’interface définitive ([MVP-02](#mvp-02--interface-complète-de-la-maquette-uxui)), SSE à la place de l’interrogation toutes les deux secondes.
- [x] MVP-00.5 Modèle d’hébergement · **décidé** :
  - FabCore Community est gratuite et auto-hébergée, sans compte FabCore Cloud obligatoire. Le seuil de 10 machines reste à mettre en œuvre (MVP-11.1).
  - FabCore Professionnel est envisagé pour les besoins avancés. L’offre et son abonnement restent à préciser (MVP-11).
- [ ] MVP-00.6 Priorité des connecteurs et liste du matériel de recette disponible.
- [x] MVP-00.7 Le dépôt reste sous [GPL-3.0](../LICENSE). Les services professionnels envisagés comprennent l’hébergement, un agent local, l’accès à distance, les sauvegardes et le support. Le seuil de parc prévu est un réglage produit.
- [x] MVP-00.8 **Community** utilise uniquement le LAN pour ses machines, dans un seul atelier par instance. **Pro** pourrait proposer plusieurs ateliers et compléter le LAN par des intégrations cloud validées individuellement par les fabricants partenaires. Voir [MVP-10b](#mvp-10b--comptes-constructeur-multiples-et-parc-mixte-lancloud).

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

En cours. Les parcours machine, console et journaux ont rejoint React ([#161](https://github.com/enamaryn/FabCORE/pull/161), [#162](https://github.com/enamaryn/FabCORE/pull/162), [#163](https://github.com/enamaryn/FabCORE/pull/163)). L’ancienne interface a été retirée dans [#164](https://github.com/enamaryn/FabCORE/pull/164). La PR rapporte 394 tests réussis. Vérifier les redirections des anciens favoris et les parcours sur navigateur avec la [matrice de parité](MIG-06-PARITY.md). Au 13 décembre 2026, les écrans parc, fiche, fichiers, visualiseur, historique, notifications, accès et diagnostics existent en React, mais leurs états n’ont pas encore été revus un par un face à la maquette : les cases MVP-02.x restaient ouvertes jusqu’à cette revue. [Revue du 23 décembre 2026](MVP-02-REVUE.md) : dix cases cochées sur preuve du code et des tests, puis navigation mobile avec page « Plus » et message « réservé à l’administrateur » (02.1, 02.13, 02.18). Écarts restants : le parc, la vue d’ensemble, le catalogue de connecteurs et les familles.

Objectif de couverture des écrans, états et parcours du [prototype](../design/prototype.html) ([revue](../design/README.md)), reliés aux données réelles, en respectant les [règles produit et interface](PRODUCT.md). Chaque écran est livré quand sa fonction serveur existe (étapes suivantes). En attendant, il affiche clairement que la fonction n’est pas disponible, sans donnée fictive présentée comme réelle. Chaque écran est vérifié en FR/EN, en thème sombre et clair, sur desktop, tablette et mobile.

- [x] MVP-02.1 Navigation : barre latérale desktop, barre mobile (Atelier, Machines, Alertes, Plus), page « Plus ».
- [x] MVP-02.2 Connexion : compte local et Pocket ID / OIDC, avec second facteur (MVP-03.1). Essai avec le Pocket ID réel à faire en recette.
- [x] MVP-02.3 Assistant d’installation en huit étapes (Activation, Administrateur, Connexion, Notifications, SMTP, Découverte, Machines, Vérification), [parcours](../poc/README.md#première-installation-et-connexion-par-compte). Développé ; recette sur services réels à faire :
  - [x] États du jeton : saisie, expiré, refusé.
  - [x] Pocket ID / OIDC, ntfy intégré ou externe, SMTP avec authentification.
  - [x] Scan en cours, scan sans résultat, ajout manuel, nommage de deux machines identiques.
  - [x] Installation terminée et bootstrap verrouillé.
- [ ] MVP-02.4 Vue d’ensemble de l’atelier : indicateurs, machines, activité récente.
- [ ] MVP-02.5 Parc : grille, liste, filtres, parc vide, filtre sans résultat, chargement, erreur de chargement.
- [x] MVP-02.6 Fiche machine :
  - [x] États disponible, en fabrication, en pause, en connexion, hors ligne, en erreur, terminée.
  - [x] Pilotage en lecture seule pour l’observateur.
  - [x] Confirmation d’annulation et des commandes sensibles.
- [x] MVP-02.7 Ajout manuel et découverte depuis le parc.
- [x] MVP-02.8 Caméras : galerie, caméra agrandie, caméra indisponible.
- [x] MVP-02.9 Fabrications : en cours, en file, terminées.
- [x] MVP-02.10 Bibliothèque de fichiers : liste, bibliothèque vide, ajout, transfert vers une machine admissible.
- [x] MVP-02.11 Alertes et préférences, alertes lues.
- [x] MVP-02.12 Historique, historique vide, accès à la machine concernée.
- [x] MVP-02.13 Utilisateurs : liste, ajout, vue en lecture seule.
- [x] MVP-02.14 Rôles et permissions.
- [x] MVP-02.15 Paramètres généraux (langue, thème) et paramètres des services (OIDC, ntfy, SMTP).
- [ ] MVP-02.16 Catalogue de connecteurs et association à une machine.
- [ ] MVP-02.17 Fiches par famille : résine, laser et CNC, avec vocabulaire et commandes adaptés.
- [x] MVP-02.18 États transverses : vides, chargement, erreurs, déconnexion, permissions insuffisantes, installation incomplète.
- [x] MVP-02.19 Écrans du POC absents de la maquette : diagnostics, AMS et CANVAS, graphique des températures, fichiers de la machine, visualiseur G-code en direct, terminal, appairage xTool et vues caméra M2.
- [ ] MVP-02.20 Recette : les quatre scénarios de revue du [design](../design/README.md#scénarios-de-revue) (première installation, incident et contrôle, fichiers et rôles, mobile et préférences) sur données réelles.

## MVP-03 · Installation, mise à jour et administration

Les sept sous-étapes sont développées. La [recette sur site](MVP-RECETTE.md) reste à consigner séparément. La [CLI](../scripts/fabcore.sh) propose sauvegarde, restauration, import, mise à jour et état du service. MVP-03.2 a ajouté la rotation du jeton d’installation, la [récupération locale](../poc/README.md#récupération-locale-avec-la-commande-fabcore) d’un mot de passe ou d’un 2FA et le diagnostic `fabcore doctor` (fusionné, [#179](https://github.com/enamaryn/FabCORE/pull/179) et [#180](https://github.com/enamaryn/FabCORE/pull/180)). MVP-03.4 contrôle la réponse HTTP après une mise à jour, revient automatiquement au code et aux données d’avant en cas d’échec et ajoute `fabcore rollback` ([procédure](../poc/README.md#mise-à-jour-et-retour-arrière), fusionné, [#181](https://github.com/enamaryn/FabCORE/pull/181)). MVP-03.5 a ajouté la santé publique `/api/health`, `fabcore logs` et un `fabcore doctor` enrichi ([détails](../poc/README.md#santé-journaux-et-diagnostic), fusionné, [#182](https://github.com/enamaryn/FabCORE/pull/182)). MVP-03.6 documente la publication HTTPS derrière Zoraxy, Caddy ou Nginx ([guide](REVERSE-PROXY.md), fusionné, [#183](https://github.com/enamaryn/FabCORE/pull/183)).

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
- [x] MVP-03.7 [Docker Compose](DOCKER.md) en cible secondaire, en plus du LXC Debian. Test automatisé de première installation et de persistance après recréation des conteneurs.

## MVP-04 · Comptes, rôles et permissions

Fusionné ([#184](https://github.com/enamaryn/FabCORE/pull/184) à [#189](https://github.com/enamaryn/FabCORE/pull/189)), recette sur l’installation de l’utilisateur à faire (SMTP et Pocket ID réels). MVP-04.1 a ajouté le rôle Opérateur limité aux machines que l’administrateur coche pour chaque compte (local ou Pocket ID) ; MVP-04.2 a ajouté les groupes de machines et les types de commande par compte ; MVP-04.3 a ajouté l’assistant Pocket ID ; MVP-04.4 a ajouté invitations, désactivation et réinitialisation ; MVP-04.5 a ajouté le journal d’audit ; MVP-04.6 a vérifié les droits de chaque route. MVP-04.7 et MVP-04.8 sont retirés du MVP (une seule organisation, un seul site, un seul atelier ; connexions LAN uniquement, [#190](https://github.com/enamaryn/FabCORE/pull/190)).

- [x] MVP-04.1 Rôle Opérateur : pilotage, transfert et lancement sur les machines autorisées. L’opérateur ne voit que les machines cochées pour son compte (parc, fiches, fichiers, caméras, temps réel) ; il met en pause, reprend, arrête, déclenche l’arrêt d’urgence, chauffe, déplace, envoie, transfère et lance. Console G-code, configuration Klipper, nivellement, journaux machine et administration restent à l’administrateur. Compte local (rôle stocké, migration PostgreSQL 0002) ou groupe Pocket ID `FABCORE_OIDC_OPERATOR_GROUP` ; écran **Comptes et accès**. Rôle et machines relus à chaque requête. Fusionné (#184).
- [x] MVP-04.2 Permissions par machine, groupe de machines, type de commande et utilisateur. Groupes de machines nommés (écran **Comptes et accès**), attribuables à un opérateur en plus de machines une à une ; types de commande cochés par compte : tâche (pause, reprise, arrêt), lancement, réglages (chauffe, ventilateurs, éclairage, déplacements, laser), fichiers (envoi, suppression, transfert). Arrêt d’urgence toujours permis sur une machine attribuée. Comptes MVP-04.1 sans types enregistrés : tous permis. Vérifié côté serveur, boutons masqués selon `commands` de la session. Fusionné (#185).
- [x] MVP-04.3 Correspondance des groupes OIDC, assistant Pocket ID (découverte, test, association de l’administrateur). Section **Connexion Pocket ID** de **Comptes et accès** : réglages du client et groupes administrateur/opérateur/observateur (secret chiffré par `oidc.key`, appliqués sans redémarrage ; variables `FABCORE_OIDC_*` prioritaires), vérification par découverte, connexion d’essai sans session (identité, groupes, rôle obtenu), association du compte Pocket ID à l’administrateur local, choix du mode (local, hybride, Pocket ID seul, ce dernier exigeant un essai donnant accès administrateur). Fusionné (#186).
- [x] MVP-04.4 Gestion des utilisateurs : invitation par e-mail, désactivation, réinitialisation. Écran **Comptes et accès** : invitation d’un observateur ou opérateur (attributions comprises) par lien à usage unique de 72 h, envoyé par e-mail si SMTP est configuré, sinon affiché une fois ; l’invité choisit son mot de passe. Lien de nouveau mot de passe (24 h, ferme les sessions du compte), désactivation et réactivation (compte local ou Pocket ID, sessions coupées aussitôt), retrait du 2FA. Jetons conservés par leur empreinte. L’administrateur se récupère toujours par `fabcore account`. Fusionné (#187).
- [x] MVP-04.5 Journal d’audit des opérations sensibles. Chaque écriture de l’API (connexions par mot de passe ou Pocket ID, comptes, droits, invitations, réglages, machines, commandes, contrôles, G-code, fichiers, projets) est tracée avec son auteur, sa machine, une précision bornée (type de commande, nom de fichier…) et son issue (réussi, refusé, échoué). Jamais de mot de passe, de secret ni de corps de requête. Fichier JSON Lines `audit/audit.log` du dossier de données (droits 0600, rotation 2 Mio × 4, inclus dans les sauvegardes) ; écran administrateur **Journal d’audit** (menu du compte) avec filtres par compte, machine, issue et texte ; `fabcore logs --audit [--errors]`. Lectures et vérifications sans effet non tracées. Fusionné (#188).
- [x] MVP-04.6 Tests de permissions sur toutes les routes, flux vidéo et fichiers. Matrice automatique sur le vrai serveur (`poc/permissions-matrix.test.mjs`) : chaque route publiée dans l’OpenAPI est appelée sans session, en observateur et en opérateur (machine attribuée ou non) ; une route nouvelle doit être classée (publique, lecture, lecture machine, pilotage) sinon elle doit refuser. Corrections : projets et production de l’opérateur limités aux travaux de ses machines (et travaux sans machine) ; flux caméra ouverts coupés dès qu’une machine est retirée d’un compte, qu’un groupe change ou qu’un compte est désactivé (flux temps réel du compte désactivé fermés aussi) ; compte sans rôle (désactivé, groupe Pocket ID retiré) ne voit plus aucune machine ; commande sur une machine hors portée refusée (404) avant lecture du corps. Fusionné (#189).
- [x] MVP-04.7 Retiré du MVP Community. Une organisation, un site et un atelier par instance. Utiliser les groupes de machines. Le multi-atelier reste une possibilité Pro ([FD-05.1](FULL-DEVELOPPEMENT.md#fd-05--production-et-multi-ateliers)).
- [x] MVP-04.8 La délégation de comptes cloud constructeur est exclue de Community. Tout éventuel usage Pro est soumis à MVP-10b.

## MVP-05 · Connecteurs P0 validés modèle par modèle

En cours. Les treize profils du registre passent un contrôle structurel commun sans matériel. Le banc de simulation couvre les états et les incidents de liaison. La recette par modèle et firmware reste à consigner ([#168](https://github.com/enamaryn/FabCORE/pull/168)).

Chaque connecteur déclare constructeur, modèles, firmware validé, protocole, authentification, capacités, limites et maturité (`Expérimental`, `Partiellement compatible`, `Validé`, `Non compatible`).

- [x] MVP-05.1 [Matrice de compatibilité](COMPATIBILITY.md) publiée. L’enrichir à chaque recette et distinguer preuve matérielle, simulation et historique.
- [x] MVP-05.2 [Contrat interne v1](../poc/CONNECTORS.md#contrat-interne-v1) stabilisé. Manifestes vérifiés au démarrage, méthodes des adaptateurs contrôlées en test. La validation par modèle et firmware reste distincte.
- [ ] MVP-05.3 Klipper/Moonraker · développement et tests automatisés réalisés, [recette matérielle partielle](COMPATIBILITY.md#recette-klipper-du-14-décembre-2026). Reste à confirmer la télémétrie en fonctionnement et le pilotage supervisé avant le statut Validé.
- [ ] MVP-05.4 Bambu Lab · [P2S en recette](protocols/BAMBU-LAN.md#recette-p2s-du-14-décembre-2026). Inventaire et lecture FTPS vérifiés. Envoi, lancement classique et association AMS manuelle à confirmer sur matériel avant validation. Puis A1, P1 et X1 modèle par modèle. Le code MIT de [print-farm-manager](https://github.com/joeltelling/print-farm-manager) peut servir de référence pour le transfert FTPS, Elegoo SDCP et PrusaLink, avec mention de copyright en cas de reprise.
- [ ] MVP-05.5 Elegoo · commandes et fichiers CC1/CC2 testés sur simulateurs. [CANVAS individuel expérimental et relevé des deux CC2](protocols/ELEGOO-LAN.md#recette-du-14-décembre-2026). Recette supervisée R12.6 à terminer.
- [ ] MVP-05.6 OctoPrint · développement et [recette virtuelle](protocols/HTTP-LAN.md#octoprint-203--recette-virtuelle-du-14-décembre-2026) réalisés sur OctoPrint 2.0.3, événements SSE, MJPEG, fichiers et commandes. Validation physique R12.7 en attente.
- [ ] MVP-05.7 PrusaLink · fichiers texte et binaires, commandes liées au travail et [essais simulés](protocols/HTTP-LAN.md#prusalink--essais-simulés-du-15-décembre-2026) réalisés. Recette sur imprimante R12.8 en attente.
- [ ] MVP-05.8 Creality · [connecteur LAN expérimental](protocols/CREALITY-LAN.md) testé sur simulateur, supervision, commandes et MJPEG. Recette R12.9 à faire séparément sur K1, K1C, K1 Max, K2, K2 Plus et Ender selon firmware. Fichiers natifs et WebRTC à qualifier.
- [ ] MVP-05.9 Connecteurs LAN par modèle et firmware. Suivre les preuves dans la [matrice de compatibilité](COMPATIBILITY.md). Chaque case reste ouverte jusqu’à la recette physique.
  - [ ] MVP-05.9.1 Anycubic · Kobra S1 avec Rinkhals et Moonraker.
  - [ ] MVP-05.9.2 QIDI Tech · Plus4 avec Moonraker.
  - [ ] MVP-05.9.3 Sovol · SV08 avec Moonraker.
  - [ ] MVP-05.9.4 Flashforge · Adventurer 5M et 5M Pro avec API HTTP locale.
- [x] MVP-05.10 [Longer Ray5](protocols/LONGER-RAY5-LAN.md) · supervision et carte SD sans lancement à distance. Recette matérielle complémentaire en MVP-05.12.
- [x] MVP-05.11 [Simulateurs des 12 familles](SIMULATORS.md) · 13 profils, dont CC1 et CC2 (Bambu Lab, Elegoo, Creality, Prusa, Anycubic, QIDI Tech, Sovol, Flashforge, Longer, xTool, Klipper, OctoPrint) pour développer et tester sans matériel. Décidé le 17 novembre 2026 ([POC-11.9](POC.md#poc-11--clôture-du-poc-et-passage-au-mvp)).
- [ ] MVP-05.12 Recette sur matériel réel pour chaque connecteur avant le statut `Validé`. Un connecteur testé seulement sur simulateur reste `Expérimental`.

## MVP-06 · Supervision et pilotage

Développement terminé, recettes matérielles à faire. Le cockpit React intègre la console G-code ([#162](https://github.com/enamaryn/FabCORE/pull/162)). Tri du 15 décembre 2026 : l’arrêt avec confirmation (06.2) et les commandes de chauffe, ventilateurs et axes (06.3) existent dans la fiche machine selon les capacités ; leur recette matérielle reste à faire. Vue liste et durées estimées fusionnées dans [#219](https://github.com/enamaryn/FabCORE/pull/219) ; durées données par les machines (06.1) et console de la Longer Ray5 (06.4) fusionnées dans [#224](https://github.com/enamaryn/FabCORE/pull/224). Recettes R12.13 (durées, liste) et R12.15 (console Ray5).

- [ ] MVP-06.1 Durée écoulée, temps restant et travail en cours pour tous les connecteurs qui les fournissent. Cartes, liste et fiche affichent en priorité les durées données par la machine : écoulé de Klipper (`print_stats.total_duration`, pauses comprises), écoulé et restant d’OctoPrint (`printTime`, `printTimeLeft`) et de PrusaLink (`time_printing`, `time_remaining`), restant de la Bambu P2S (`mc_remaining_time`, en minutes). Les valeurs relevées sont prolongées dans le navigateur pendant l’impression, figées en pause, ignorées si négatives ou au-delà de 30 jours. À défaut, FabCore garde la durée écoulée depuis le début qu’il a observé (historique MVP-09.1, « au moins » si la fabrication tournait déjà à sa première lecture) et un restant **estimé** « ≈ » d’après la progression (à partir de 5 %, jamais en pause ni avec un début approximatif). CC2, CC1, Creality OS, Flashforge, xTool et Ray5 ne donnent pas de durée exploitable dans leurs connecteurs : estimation FabCore seulement. **Fusionné** ([#219](https://github.com/enamaryn/FabCORE/pull/219), [#224](https://github.com/enamaryn/FabCORE/pull/224)). Recette R12.13 à faire.
- [ ] MVP-06.2 Annulation d’une fabrication avec confirmation.
- [ ] MVP-06.3 Températures, ventilateurs et déplacements d’axes selon capacités, avec confirmations.
- [ ] MVP-06.4 Terminal G-code étendu aux autres connecteurs compatibles après validation. Console déjà présente pour Klipper, OctoPrint et Bambu P2S ; ajoutée pour la **Longer Ray5** en TCP direct (pas en ESP3D) : une ligne GRBL, au repos ou en alarme seulement, réponses (`$G`, `$$`, `[MSG:…]`) affichées et `error:N` montré comme refus. Refusés sans rien envoyer : allumage du laser (M3, M4), écritures de configuration (`$n=`, `$N…=`, `$RST`, `$I=`) et caractères temps réel (`?`, `!`, `~`). Restent sans console, faute de méthode G-code dans leur API locale : PrusaLink, Elegoo CC2 et CC1, Creality OS, Flashforge (HTTP 8898) et xTool M2. **Fusionné** ([#224](https://github.com/enamaryn/FabCORE/pull/224)). Recette R12.15 à faire.
- [ ] MVP-06.5 Vues grille et liste du parc. *Fusionné ([#219](https://github.com/enamaryn/FabCORE/pull/219))* : boutons **Cartes** et **Liste** sur le parc et la vue d’ensemble ; la liste montre machine, état, fichier, progression, temps et températures ; choix gardé par le navigateur.

## MVP-07 · Caméras

En cours. Diagnostics CC2 fusionnés dans [#166](https://github.com/enamaryn/FabCORE/pull/166) et en-têtes MJPEG dans [#169](https://github.com/enamaryn/FabCORE/pull/169) ; [suivi #170](https://github.com/enamaryn/FabCORE/issues/170) clos. La caméra de la CC2 Canvas de l’atelier, en panne matérielle (aucune image ni sous le firmware d’origine ni sous COSMOS), est réparée depuis le 22 décembre 2026 : elle peut servir à la recette. 07.1 à 07.3 fusionnés dans [#222](https://github.com/enamaryn/FabCORE/pull/222), recette R12.14 à faire.

- [x] MVP-07.1 Vue globale de toutes les caméras : écran **Caméras** (`#cameras`), aperçu rafraîchi toutes les 30 s, direct caméra par caméra ou « Tout en direct » dans la limite des 8 flux relayés par le serveur. *Fusionné ([#222](https://github.com/enamaryn/FabCORE/pull/222)).*
- [x] MVP-07.2 Plein écran du navigateur (repli « Pleine page » sans plein écran, iPhone) et reconnexion automatique : flux lu par `fetch`, gel détecté après 15 s sans image, nouvel essai à 2, 4, 8, 16 puis 30 s, reprise au retour en ligne de la machine ; aucun essai après un refus de droits. *Fusionné ([#222](https://github.com/enamaryn/FabCORE/pull/222)).*
- [x] MVP-07.3 Permissions par caméra : par compte, toutes les caméras de ses machines (par défaut) ou seulement celles cochées dans **Comptes et accès** ; refus `403 camera-forbidden` côté serveur, flux ouverts coupés au retrait. *Fusionné ([#222](https://github.com/enamaryn/FabCORE/pull/222)).*
- [x] Complément 07.1 (demande du 22 décembre 2026) : éclairage depuis l'écran **Caméras**, bouton par caméra et « Tout éclairer » / « Tout éteindre », sur les éclairages pilotables et pour les comptes autorisés aux réglages. *Fusionné ([#226](https://github.com/enamaryn/FabCORE/pull/226)).* Suite : allumer ouvre aussi le direct, le bouton change dès le clic et garde l'état demandé jusqu'à une lecture plus récente qui le confirme (P2S lente à rapporter son éclairage). *Fusionné ([#228](https://github.com/enamaryn/FabCORE/pull/228)).*
- [ ] MVP-07.4 Étude WebRTC pour réduire la latence et éviter le transcodage.

## MVP-08 · Notifications et alertes

Développement terminé, recette sur site à faire (R9.3 à R9.10). MVP-08.1 envoie les alertes automatiques par ntfy et SMTP (fusionné, y compris température anormale et intervention requise) ; MVP-08.2 les rassemble dans l’écran Alertes (fusionné) ; MVP-08.3 ajoute les préférences par compte et le routage par canal (fusionné) ; MVP-08.4 envoie les alertes en notifications push sur les appareils abonnés (fusionné) ; MVP-08.5 surveille ntfy (fusionné) ; MVP-08.6 rédige tous les messages envoyés en français et en anglais (fusionné).

- [ ] MVP-08.1 Alertes automatiques : fabrication terminée ou en erreur, machine déconnectée ou reconnectée, température anormale, intervention requise. **Fusionné** ([#195](https://github.com/enamaryn/FabCORE/pull/195)) : boucle serveur permanente (navigateur fermé compris, relevé toutes les 15 s), envoi sur les canaux ntfy et SMTP configurés pour fin de fabrication (état `done` après impression ou pause, jamais un simple retour à disponible), erreur (une fois par épisode, code natif sûr), hors ligne (après 3 relevés, jamais pour une machine jamais vue en ligne) et retour en ligne ; premier relevé sans alerte ; aucun renvoi d’une alerte refusée ; traces `alert-sent`, `alert-failed`, `alert-unrouted` dans les diagnostics. Complément **fusionné** ([#207](https://github.com/enamaryn/FabCORE/pull/207)) : **température anormale** quand une chauffe (buse, plateau…) qui avait atteint sa consigne s’en écarte de plus de 15 °C (10 °C pour le plateau) sur trois lectures de suite pendant une impression ; chauffes et consignes lues une fois par minute avec la même lecture que l’écran Contrôles, une alerte par épisode, rien pendant la montée en température ni hors impression. **Intervention requise** quand une machine passe d’impression à pause sans que FabCore l’ait demandée dans les deux minutes (fin de filament, porte, pause à l’écran). Les deux sont urgentes en push et suivent préférences et réglages d’envoi ; les réglages enregistrés avant elles les reçoivent cochées. Choix par canal et par machine : MVP-08.3.
- [ ] MVP-08.2 Centre de notifications dans l’interface. **Fusionné** ([#197](https://github.com/enamaryn/FabCORE/pull/197)) : écran **Alertes** (menu et barre mobile, badge des non lues), alertes des machines visibles par le compte (opérateur : ses machines), plus récentes d’abord, avec l’issue réelle de l’envoi (ntfy, e-mail, refusé, aucun canal) et un lien vers la machine ; « Tout marquer comme lu » par compte ; mise à jour par l’événement SSE `alert.created`. Historique borné dans `alerts/` du dossier de données (sauvegardé), sans destinataire ni secret ; `GET /api/alerts`, `POST /api/alerts/read`.
- [ ] MVP-08.3 Préférences par utilisateur et par machine. **Fusionné** ([#200](https://github.com/enamaryn/FabCORE/pull/200)) : chaque compte choisit dans **Alertes → Choisir mes alertes** les types affichés (fin, erreur, hors ligne, retour) et coupe les machines qu’il ne veut plus voir (opérateur : seulement ses machines, refus serveur sinon) ; l’administrateur choisit dans **Notifications → Envoi des alertes** les types et machines envoyés par ntfy et par e-mail. Une alerte écartée par ce routage reste dans le centre avec l’issue « non envoyée : exclue des réglages d’envoi » et la trace `alert-muted` dans Diagnostics. Réglages dans `alerts/preferences.json` et `alerts/routing.json` (sauvegardés) ; `POST /api/alerts/preferences`, `GET`/`POST /api/alerts/routing`. Par défaut, tout est affiché et envoyé.
- [ ] MVP-08.4 PWA et Web Push (service worker, VAPID, gestion des abonnements, test). **Fusionné** ([#202](https://github.com/enamaryn/FabCORE/pull/202)) : FabCore s’installe comme application (manifeste et icônes, service worker limité à `/app/`, sans cache hors ligne) ; **Alertes → Notifications sur cet appareil** abonne le téléphone ou l’ordinateur, envoie un essai et liste les appareils du compte (dix au plus). Chaque alerte part vers les appareils des comptes qui voient la machine et l’ont retenue dans « Choisir mes alertes » ; un clic ouvre la fiche machine. Chiffrement RFC 8291 et clés VAPID RFC 8292 avec `node:crypto`, sans dépendance ; clés et abonnements dans `push/` du dossier de données (sauvegardés). Le serveur n’envoie qu’aux services de notification des navigateurs (Google, Mozilla, Apple, Microsoft), jamais à une adresse locale ; un abonnement expiré (404/410) est retiré. HTTPS exigé ; sur iPhone, FabCore doit être ajouté à l’écran d’accueil (iOS 16.4 ou plus). `GET /api/push`, `POST /api/push/subscribe`, `/unsubscribe`, `/test`.
- [ ] MVP-08.5 ntfy : surveillance de l’état, désactivation et reconfiguration depuis l’interface. **Fusionné** ([#203](https://github.com/enamaryn/FabCORE/pull/203)) : le serveur vérifie ntfy (interne ou externe) toutes les 5 minutes par `GET /v1/health`, sans publier ni envoyer d’identifiants, et tient compte de l’issue des envois réels (alertes, essais). Deux échecs de suite : état « En panne », trace `ntfy-failing` dans Diagnostics et administrateurs prévenus une fois par e-mail (si SMTP est actif) et par notification push ; retour tracé `ntfy-recovered`. **Notifications → ntfy** affiche l’état (fonctionne, en panne, pas encore vérifié), la cause (injoignable, réponse anormale, envoi refusé), les derniers succès et échec, **Vérifier maintenant** (`POST /api/notifications/check`) et **Désactiver ntfy** en cas de panne. Modifier les réglages ntfy remet l’état à « pas encore vérifié ». État en mémoire, relevé à nouveau au démarrage.
- [ ] MVP-08.6 Modèles d’e-mails FR/EN : invitations, alertes, sécurité. **Fusionné** ([#205](https://github.com/enamaryn/FabCORE/pull/205)) : modèles uniques `src/application/mail-templates.ts` (`renderMessage`) pour les invitations, liens de mot de passe, alertes automatiques, panne de ntfy, essais et avis de sécurité, en texte brut. **Notifications → Langue des messages envoyés** (français par défaut, anglais) vaut pour l’atelier, par e-mail, ntfy et push ; l’interface garde la langue de chaque personne. ntfy et push reçoivent un texte court ; l’e-mail ajoute le lien vers la machine ou l’écran concerné et une signature. Avis de sécurité envoyés au compte concerné (adresse connue, SMTP actif) : mot de passe modifié par lien, compte désactivé ou réactivé, double authentification retirée par l’administrateur ou désactivée ; trace `security-mail-sent`/`security-mail-failed` dans Diagnostics, sans adresse.

## MVP-09 · Historique et fichiers

En cours. Les fichiers et transferts sont intégrés dans React. Voir la [matrice de parité](MIG-06-PARITY.md) pour la recette des parcours. MVP-09.1 (historique persistant) et MVP-09.2 (bibliothèque, envoi vers une machine) : fusionnés, recettes R12.10 et R12.11 à faire. MVP-09.3 (visualiseur pour G-code binaire et bibliothèque) : fusionné, recette R12.12 à faire. MVP-09.4 et 09.5 (inventaire natif par support, contrat commun) : fusionnés ([#225](https://github.com/enamaryn/FabCORE/pull/225)), recette R12.16 à faire.

- [ ] MVP-09.1 Historique persistant des fabrications et événements, filtrable. **Fusionné** ([#211](https://github.com/enamaryn/FabCORE/pull/211)) : écran Historique (fabrications avec issue et durée, changements d’état, alertes, commandes envoyées avec leur auteur), filtres machine, période, issue ou type et recherche, droits du compte appliqués côté serveur, stockage `history/` avec reprise après redémarrage. Recette R12.10 à faire.
- [ ] MVP-09.2 Bibliothèque de fichiers FabCore et envoi vers une machine. **Fusionné** ([#212](https://github.com/enamaryn/FabCORE/pull/212)) : écran **Bibliothèque** (dépôt, téléchargement, retrait, envoi vers une seule machine sans lancement, puis lancement facultatif confirmé), stockage `library/` du dossier de données (512 Mio par fichier, 10 Gio au total), type de machine par fichier, droits vérifiés côté serveur, envoi tracé dans l’historique. L’envoi vers plusieurs machines est retiré de Community (décision du 15 décembre 2026) : la copie entre machines ne propose plus qu’une destination. Recette R12.11 à faire.
- [ ] MVP-09.3 Visualiseur : fichiers de la carte SD et des autres connecteurs lorsque leur contenu est lisible. **Fusionné** ([#213](https://github.com/enamaryn/FabCORE/pull/213)) : le G-code binaire Prusa (`.bgcode`, `.bgc`) s’ouvre dans le visualiseur depuis la machine, la bibliothèque ou l’appareil ; il est demandé tel quel au serveur et décodé dans le navigateur (Deflate, Heatshrink, MeatPack, sommes de contrôle vérifiées). Les fichiers de la bibliothèque (sauf projets `.3mf`) ont un bouton **Visualiser**, en mode laser pour les fichiers déclarés laser. Le suivi en direct reste réservé au G-code texte, dont la position de lecture est connue. Restent hors de portée sans connecteur : carte SD d’OctoPrint (non lisible par l’API), fichiers natifs Creality et xTool (MVP-09.4). Recette R12.12 à faire.
- [ ] MVP-09.4 Inventaire natif des fichiers pour chaque connecteur compatible : interne/cache/SD/USB, dossiers et fichiers préinstallés, indépendamment de l’émetteur. Séparer cet inventaire des copies FabCore et afficher une indisponibilité explicite si la lecture native manque. *Fusionné ([#225](https://github.com/enamaryn/FabCORE/pull/225)).* Chaque connecteur déclare les supports qu’il lit (`storages`) et ceux qui existent sur la machine sans être lus (`unreadStorages`) ; chaque fichier listé porte son support. L’onglet **Fichiers** affiche « Inventaire lu sur la machine », les supports non lus, une colonne et un filtre **Support**, et renvoie vers la **Bibliothèque** pour les copies FabCore. Supports lus : Klipper et profils Moonraker (mémoire interne, sous-dossiers compris), OctoPrint (stockage local ; carte SD de l’imprimante non lue), PrusaLink (clé USB, mémoire interne, carte SD selon le modèle), P2S (stockage de la machine et dossier `cache/`), CC2 (mémoire interne par la méthode 1044 ; clé USB non lue), Ray5 (carte SD ; mémoire flash non lue). CC1 : copies FabCore seulement, marquées « Copie FabCore ». Creality OS, Flashforge et xTool M2 : « Inventaire des fichiers indisponible », aucune liste supposée. Étude CC2 : la méthode 1044 (`storage_media: "local"`) est déjà utilisée en natif ; aucune valeur `storage_media` pour l’USB n’est confirmée, donc pas d’essai à l’aveugle. Creality (WebSocket 9999) et Flashforge (HTTP 8898) ont des méthodes de liste citées par des bibliothèques communautaires, non vérifiées : à étudier sur machine avant tout code. Recette R12.16.
- [ ] MVP-09.5 Appliquer le même contrat aux futures familles résine, CNC et laser, avec formats et commandes propres ; ne pas déduire la visualisation ou le lancement d’un fichier natif du seul support G-code. Recherche, tri et pagination communs ; source du stockage et limites de chargement visibles. *Fusionné ([#225](https://github.com/enamaryn/FabCORE/pull/225)).* Le manifeste refuse un connecteur à fichiers sans support déclaré, des copies FabCore présentées comme stockage natif et un support à la fois lu et non lu. Le bouton **Visualiser** n’apparaît que pour les familles FDM et laser et les formats dont FabCore a le lecteur (G-code texte, `.bgcode`, `.3mf` sur une machine à projets) ; le lancement reste lié à `fileStart`. Recherche, tri, filtre par support et pagination sont communs ; la limite de chargement (300 fichiers les plus récents) est renvoyée par l’API et affichée. Le guide [Ajouter un connecteur](ADD-CONNECTOR.md) décrit ce contrat pour une nouvelle famille.

## MVP-10 · Agent local et FabCore Cloud

Piste Pro à cadrer · [Ticket #30](https://github.com/enamaryn/FabCORE/issues/30). Un agent local pourrait relier le LAN de l’atelier à FabCore Cloud par une connexion sortante authentifiée. Aucune dépendance aux clouds constructeurs. Community doit rester utilisable en autonomie.

- [ ] MVP-10.1 Architecture agent / serveur et protocole de liaison.
- [ ] MVP-10.2 Appairage de l’agent avec un atelier.
- [ ] MVP-10.3 Découverte et supervision par l’agent.
- [ ] MVP-10.4 Suivi navigateur fermé et commandes relayées sans renvoi automatique.
- [ ] MVP-10.5 Reconnexion après coupure.
- [ ] MVP-10.6 Isoler les données des clients. Si le multi-atelier Pro est retenu, tester aussi les ateliers qui partagent les mêmes plages IP privées.
- [ ] MVP-10.7 Pilote sur un atelier réel.

## MVP-10b · Comptes constructeur multiples et parc mixte LAN/cloud

**Retiré de Community. Développement Pro conditionnel.** Aucun développement, prototype ou réemploi du pilote cloud avant validation explicite, par chaque constructeur concerné, d’une API tierce dans le cadre d’un partenariat. Le code historique et la documentation publique ne constituent pas une autorisation.

Si un accord est obtenu, consigner sa référence et son périmètre avant d’ouvrir un jalon Pro dédié. Préciser les modèles, fonctions et droits couverts. Évaluer alors la gestion des secrets, la révocation, la détection des doublons LAN et les essais par firmware. Conserver un seul transport actif par machine et ne jamais renvoyer automatiquement une commande par l’autre transport.

Les anciens lots MVP-10b.1 à MVP-10b.9 sont [archivés dans l’historique](https://github.com/enamaryn/FabCORE/blob/4ecf61bafe519531f52d31393eccf6f66d27dc3c/docs/MVP.md#L218-L238). Ils ne sont plus au programme de la bêta.

## MVP-11 · Offre professionnelle et tarification

À cadrer. Voir MVP-00.5 et MVP-00.7. Étudier l’agent local séparément des partenariats constructeur.

- [ ] MVP-11.1 Limite de 10 machines en auto-hébergement : comptage côté serveur, message clair à l’ajout de la 11e machine, aucune machine existante désactivée.
- [ ] MVP-11.2 Définir les comptes FabCore Cloud et les droits professionnels. Évaluer le multi-atelier Pro sans le rendre obligatoire.
- [ ] MVP-11.3 Préparer la reprise des machines LAN, des réglages et des droits lors d’un passage de Community à Pro. Étudier l’appairage de l’agent si nécessaire. Aucun compte constructeur requis.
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

Développement terminé. Recettes R4.7, R4.8 et R13.4 à faire.

- [x] MVP-12.1 Audit sécurité : CSRF, SSRF, WebSocket, flux vidéo, secrets, limitation des tentatives. *Fusionné ([#229](https://github.com/enamaryn/FabCORE/pull/229)).* [Rapport](SECURITY-AUDIT.md) : toutes les écritures publiées refusent une origine absente ou étrangère, hôte inconnu refusé, en-têtes de sécurité partout, aucun secret dans les lectures, aucun point WebSocket, test `poc/security-audit.test.mjs` sur toutes les routes de l’OpenAPI. Corrigé : la limite de connexion s’applique par identifiant (8 essais par minute, plafond commun de 30) et un compte qui ouvre des sessions en série ne ferme plus celles des autres. Recette R13.4.
- [x] MVP-12.2 Tests de non-régression des parcours principaux. *Fusionné ([#231](https://github.com/enamaryn/FabCORE/pull/231)).* `npm run test:e2e` (`e2e/parcours.e2e.mjs`) rejoue dans Chromium, en français, contre le vrai serveur et une machine Klipper simulée : installation en 8 étapes avec première machine et verrouillage du jeton, connexion refusée puis acceptée, envoi d’un fichier sans lancement, lancement seulement après confirmation du plateau (annulation sans effet), travail planifié sur une machine sans lancement, opérateur limité à sa machine sans console ni administration, événement du lancement dans l’historique, déconnexion. Job `e2e` de la CI sous Node 24. Hors champ : matériel réel, caméra, Pocket ID, notifications réelles (recettes R7 à R13).
- [x] MVP-12.3 Tests responsive (desktop, tablette, mobile) et i18n. *Fusionné ([#232](https://github.com/enamaryn/FabCORE/pull/232)).* `e2e/affichage.e2e.mjs` ouvre 19 écrans (parc, ajout, bibliothèque, caméras, alertes, projets, production, historique, sécurité, diagnostics, journal d’audit, notifications, accès, fiche machine et ses onglets) sur téléphone (360 px), tablette (768 px) et bureau (1280 px), en français et en anglais : titre présent, aucun défilement horizontal, aucun élément coupé hors d’une zone défilante, navigation du bas sur téléphone seulement, aucun texte français en anglais ; bascule de langue depuis le menu du compte, conservée au rechargement. Corrigé : sur téléphone, un long nom de machine dans une liste déroulante élargissait Historique, Diagnostics et Journal d’audit au-delà de l’écran, et l’en-tête de l’onglet Fichiers débordait de son cadre. Libellé du menu du compte « Ajouter un observateur » renommé « Comptes et accès » (« Accounts and access »). Reste à voir sur un vrai téléphone : recette R4.7.
- [x] MVP-12.4 Accessibilité WCAG 2.2 AA dans les deux thèmes. *Fusionné ([#233](https://github.com/enamaryn/FabCORE/pull/233)).* `e2e/accessibilite.e2e.mjs` passe axe-core (règles WCAG 2.0, 2.1 et 2.2 niveaux A et AA) sur l’écran de connexion, 21 écrans et trois états ouverts (menu du compte, confirmation de lancement, nouvelle fabrication), en thème sombre et clair, sur ordinateur et téléphone ; puis vérifie au clavier que chaque élément atteint par Tab montre son focus. Corrigé : contraste du texte secondaire de la console en thème clair ; nom accessible du logo et du bouton de langue alignés sur le texte visible ; Gantt de production et Kanban défilables au clavier ; cible de dépôt du Gantt retirée de l’arbre d’accessibilité (la fiche du travail reste l’accès au clavier) ; focus visible sur les champs date. axe-core (MPL-2.0, test seulement) ajouté à la liste des licences avec l’accord du 23 décembre 2026. Reste humain : lecteur d’écran et navigation complète au clavier, recette R4.8.

## MVP-13 · Open source et documentation

Documentation fusionnée ([#230](https://github.com/enamaryn/FabCORE/pull/230)). Captures d’écran des guides en revue. Reste : contrôles de marque et de domaines par le porteur du projet.

- [x] MVP-13.1 [Licence GPL-3.0](../LICENSE) retenue. Maintenir le contrôle des licences des dépendances en CI.
- [x] MVP-13.2 `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md`, `CHANGELOG.md`. *Fusionné (#230).* [Code de conduite](../CODE_OF_CONDUCT.md) et [journal des modifications](../CHANGELOG.md) ajoutés, CONTRIBUTING relié.
- [x] MVP-13.3 Modèles d’issues et de PR. *Fusionné (#230).* Problème, amélioration, nouvelle machine, signalement privé ; modèle de PR Résultat, Vérifications, Reprise (`.github/`).
- [x] MVP-13.4 Documentation utilisateur et guide d’installation FR/EN. *Fusionné (#230).* [Guides](guide/README.md). Captures d’écran FR/EN avec données fictives, produites par `node e2e/captures.mjs` : en revue.
- [x] MVP-13.5 Documentation développeur et guide des connecteurs. *Fusionné (#230).* [Guide développeur](DEVELOPER.md) ; [guide des connecteurs](ADD-CONNECTOR.md) livré par MIG-07.
- [ ] MVP-13.6 Vérification du nom (dépôts, domaines, marques), sans valeur juridique. [Relevé](NAME-CHECK.md) fusionné (#230) ; marques INPI/EUIPO/WIPO et domaines à vérifier par le porteur du projet.

## MVP-13b · Slicer local Community

À développer en fin de MVP, avant la recette de sortie. Priorité basse. Community doit pouvoir préparer une impression FDM entièrement hors ligne. Cette première version servira de base à FabCore Cloud pour les professionnels.

- [x] MVP-13b.1 Évaluer OrcaSlicer en ligne de commande. Mesurer mémoire, temps de calcul et taille des fichiers sur les installations prises en charge. Prévoir un processus local isolé, des limites de ressources et l’annulation sans bloquer la supervision. Fusionné ([#236](https://github.com/enamaryn/FabCORE/pull/236)) : [étude OrcaSlicer 2.5.4](research/SLICER-ORCASLICER.md), mesures sur x86-64 de 1 à 4 vCPU ; décision de l’utilisateur (23 décembre 2026) : continuer avec un module facultatif, désactivé par défaut (2 vCPU et 1,5 Go de RAM en plus). Mesures sur le LXC réel et arm64 à faire.
- [x] MVP-13b.2 Importer un STL ou un 3MF contenant un maillage exploitable. Si l’archive contient uniquement du G-code déjà tranché, expliquer pourquoi il faut le modèle source. Ne pas exécuter les scripts embarqués. Fusionné ([#237](https://github.com/enamaryn/FabCORE/pull/237)) : la bibliothèque accepte `.stl`, lit STL et 3MF sans extraction (`src/application/model-inspect.ts`), refuse un STL abîmé, explique un 3MF déjà tranché sans maillage et signale un script de post-traitement sans jamais l’exécuter ; un modèle non tranché n’est proposé à aucune machine.
- [x] MVP-13b.3 Choisir machine, buse, matière et profil d’impression. Permettre de régler qualité, remplissage et supports. Conserver le modèle source pour préparer des variantes par machine. Fusionné ([#238](https://github.com/enamaryn/FabCORE/pull/238)) : configuration facultative `FABCORE_SLICER_*`, catalogue des profils OrcaSlicer (imprimantes, réglages et matières compatibles, héritage et conditions), réglages vérifiés (remplissage, supports), lanceur isolé (un tranchage à la fois, environnement minimal, limite mémoire, délai, annulation, nettoyage), `GET /api/slicer` et `/api/slicer/options`. Essai réel avec OrcaSlicer 2.5.4 : CC2, P2S (`.gcode.3mf`) et MK4S tranchés, annulation en 2,6 s. L’écran de choix est livré avec 13b.4 ; le modèle source reste dans la bibliothèque. Résistance (parois, couches pleines, motif de remplissage) ajoutée avec 13b.4.
- [x] MVP-13b.4 Prévisualiser le résultat, présenter les estimations de durée et de matière disponibles puis enregistrer le fichier compatible dans la bibliothèque. Vérifier les droits et séparer tranchage, transfert et lancement confirmé. Fusionné ([#240](https://github.com/enamaryn/FabCORE/pull/240)) : bouton « Préparer pour une machine » sur un modèle de la bibliothèque (imprimante et buse, réglage, matière, supports, remplissage, parois, couches pleines, motif ; dernier choix mémorisé par imprimante dans le navigateur), tranchage en arrière-plan (`/api/slicer/job`, un seul à la fois, annulable par son auteur ou un administrateur), fichier produit rangé dans la bibliothèque avec son origine et les estimations d’OrcaSlicer (durée, matière, couches), visualiseur G-code pour la prévisualisation. Bambu Lab : `.gcode.3mf` ; autres : G-code texte (OrcaSlicer 2.5.4 ne produit pas de `.bgcode` : vérifié dans son code, les Prusa reçoivent du G-code texte). Aucun envoi ni lancement : l’envoi reste « Envoyer vers une machine ». Essai réel : CC2 (réglages de résistance relus dans le G-code), P2S en `.gcode.3mf`, MK4S. Placement automatique (centré, sans réorientation) en attendant 13b.7.
- [ ] MVP-13b.5 Isoler le code réutilisable de gestion des profils et des travaux de tranchage derrière une interface versionnée. Documenter les formats, erreurs et tests pour la reprise dans FabCore Cloud. Aucune dépendance de Community au service Cloud.
- [ ] MVP-13b.6 Tester hors ligne un STL, un 3MF avec géométrie, une archive sans maillage et un profil incompatible. Vérifier l’annulation, le nettoyage des fichiers temporaires et l’absence de lancement automatique.
- [ ] MVP-13b.7 Placer les pièces sur une vue 3D du plateau : déplacer à la souris, tourner, poser sur une face, mettre à l’échelle, plusieurs pièces. Demande de l’utilisateur du 23 décembre 2026. OrcaSlicer 2.5.4 sait tourner (`--rotate`, `--rotate-x`, `--rotate-y`), mettre à l’échelle (`--scale`) et garder les positions d’un 3MF (`--arrange 0`), mais n’a pas d’option de déplacement : FabCore écrira un 3MF avec les positions choisies (à vérifier sur OrcaSlicer réel).
- [ ] MVP-13b.8 Choisir un filament distinct pour les supports sur les machines multi-matières (AMS de la P2S, Canvas de la CC2) : plusieurs matières (`--load-filaments`) et `support_filament`. Vérifier d’abord avec OrcaSlicer réel, puis l’affectation des bobines au lancement par les connecteurs.
- [ ] MVP-13b.9 Installer le slicer facultatif en une commande sur une installation par script : `fabcore slicer install` (bibliothèques graphiques, AppImage officielle vérifiée par son empreinte SHA-256, profils de la même version, tranchage d’essai avant activation, `--from` sans Internet), `fabcore slicer check`, `fabcore slicer remove`, contrôle dans `fabcore doctor`, guides FR/EN. Ouvert. Essai réel du tranchage d’essai avec OrcaSlicer 2.5.4 ; téléchargement depuis GitHub et installation sur le LXC réel à faire (réseau du banc bloqué). Docker Compose non couvert.

## MVP-14 · Bêta et recette de sortie

À faire.

- [ ] MVP-14.1 Bêta Community sur une instance auto-hébergée et un seul atelier, avec des machines en LAN et sans compte cloud constructeur. Valider les droits, les parcours dégradés et la restauration.
- [ ] MVP-14.2 Vérifier le [parcours de référence de la V3](../MASTER_PROMPT.md#8-parcours-de-référence-du-mvp), y compris le tranchage local de MVP-13b, et joindre les preuves de la [recette](MVP-RECETTE.md).
- [ ] MVP-14.3 Bilan et cadrage du [développement complet](FULL-DEVELOPPEMENT.md).
