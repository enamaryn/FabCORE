# Utiliser FabCore

Ce guide présente les écrans de FabCore et les gestes du quotidien dans l’atelier. Pour installer FabCore, voir le [guide d’installation](installation.md). *[English version](../en/user-guide.md).*

Les fonctions disponibles dépendent de votre **rôle** et de chaque **machine** : un bouton absent ou grisé signale une action non permise ou non prise en charge. La [matrice de compatibilité](../../COMPATIBILITY.md) précise ce que fait chaque connecteur.

## Se repérer

Le menu latéral donne accès aux écrans ci-dessous. Sur téléphone, la barre du bas propose **Atelier** (vue d’ensemble), **Machines**, **Alertes** et **Plus**, qui ouvre les autres écrans :

| Écran | Contenu |
| --- | --- |
| **Vue d’ensemble** | État de l’atelier, machines en cours, derniers événements de l’historique |
| **Machines** | Tout le parc, en cartes ou en liste, filtrable par état, et l’accès à chaque fiche |
| **Caméras** | Mur des caméras permises à votre compte |
| **Bibliothèque** | Fichiers gardés dans FabCore, à envoyer vers une machine |
| **Historique** | Fabrications passées et événements |
| **Alertes** | Alertes de l’atelier, avec un badge des non lues |
| **Projets** | Kanban des projets créatifs, de l’idée au livrable |
| **Production** | Planning des travaux à produire par machine |

Le menu **Compte et paramètres** regroupe la langue (français ou anglais), le thème (sombre, clair ou système, retrouvé sur tous les appareils où le compte se connecte), la **Sécurité · 2FA**, la version installée et, pour l’administrateur, **Diagnostics**, **Journal d’audit**, **Notifications**, les comptes et l’**Assistant d’installation** (aussi listés dans **Plus** sur téléphone). Un autre rôle qui ouvre l’un de ces écrans par un lien voit le message « Écran réservé à l’administrateur ». Les écrans se mettent à jour seuls : inutile de recharger la page.

FabCore s’installe comme une application sur téléphone ou ordinateur (PWA) : dans le navigateur, choisissez « Installer » ou, sur iPhone, **Partager → Sur l’écran d’accueil**.

![Vue d’ensemble d’un atelier de quatre machines, dont deux en fabrication et une en erreur](../images/fr/vue-ensemble.webp)

<img src="../images/fr/mobile-parc.webp" alt="Vue d’ensemble sur téléphone avec la barre de navigation du bas" width="260">

## Rôles

| Rôle | Peut |
| --- | --- |
| **Observateur** | Tout consulter : parc, fiches, caméras permises, fichiers, historique. Aucune action sur les machines. |
| **Opérateur** | Sur les machines qui lui sont attribuées, et selon les types de commande cochés par l’administrateur : pause, reprise, arrêt, lancement, chauffe, déplacements, fichiers. L’arrêt d’urgence logiciel reste toujours permis sur ses machines. |
| **Administrateur** | Tout, y compris le parc, les comptes, les notifications, la console G-code, la configuration Klipper et les journaux. |

## Suivre le parc

Les écrans **Vue d’ensemble** et **Machines** affichent chaque machine avec son état (prête, en cours, en pause, terminée, en erreur, hors ligne), ses températures, son fichier et sa progression. Basculez entre **Cartes** et **Liste** ; le choix est gardé par le navigateur. Sur l’écran **Machines**, le menu **État** n’affiche que les machines dans l’état choisi. Les machines laser n’affichent ni buse ni plateau.

L’administrateur ouvre le **Catalogue des connecteurs** depuis **Machines** : chaque famille (dépôt de fil, laser, résine, CNC) liste les machines prises en charge, leur protocole en réseau local, leur maturité (expérimental, partiel, validé) et leurs capacités. **Ajouter une machine de ce type** ouvre directement le formulaire de ce connecteur. La résine et la CNC n’ont pas encore de connecteur validé et restent indisponibles.

