# Règles produit et interface

Le [prompt maître V3](../MASTER_PROMPT.md) fixe le périmètre des éditions. Ce document précise les règles d’interface et de comportement. Voir le [suivi du MVP](MVP.md) et le [contrat des connecteurs](../poc/CONNECTORS.md).

## Données affichées

- N’afficher que des mesures réelles. Aucune donnée de démonstration présentée comme une mesure.
- Afficher les informations utiles, jamais les identifiants techniques internes à leur place.
- Montrer honnêtement les interruptions de données (graphique, dernière mise à jour, état « connexion »).
- N’activer un bouton que si le connecteur de la machine dispose de la capacité correspondante. Un bloc Déplacements indisponible peut rester visible, explicitement désactivé et sans action de commande, conformément à la maquette validée.

## Vue d’ensemble et fiche machine

- La vue d’ensemble affiche toutes les machines autorisées, sans limite de six cartes, et montre l’état du parc : état, fabrication, progression, températures, activité récente et accès à chaque machine.
- Parc et vue d’ensemble : cartes compactes pour la supervision de ferme, grille adaptative selon la largeur réellement disponible (trois colonnes dès 840 px, quatre dès 1140 px, deux en dessous et une sous 560 px). Utiliser la largeur du bureau sans étirer les cartes ; pastilles, état et accès machine restent lisibles. Ne pas ouvrir les caméras du parc en arrière-plan. Une vue liste (une ligne par machine) complète les cartes ; le choix est gardé par le navigateur. Un temps restant calculé par FabCore est présenté comme une estimation, jamais comme une durée de la machine.
- La fiche machine utilise un cockpit : caméra/aperçu et filaments à gauche, fabrication, températures avec leurs consignes, actions rapides et déplacements à droite. Les fichiers et la console sont dans des onglets séparés ; la console n’apparaît que si disponible. La disposition conserve les mêmes blocs et les mêmes colonnes pour toutes les machines : caméra, matières/filaments, fabrication, températures, actions rapides (éclairage/ventilateurs) et déplacements. Sur mobile, les colonnes s’empilent dans le même ordre. Une fonction indisponible garde un bloc compact, une représentation légèrement floutée et un message net ; les éléments décoratifs sont désactivés, inertes et sans action. Ne pas confondre une fonction non prise en charge par la connexion, une donnée non communiquée, une fonction non applicable à la famille et une interruption temporaire. Ne pas déclarer un équipement physiquement absent sans information réelle. Les mesures disponibles restent lisibles et les autorisations administrateur/observateur restent appliquées.
- Un graphique commun affiche les températures de buse et de plateau.
- Sur les cartes du parc et de la vue d’ensemble, afficher sur le bord supérieur un seul groupe de pastilles colorées, numérotées, rapprochées et légèrement chevauchantes, avec indication de l’emplacement actif. Aucun libellé pour un module unique ; plusieurs modules affichent un compteur (« 2 CANVAS », « 3 AMS ») et les pastilles du module actif, ou du premier à défaut. Une bobine simple a une seule pastille sans numéro ; couleur ou équipement inconnus restent explicitement inconnus. Ne pas afficher de filament sur les machines sans cette fonction.
- Sans module AMS/CANVAS signalé, permettre à l’administrateur de renseigner une bobine simple (matière, nom/marque et couleur facultatifs). Afficher une pastille sans numéro dans le parc et la vue d’ensemble et la provenance « Saisie manuelle · informatif » sur la fiche et dans l’infobulle de la pastille. Métadonnée FabCore persistante, sans commande ou sélection de filament ; une mesure remontée par un module réel reste prioritaire. Couleur inconnue sans choix explicite ; lecture seule pour l’observateur.
- Sur la fiche, tous les modules AMS/CANVAS réels restent visibles en grille 2 × 2 pour quatre modules (plus de rangées au besoin), une colonne sur mobile et une carte à sa taille pour un module seul. AMS et CANVAS sont représentés de façon compacte : bobines étroites et rapprochées, emplacements vides, matière, couleur et emplacement actif lorsque ces informations sont reçues.
- « Ajouter une machine » ouvre d’abord la découverte, avec le choix entre scan du réseau et saisie manuelle. Le scan part du serveur, ou plus tard de l’agent local.
- Ajout, modification et suppression des machines gèrent aussi leurs connexions et ressources (sessions, flux caméra).

## Caméras

