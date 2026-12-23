# Journal des modifications

Les changements notables de FabCore sont consignés ici, du plus récent au plus ancien. Le format suit [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/). FabCore n’a pas encore de numéro de version stable : `main` est la seule branche maintenue ([SECURITY.md](SECURITY.md)). Les numéros renvoient aux PR du dépôt.

Une entrée fusionnée n’est pas forcément validée sur matériel. Le niveau de preuve par machine et par fonction est dans la [matrice de compatibilité](docs/COMPATIBILITY.md) et la [recette du MVP](docs/MVP-RECETTE.md).

Ajouter une ligne dans **Non publié** à chaque PR qui change un comportement visible, une commande d’exploitation ou un format de données.

## Non publié

Phase MVP, depuis la clôture du POC le 22 novembre 2026.

### Ajouté

- Bibliothèque : modèles 3D source `.stl` et `.3mf` lus au dépôt (triangles, 3MF déjà tranché expliqué, scripts embarqués signalés et jamais exécutés), première étape du tranchage local facultatif (MVP-13b.1, MVP-13b.2).
- Slicer local facultatif : configuration `FABCORE_SLICER_*`, catalogue des profils OrcaSlicer et lanceur isolé (mémoire, délai, annulation), API `GET /api/slicer` (MVP-13b.3).
- Bibliothèque : « Préparer pour une machine » tranche un modèle avec le slicer local (imprimante, réglage, matière, supports, résistance), en arrière-plan et annulable ; le fichier produit et ses estimations de durée et de matière sont rangés dans la bibliothèque, sans envoi ni lancement (MVP-13b.4).
- Préparer pour une machine : matière distincte pour les supports sur une imprimante multi-matière, pour tout le support ou seulement les couches de contact (MVP-13b.8).
- Préparer pour une machine : placement à la main sur une vue 3D du plateau (déplacer, tourner, poser sur une face, échelle, plusieurs pièces), transmis tel quel à OrcaSlicer (MVP-13b.7).
- `fabcore slicer install|check|remove` : installation facultative du slicer local (OrcaSlicer 2.5.4 vérifié par SHA-256, profils, bibliothèques), tranchage d’essai avant activation, installation hors ligne avec `--from`, contrôle dans `fabcore doctor` (MVP-13b.9).
- Thème de l’interface enregistré par compte et retrouvé sur tous ses appareils (MVP-01.7).
- Isolation des machines : une machine qui ne répond plus est signalée hors ligne après 8 s sans retenir le parc, le temps réel ni les alertes ; frontières entre couches contrôlées par le lint (MVP-01.1, MVP-01.5).
- Documentation open source : code de conduite, journal des modifications, modèles d’issues et de PR, guide utilisateur et d’installation en français et en anglais, guide développeur, vérification du nom (MVP-13).
- Audit de sécurité et limite des tentatives de connexion par identifiant (#229, MVP-12.1).
- Caméras : mur des caméras, plein écran, reconnexion automatique, caméras visibles par compte (#222), éclairage par caméra et « Tout éclairer » (#226, #228).
- Fichiers : historique des fabrications et des événements (#211), bibliothèque de fichiers FabCore avec envoi vers une machine (#212), visualiseur pour le G-code binaire Prusa (#213), inventaire des fichiers par support de stockage (#225).
- Parc : vue liste, durée écoulée et temps restant estimé (#219), durées fournies par les machines (#224).
- Alertes : alertes automatiques par ntfy et e-mail (#195, #207), écran Alertes (#197), préférences par compte (#200), notifications push installables (PWA) (#202), surveillance de ntfy (#203), messages en français ou en anglais et avis de sécurité (#205).
- Connecteurs en réseau local : Creality OS (#208), Anycubic Kobra S1 sous Rinkhals, QIDI Plus4 et Sovol SV08 via Moonraker (#214, #215, #216), Flashforge Adventurer 5M (#217), Longer Ray5 (#218), console GRBL de la Ray5 (#224), simulateurs hors ligne des 12 familles (#220).
- Comptes et droits : rôle Opérateur limité aux machines attribuées (#184), groupes de machines et types de commande (#185), assistant Pocket ID (#186), invitations et réinitialisations (#187), journal d’audit (#188), contrôle des droits sur toutes les routes (#189).
- Installation et exploitation : assistant d’installation en huit étapes (#174), 2FA par QR code avec codes de récupération (#172, #173), commande `fabcore` (#120, #179), mise à jour contrôlée et retour arrière (#181), santé `/api/health` et `fabcore logs` (#182), guide HTTPS derrière un reverse proxy (#183), Docker Compose avec PostgreSQL 16 (#194).
- Projets créatifs en Kanban (#150), planning Production avec suivi prévu/réalisé (#152, #153).
- Klipper : éditeur de configuration (#154, #159), nivellement 4 points et planéité (#160), arrêt d’urgence logiciel (#149).
- Guide « ajouter un connecteur », connecteur d’exemple simulé et suite de conformité (#176).
- Parcours de référence de la bêta rejoué dans Chromium sur simulateurs (`e2e/beta.e2e.mjs`), de l’installation reprise à la restauration ; liste ordonnée des essais réels dans `docs/MVP-14-BETA.md` (MVP-14).

### Modifié

- Navigation mobile de la maquette : barre du bas Atelier, Machines, Alertes, Plus, et page « Plus » pour les autres écrans ; un écran d’administration ouvert sans droit affiche « Écran réservé à l’administrateur » au lieu de la vue d’ensemble (MVP-02.1, 02.13, 02.18).
- Parc : filtre par état sur l’écran Machines ; l’activité récente de la vue d’ensemble est lue dans l’historique du serveur et reste affichée après rechargement (MVP-02.4, 02.5).
- Catalogue des connecteurs pour l’administrateur : familles, protocole LAN, maturité et capacités, ajout d’une machine du type choisi ; `GET /api/connectors` renvoie ces informations. Les cartes des machines laser n’affichent plus buse ni plateau ; la xTool M2 est déclarée famille laser (MVP-02.16, 02.17).
- Interface React unique sur `/app`, mise à jour en temps réel par SSE ; l’ancienne interface a été retirée (#125 à #164).
- Socle technique : TypeScript strict, serveur Fastify avec API OpenAPI, stockage PostgreSQL facultatif avec import de `state.json` (#100 à #124).
- Connecteurs migrés en TypeScript sans réécriture de leur comportement (#102 à #109, #196).
- Navigation : les écrans du menu Compte (Sécurité, Diagnostic, Journal d’audit, Notifications, Comptes et accès, Assistant) n’allument plus « Vue d’ensemble » et sont signalés dans le menu Compte ; la barre du bas du téléphone tient sur une seule ligne.
- Commande, contrôle, terminal ou lancement vers une machine qui ne répond plus : refus « état de la machine » (409) au lieu d’une erreur interne (500) ; rien n’est envoyé (MVP-14).

### Retiré

- Comptes cloud constructeur et jetons associés : FabCore Community se connecte aux machines uniquement en réseau local. Les données cloud existantes sont effacées au premier démarrage après la mise à jour (#190).
- Envoi d’un fichier vers plusieurs machines à la fois.

### Sécurité

- Le mot de passe seul est refusé pour un compte protégé par Pocket ID ou par 2FA, y compris par l’API (#172, #177).
- Origine exacte exigée pour chaque écriture, hôte vérifié, limitation des connexions (#229). Rapport : [docs/SECURITY-AUDIT.md](docs/SECURITY-AUDIT.md).

## POC v0 · 22 novembre 2026

Preuve de concept clôturée sur Bambu Lab P2S et deux Elegoo Centauri Carbon 2 : supervision, caméras, filaments, pilotage, fichiers et visualiseur G-code. Détails et limites : [notes de version](docs/releases/POC-v0.md), [bilan](docs/POC-BILAN.md). Tag `poc-v0`.