Pendant une fabrication, FabCore affiche la durée écoulée et le temps restant. Le temps restant vient de la machine quand elle le fournit ; sinon FabCore l’estime à partir de 5 % de progression, marqué « ≈ ». Une valeur que la machine ne remonte pas est affichée par un tiret : FabCore n’invente aucune mesure.

![Parc en vue liste : état, fichier, progression, temps et températures de chaque machine](../images/fr/parc-liste.webp)

## La fiche machine

Cliquez sur une machine pour ouvrir sa fiche.

![Fiche d’une machine en fabrication : progression, commandes, arrêt d’urgence logiciel, caméra et températures](../images/fr/fiche-machine.webp)

- **Vue machine** : caméra, filaments, fabrication en cours, températures et contrôles disponibles.
- **Commandes** : **Pause**, **Reprendre**, **Stop**. Un arrêt demande une confirmation. Si la machine ne confirme pas, FabCore l’indique et ne renvoie **jamais** la commande tout seul : vérifiez la machine avant de réessayer.
- **Arrêt d’urgence logiciel** : disponible selon la machine. Il dépend du réseau et du firmware et **ne remplace pas** le bouton d’arrêt d’urgence physique.
- **Contrôles** : éclairage, ventilateurs, consignes de chauffe, déplacements et prise d’origine, selon le connecteur. **Couper** ramène une chauffe à zéro. Les déplacements sont refusés pendant une impression ou une pause.
- **Filaments** : emplacements AMS (Bambu Lab) ou CANVAS (Elegoo) avec matière et couleur. Pour une machine sans module, l’administrateur peut **Renseigner la bobine** à la main ; cette information n’agit pas sur la machine.
- **Fichiers de la machine** : liste par support de stockage, **Télécharger**, **Visualiser**, **Transférer** vers une autre machine et **Lancer**. Le lancement demande une confirmation.
- **Console** (administrateur, selon la machine : Klipper, OctoPrint, Longer Ray5…) : envoi d’une commande G-code et lecture des réponses. Pendant une fabrication, toute commande autre qu’une lecture d’état demande une confirmation.
- **Configuration** et **Nivellement** (administrateur, Klipper) : édition de `printer.cfg`, redémarrage confirmé, palpage 4 points et carte de planéité.
- **Logs de la machine** (administrateur) : échanges avec la machine, pour comprendre une coupure ou un refus.

L’administrateur modifie l’adresse, le code d’accès ou le nom dans **Paramètres de la machine**. Laisser le code vide conserve celui déjà enregistré.

![Onglet Fichiers d’une machine : inventaire par support avec Visualiser, Télécharger et Transférer](../images/fr/fichiers-machine.webp)

## Caméras

Sur la fiche, la caméra montre un aperçu ; **Voir la caméra** lance le direct. L’écran **Caméras** réunit toutes les caméras permises à votre compte : ouvrez le direct d’une caméra ou **Tout en direct**. Le nombre de flux simultanés est limité pour ne pas surcharger le serveur.

- **Plein écran** sur ordinateur, **Pleine page** sur iPhone.
- Le direct se reconnecte seul après une coupure et reprend au retour de la machine.
- Si votre compte y est autorisé, **Éclairer** ou **Tout éclairer** allume la lumière de la machine et ouvre le direct.
- Une caméra non permise à votre compte est affichée comme telle, différemment d’une caméra en panne ou absente.

## Fichiers et bibliothèque

La **Bibliothèque** garde des fichiers dans FabCore, indépendamment des machines : G-code (`.gcode`, `.gco`, `.g`), G-code binaire Prusa (`.bgcode`), projets Bambu Lab tranchés (`.3mf`), fichiers laser GRBL (`.gc`, `.nc`) et modèles 3D source (`.stl`, `.3mf` avec géométrie).