- À l’ouverture de la fiche, afficher un aperçu instantané dans le cadre caméra. La vidéo démarre sur « Voir la caméra ».
- Le flux est relayé par le serveur et partagé entre spectateurs, pour ne pas multiplier les connexions vers la machine.
- xTool M2 : vues angle, centrale et outil sélectionnables, angle par défaut. Ne pas présenter une succession de captures comme une vidéo.
- Écran **Caméras** : toutes les caméras permises au compte, aperçu rafraîchi hors direct ; le direct reste une action explicite (par caméra ou « Tout en direct »), dans la limite des flux relayés par le serveur.
- Sur l'écran **Caméras**, un compte autorisé aux réglages allume ou éteint l'éclairage pilotable de chaque machine filmée, ou de toutes (« Tout éclairer », « Tout éteindre »). Allumer ouvre aussi le direct. Le bouton montre l'état demandé dès le clic, puis l'état lu sur la machine. Aucune commande sans clic, aucun nouvel essai automatique.
- Plein écran du navigateur sur la fiche et le mur ; sans plein écran (iPhone), « Pleine page ». Le direct se reconnecte seul après une coupure ou un gel, et reprend au retour en ligne de la machine ; un refus de droits n’est jamais réessayé.
- Par compte, l’administrateur peut limiter les caméras visibles (par défaut : toutes celles des machines du compte). Une caméra non permise s’affiche comme telle, distincte d’une caméra non prise en charge ou indisponible.

## Accès et sécurité

- Vérifier les autorisations côté serveur, y compris pour les flux vidéo, les fichiers et les diagnostics.
- Le journal de diagnostic, global et par machine, ne contient aucun secret.
- Ne jamais committer de mots de passe, clés API, codes LAN, jetons, cookies ou données privées.

## Notifications

- Distinguer les notifications de test des alertes automatiques de fabrication. Ne pas annoncer une alerte comme livrée tant qu’elle ne l’est pas.
- Tenir compte des contraintes réelles de ntfy, de Web Push et des plateformes mobiles.

## Identité et langues

- Conserver l’identité FabCore : noir, gris et vert en thème sombre, thème clair cohérent ([design](../design/README.md)). Pas de changement global de direction visuelle lors d’une intervention ponctuelle.
- Le français est la langue principale. Tout nouveau texte passe par le mécanisme i18n et existe aussi en anglais.

## Installation et mises à jour

- Viser une installation presque prête à l’emploi sur serveur Linux ou LXC Proxmox.
- N’annoncer une distribution, Docker ou les Community Scripts qu’après implémentation et validation.
- Installer les dépendances des fonctions livrées (Node.js, FFmpeg…). Rendre la commande `fabcore` (mise à jour, sauvegarde, restauration) disponible dès l’installation.
- Préserver les données, droits et réglages lors des mises à jour. Documenter les limites et les vérifications réellement faites.
- Garder un README accessible, orienté produit, avec des compatibilités honnêtes et des liens vers les guides techniques.

## Community et Professionnel

Décision du 14 décembre 2026. La priorité au cloud constructeur du 19 novembre est abandonnée.

- **FabCore Community** gère une organisation, un site et un atelier par instance. Utiliser les groupes de machines et les droits par compte pour organiser le parc. Les machines communiquent exclusivement en LAN, avec le mode Développeur si nécessaire. Aucun compte ni jeton cloud constructeur. Une capacité réservée au cloud est indisponible.
- **FabCore Professionnel** pourrait gérer plusieurs ateliers et des parcs mixtes LAN et cloud. Le multi-atelier peut être étudié même sans cloud constructeur. Il n’est pas acquis.
- **Partenariat obligatoire** pour le cloud constructeur Pro. Avant tout développement, y compris un prototype, obtenir la validation explicite du constructeur concerné pour l’utilisation de son API tierce dans le cadre d’un partenariat. Documenter les fonctions autorisées. Sans accord, rester en LAN. Un pilote historique ne vaut pas validation.
- **FabCore Cloud** est un service FabCore envisagé pour Pro. La liaison avec un agent local communiquant en LAN ne donne aucun droit d’accès aux clouds des fabricants.

## Fichiers natifs de toutes les familles

Demande du 19 novembre 2026 : le panneau de fichiers doit viser l’inventaire réel de chaque machine FDM, résine, CNC et laser, indépendamment du logiciel ayant envoyé les fichiers. Inclure les stockages que le protocole permet d’interroger (interne, cache, SD, USB), les dossiers et les fichiers préinstallés ; ne pas supposer leur absence si une liste n’est pas disponible.

Distinguer inventaire natif, copies d’envois FabCore et bibliothèque locale. Indiquer la source et le périmètre de la liste. Un connecteur limité aux copies ne doit pas nommer son panneau « Fichiers de la machine » ni déclarer la machine vide. Un protocole sans stockage distant doit être présenté comme tel. Ne pas annoncer une lecture ou un lancement de format résine/CNC/laser à partir du seul visualiseur G-code FDM.

Appliquer recherche par nom/chemin, tris récent/ancien et A–Z, cinq éléments par défaut ou vingt par page, aux listes des connecteurs compatibles. Signaler les limites de chargement ; la pagination visuelle ne prouve pas que tous les stockages ont été interrogés. La sélection de Visualiser/Lancer reste attachée au fichier exact après filtrage ou tri.

## Visualiseur G-code

- Faire tenir l’aperçu et ses commandes dans la hauteur disponible, y compris lors du redimensionnement. Sur petit écran, limiter le défilement aux commandes si nécessaire.
- Proposer une lecture locale avec marqueur de buse, pause, reprise et vitesse indicative, ainsi qu’une vue 2D et une vue 3D des trajectoires avec rotation, déplacement et zoom.
- Distinguer explicitement simulation et suivi réel : la lecture n’envoie aucune commande machine et sa vitesse n’est pas une estimation du temps de fabrication. Les limites du parseur restent applicables.