1. **Déposer** un fichier et choisir son type de machine (impression 3D ou laser).
2. **Envoyer vers une machine** : choisissez **une** machine compatible et, si besoin, le nom à destination. L’envoi ne lance rien.
3. À la fin de la copie : **Ne pas lancer**, ou cochez la confirmation puis **Lancer la fabrication** si la machine est prête.

FabCore copie le fichier tel quel, sans le retrancher : vérifiez qu’il a été préparé pour cette machine, sa buse et sa matière. Taille maximale : 512 Mo par fichier.

Un **modèle 3D** (`.stl`, ou `.3mf` contenant un maillage) est lu au dépôt : FabCore affiche son nombre de triangles et refuse un STL abîmé. Il ne s’envoie pas tel quel : il doit d’abord être tranché pour une machine, par le tranchage local facultatif de FabCore. Un `.3mf` qui ne contient que du G-code est marqué **Déjà tranché** : il s’envoie vers une machine compatible, mais seul le modèle source permet de le préparer pour une autre machine. Un script de post-traitement déclaré dans l’archive est signalé et n’est jamais exécuté.

![Bibliothèque avec deux fichiers G-code prêts à envoyer vers une machine](../images/fr/bibliotheque.webp)

**Visualiser** ouvre un G-code dans le visualiseur par couches (zoom à la molette, déplacement par glisser). Pendant une impression Klipper ou OctoPrint, **Suivre en direct** se place sur la couche en cours et colore la partie déjà imprimée.

### Préparer un modèle pour une machine

Si le tranchage local est installé sur le serveur, un modèle 3D de la bibliothèque propose **Préparer pour une machine** (administrateur, ou opérateur autorisé à gérer les fichiers). Choisissez l’imprimante et sa buse (la recherche filtre la liste), le réglage d’impression, la matière et les supports. Sous **Résistance**, vous pouvez changer le remplissage, son motif, le nombre de parois et de couches pleines dessus et dessous ; un champ vide garde la valeur du réglage choisi. FabCore retient votre dernier choix pour chaque imprimante dans ce navigateur.

**Trancher** lance OrcaSlicer en arrière-plan : vous pouvez fermer la fenêtre, le tranchage continue et la bibliothèque indique qu’il est en cours. Un seul tranchage tourne à la fois pour tout l’atelier ; son auteur ou un administrateur peut l’annuler. À la fin, le fichier produit est rangé dans la bibliothèque avec le modèle d’origine, l’imprimante, la matière et les estimations d’OrcaSlicer (durée d’impression, matière, couches). Les imprimantes Bambu Lab reçoivent un `.gcode.3mf`, les autres un G-code, que **Visualiser** permet de vérifier.

Trancher n’envoie et ne lance rien. Utilisez ensuite **Envoyer vers une machine**, puis lancez la fabrication depuis la machine. Par défaut, la pièce est centrée automatiquement sur le plateau, sans réorientation.

Pour la placer vous-même, choisissez **À la main, sur la vue 3D du plateau** :

- glissez une pièce pour la déplacer ; un autre glissement fait tourner la vue, la molette ou le pincement zoome ;
- **Tourner de 15°** et **Basculer de 90°** changent l’orientation ; **Poser sur une face**, puis un clic sur une face, couche la pièce sur cette face ;
- les champs X, Y et Échelle font les mêmes réglages au clavier ;
- **Ajouter une copie** et **Ajouter un autre modèle** remplissent le plateau, jusqu’à 50 pièces.

Avec des supports, **Matière des supports** permet de les imprimer dans une autre matière, par exemple une matière de support facile à retirer. Choisissez **Tout le support dans cette matière**, ou **Seulement les couches de contact avec la pièce** pour réduire les changements de matière. Il faut une imprimante multi-matière (AMS, CANVAS, MMU…) : au lancement, FabCore demande quelle bobine utiliser pour chaque matière quand la machine le permet. Le résultat indique le nombre de changements de matière.

Une pièce qui dépasse du plateau s’affiche en rouge et bloque le tranchage. OrcaSlicer garde exactement ce placement. Il ne réoriente rien : activez les supports si une pièce repose sur une petite surface.

## Historique

L’**Historique** conserve ce que FabCore observe, même navigateur fermé :

- **Fabrications** : machine, fichier, début, fin, durée et issue (terminée, en erreur, arrêtée, interrompue) ;
- **Événements** : changements d’état, alertes et commandes envoyées depuis FabCore, avec le compte qui les a demandées.

Filtrez par machine, par période (24 heures, 7 jours, 30 jours), par issue ou par texte.

![Historique des fabrications : en cours, terminée et en erreur](../images/fr/historique.webp)

## Alertes et notifications

FabCore surveille le parc en continu et crée une alerte quand une fabrication se termine, qu’une machine passe en erreur, se déconnecte puis revient, qu’une température s’écarte de sa consigne, ou qu’une pause non demandée attend une intervention (fin de filament, porte ouverte…).

- L’écran **Alertes** les rassemble pour vos machines. **Tout marquer comme lu** ne concerne que votre compte.
- **Choisir mes alertes** : types et machines que vous voulez voir et recevoir.
- **Notifications sur cet appareil** : recevez les alertes sur votre téléphone ou ordinateur, même FabCore fermé. Il faut FabCore en HTTPS ; sur iPhone ou iPad, ajoutez d’abord FabCore à l’écran d’accueil.
- L’administrateur configure ntfy et l’e-mail (SMTP) dans **Notifications**, choisit la langue des messages envoyés et, dans **Alertes envoyées**, les types et machines transmis par chaque canal.

![Écran Alertes : fin de fabrication et erreur, avec le résultat de l’envoi](../images/fr/alertes.webp)

## Projets et production

**Projets** suit un projet créatif ou une demande client en cinq étapes : Idées, À cadrer, Conception, Prototype, Création finalisée. Une fiche garde le brief, le client, l’échéance, une checklist, des liens et les **travaux** à produire (quantité, matière, fichier, durée estimée, machine prévue).

**Production** présente ces travaux, et ceux créés directement, sur un planning par machine, au jour ou à la semaine. Les chevauchements sont signalés. Le suivi « à faire, réalisé, annulé » reste manuel.

![Kanban des projets créatifs en cinq étapes](../images/fr/projets.webp)

![Planning de production par machine sur une journée](../images/fr/production.webp)

Le planning est une **prévision** : déplacer un créneau ou affecter une machine **n’envoie aucun fichier et ne démarre aucune machine**.

## Administrer les comptes

L’écran **Comptes et accès** s’ouvre depuis **Compte et paramètres → Comptes et accès**. L’administrateur y :

- **invite un utilisateur** : un lien à usage unique valable 72 h, envoyé par e-mail si SMTP est configuré, sinon affiché une seule fois ;
- choisit le **rôle**, les **machines** ou **groupes de machines** et les **types de commande** de chaque opérateur, et les caméras visibles par compte ;
- désactive un compte, envoie un lien de nouveau mot de passe (24 h) ou retire un 2FA ;
- configure la **Connexion Pocket ID** et le mode de connexion.

Un changement de droits s’applique aussitôt, y compris aux sessions et aux flux caméra déjà ouverts.

![Écran Comptes et accès : création d’un compte avec son rôle](../images/fr/comptes-acces.webp)

Le **Journal d’audit** retrace les connexions, les changements de réglages et les commandes envoyées, avec leur auteur et leur issue. **Diagnostics** aide à comprendre une alerte non reçue ou une connexion refusée. Aucun de ces journaux ne contient de mot de passe ou de code d’accès.

## Sécurité au quotidien

- Activez le **2FA** sur chaque compte local et notez les codes de récupération hors du téléphone.
- Ne partagez jamais un code d’accès LAN, une clé API ou une capture contenant un QR code.
- N’exposez pas FabCore directement sur Internet : utilisez un VPN ou un reverse proxy HTTPS.
- Une action à distance ne remplace pas une présence : vérifiez la machine avant de relancer une fabrication interrompue.