## Télécharger et transférer des fichiers

- Le téléchargement restitue le fichier original, pas une version extraite pour le visualiseur. Les droits de lecture restent applicables.
- Un administrateur, ou un opérateur ayant le type de commande « fichiers » sur la machine, copie un fichier vers **une seule** machine à la fois proposant le stockage du format concerné. Community n’envoie jamais vers plusieurs machines en une action (décision du 15 décembre 2026). Afficher le périmètre réel des fichiers disponibles ; ne pas confondre compatibilité de format et fichier tranché pour la destination.
- Afficher l’envoi en cours avec une animation, puis une réussite verte ou un échec rouge avec son explication.
- Après l’envoi, proposer « Ne pas lancer » ou « Lancer la fabrication » avec confirmation, seulement si la machine est disponible. Vérifier à nouveau les droits et l’état côté serveur. Aucun lancement automatique ou renvoi automatique d’une commande au résultat inconnu.

## Bibliothèque de fichiers

- La bibliothèque garde dans FabCore des fichiers déposés par un administrateur ou un opérateur ayant le type « fichiers ». Tout compte connecté la consulte et télécharge ses fichiers. Un opérateur ne retire que ses propres dépôts.
- Chaque fichier a un type de machine (impression 3D ou laser) proposé d’après son extension. Seules les machines de ce type qui acceptent son format et sa taille sont proposées.
- L’envoi part vers une seule machine, comme une copie entre machines : nom modifiable, refus d’un nom déjà présent, aucun lancement sans seconde confirmation.
- Le visualiseur ouvre les G-code texte et binaires (`.bgcode`) de la machine, de la bibliothèque ou de l’appareil. Le binaire est décodé dans le navigateur ; le suivi en direct reste réservé au texte. Un projet `.3mf` de la bibliothèque n’est pas visualisé.
- Modèle 3D source (MVP-13b) : un `.stl` ou un `.3mf` est lu au dépôt sans rien extraire ni exécuter (triangles, objets, plaques tranchées). Un STL illisible est refusé. Un modèle sans G-code n’est jamais proposé à l’envoi : il doit être tranché d’abord. Un `.3mf` sans maillage reste envoyable s’il contient une plaque, avec l’explication qu’il faut le modèle source pour une autre machine. Un script de post-traitement déclaré est signalé et jamais exécuté. Le tranchage local est un module facultatif, désactivé par défaut, avec ses propres exigences de ressources ([étude](research/SLICER-ORCASLICER.md)).
- Slicer local (MVP-13b.3) : seuls les profils système OrcaSlicer de la version installée sont proposés, avec les réglages et matières compatibles de l’imprimante choisie ; les matières génériques de la bibliothèque OrcaSlicer s’y ajoutent, pas ses centaines de marques. L’utilisateur choisit le réglage d’impression (qualité), la matière et les supports, et peut régler la résistance (remplissage, motif, parois, couches pleines dessus et dessous) ; un champ vide garde la valeur du réglage ; aucune valeur libre n’atteint OrcaSlicer. Un tranchage à la fois pour tout l’atelier, dans un processus de basse priorité, sans réseau ni secret de FabCore, avec limite de mémoire et de durée ; il continue si la fenêtre est fermée et s’annule par son auteur ou un administrateur ; le dossier de travail est supprimé à la fin.
- Résultat du tranchage (MVP-13b.4) : le fichier produit est rangé dans la bibliothèque avec son origine (modèle, imprimante, réglage, matière) et les estimations d’OrcaSlicer (durée, matière, couches), présentées comme des estimations. G-code texte, ou `.gcode.3mf` pour Bambu Lab. Un tranchage n’envoie et ne lance jamais rien : l’envoi vers une machine puis le lancement restent deux étapes confirmées. Placement automatique, centré sans réorientation, jusqu’à la vue 3D du plateau (MVP-13b.7).

## Contrôles manuels

- Séparer état réel et consigne ; ne pas afficher une action acceptée comme un état matériel confirmé. Montrer uniquement les capacités du connecteur et les équipements remontés.
- Écriture réservée aux administrateurs, lecture aux observateurs. Valider paramètres, états, limites, droits et origine côté serveur ; utiliser les verrous de commande existants et ne jamais rejouer automatiquement une action.
- Bloquer les déplacements et la prise d’origine pendant impression ou pause ; demander confirmation pour l’origine et pour une modification de chauffe/ventilateur pendant fabrication. Utiliser des pas bornés, préserver le mode G-code sur Klipper et vérifier origine/limites quand le protocole les fournit.
- Les retours CC2 ne prouvent pas que les commandes commentées du SDK sont utilisables. Ne pas activer des numéros de méthode spéculatifs. La chauffe CC2 `1028` dispose désormais de sources complémentaires (pycentauri et elegoo-web) ; elle est intégrée avec confirmation de consigne, recette matérielle à faire.
