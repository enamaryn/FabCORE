# Phase 3 · Développement complet — écosystème FabCore

**État : à cadrer après le [MVP](MVP.md#mvp-14--bêta-et-recette-de-sortie).**
Objectif du [prompt maître V3](../MASTER_PROMPT.md) · étendre le socle MVP sans réécriture globale.

Même convention que le [POC](POC.md#lire-ce-plan) : étapes `FD-xx`, sous-étapes `FD-xx.y`. Les étapes sont indépendantes. Leur ordre sera fixé au bilan du MVP selon les retours de la bêta et le matériel disponible.

## Vue d’ensemble

| Étape | Contenu | État |
| --- | --- | --- |
| FD-00 | Cadrage et priorisation | À faire |
| FD-01 | SDK de connecteurs et plugins | À faire |
| FD-02 | Impression résine | À faire |
| FD-03 | Lasers | À faire |
| FD-04 | CNC | À faire |
| FD-05 | Production et multi-ateliers | À faire |
| FD-06 | Consommables et inventaire | À faire |
| FD-07 | Maintenance, statistiques et diagnostics | À faire |
| FD-08 | Intégrations et API publique | À faire |
| FD-09 | Visualisation avancée | À faire |
| FD-10 | Assistance IA optionnelle | À faire |
| FD-11 | [Reverse Engineering Studio](architecture/reverse-engineering-studio.md) | Cadrage à valider |

## FD-00 · Cadrage et priorisation

- [ ] FD-00.1 Bilan de la bêta MVP et retours utilisateurs.
- [ ] FD-00.2 Ordre des étapes FD-01 à FD-10.
- [ ] FD-00.3 Besoins d’architecture : processus séparés ou conteneurs pour les connecteurs, seulement si un besoin mesuré le justifie.

## FD-01 · SDK de connecteurs et plugins

- [ ] FD-01.1 SDK documenté à partir du contrat stabilisé en [MVP-05.2](MVP.md#mvp-05--connecteurs-p0-validés-modèle-par-modèle).
- [ ] FD-01.2 Simulateur générique ouvert aux contributeurs, à partir des simulateurs du [MVP-05.11](MVP.md#mvp-05--connecteurs-p0-validés-modèle-par-modèle).
- [ ] FD-01.3 Plugins communautaires chargés à la demande, avec déclaration des capacités et de la maturité.
- [ ] FD-01.4 Processus de revue et de publication des connecteurs contribués.

## FD-02 · Impression résine

- [ ] FD-02.1 Étude SDCP et des protocoles réellement disponibles.
- [ ] FD-02.2 Elegoo résine : état, progression, caméra, températures, fichiers, commandes selon compatibilité.
- [ ] FD-02.3 Anycubic résine.
- [ ] FD-02.4 Autres fabricants.

## FD-03 · Lasers

Aucun lancement forcé à distance. Les sécurités constructeur, les confirmations locales et les arrêts d’urgence restent prioritaires.

- [ ] FD-03.1 xTool : modèles supplémentaires, étudiés un par un, en plus de la M2 supervisée au POC.
- [ ] FD-03.2 GRBL.
- [ ] FD-03.3 Longer : pilotage au-delà de la supervision livrée en MVP-05.10. Ortur, Sculpfun, Atomstack.
- [ ] FD-03.4 Ruida.

## FD-04 · CNC

Mêmes règles de sécurité que les lasers.

- [ ] FD-04.1 GRBL et FluidNC.
- [ ] FD-04.2 LinuxCNC.
- [ ] FD-04.3 Contrôleurs réseau.
- [ ] FD-04.4 Agent série/USB facultatif.

## FD-05 · Production et multi-ateliers

Jalon #94 autorisé le 26 novembre 2026 : [planning autonome](protocols/PRODUCTION-PLANNING.md), création directe sans Kanban, jour avec heures et travaux courts, semaine, réserve et alertes de chevauchement. Ce premier périmètre manuel ne clôture pas les fonctions avancées ci-dessous.

- [ ] FD-05.1 Évaluer le multi-atelier pour FabCore Professionnel uniquement. Définir la séparation des parcs, des droits et des données, même avec des réseaux identiques. Community conserve un atelier par instance. Ce chantier est indépendant des [partenariats cloud](PRODUCT.md#community-et-professionnel).
- [ ] FD-05.2 Files d’attente de fabrication.
- [ ] FD-05.3 Gestion des commandes clients.
- [ ] FD-05.4 Calcul des coûts.
- [ ] FD-05.5 Planning de production en Gantt : une ligne par machine, vues jour/semaine, tâches affectées et déplacement manuel des créneaux. Afficher les fabrications en cours, planifiées et les indisponibilités de maintenance sur le même planning.
- [ ] FD-05.6 Durées estimées issues du fichier ou saisies, échéances et priorités ; tenir compte des compatibilités machine, matières et interventions opérateur. Signaler les conflits et les créneaux inutilisés pour réduire les temps morts.
- [ ] FD-05.7 Comparer prévu et réalisé, signaler les dépassements et proposer un recalage à confirmer. La planification ne déclenche pas automatiquement une fabrication ni ne contourne les confirmations locales.

## FD-06 · Consommables et inventaire

- [ ] FD-06.1 Gestion des filaments, reliée aux emplacements AMS et CANVAS.
- [ ] FD-06.2 Gestion des résines.
- [ ] FD-06.3 Inventaire et seuils de réapprovisionnement.

## FD-07 · Maintenance, statistiques et diagnostics

- [ ] FD-07.1 Maintenance préventive par compteurs d’heures ou de fabrications.
- [ ] FD-07.2 Statistiques d’utilisation et de réussite.
- [ ] FD-07.3 Diagnostics avancés par connecteur.
- [ ] FD-07.4 Plans de maintenance configurables par modèle et par machine : échéances en heures, nombre de fabrications ou calendrier ; distinguer heures de fabrication, de fonctionnement et d’utilisation d’un composant. Les exemples 50 h / 100 h ne sont pas des intervalles constructeur universels.
- [ ] FD-07.5 Référencer chaque préconisation constructeur par sa source, sa date/version et son périmètre modèle/composant. Permettre un plan personnalisé clairement identifié ; ne pas inventer de recommandation lorsque la source manque.
- [ ] FD-07.6 Compteurs issus de la machine quand disponibles, sinon temps observé par FabCore explicitement indiqué comme estimation. Prévoir un compteur initial et des corrections tracées ; les périodes non observées restent inconnues et ne valent pas zéro.
- [ ] FD-07.7 Alertes avant échéance et en retard ; fiche d’intervention avec opérations, durée, consommables, date, compteur et historique. Une intervention clôturée actualise uniquement l’échéance concernée sans effacer le cumul d’utilisation.
- [ ] FD-07.8 Réserver les entretiens dans le Gantt (FD-05.5), rendre visibles les indisponibilités et les conflits avec les fabrications ; permettre de proposer une intervention dans un créneau libre.

Demande utilisateur du 18 novembre 2026 : réunir planification de production et entretien préventif pour améliorer l’utilisation du parc. Ce périmètre reste planifié après le MVP ; aucun nouvel écran ni automatisme n’est livré par cette inscription.

## FD-08 · Intégrations et API publique

- [ ] FD-08.1 API publique versionnée et jetons d’accès.
- [ ] FD-08.2 Webhooks.
- [ ] FD-08.3 Automatisations (règles déclenchées par les événements).
- [ ] FD-08.4 Intégration Home Assistant.

## FD-09 · Visualisation avancée

- [ ] FD-09.1 Aperçu 3D du G-code.
- [ ] FD-09.2 Formats `.bgcode` et conteneurs `.3mf`.
- [ ] FD-09.3 Découper un modèle dans le slicer local de FabCore et ajouter des connecteurs (tenons, goujons) entre les morceaux. Demande de l’utilisateur du 23 décembre 2026, après le MVP ; s’appuie sur la vue 3D du plateau de MVP-13b.7.

## FD-10 · Assistance IA optionnelle

- [ ] FD-10.1 Cas d’usage à définir (diagnostic d’erreur, détection d’échec caméra), désactivés par défaut, sans envoi de données sans accord explicite.

## FD-11 · Reverse Engineering Studio

- [ ] FD-11.0 Valider le [dossier de conception et les tickets R1 à R18](architecture/reverse-engineering-studio.md) pendant la priorisation FD-00.
- [ ] FD-11.1 Relier les pièces aux projets, importer et inspecter les versions STL, OBJ et PLY, mesurer puis préparer un travail depuis la version approuvée. Réutiliser la bibliothèque, FD-09 et le contrat du slicer MVP-13b dès sa disponibilité.
- [ ] FD-11.2 Qualifier ensuite les sessions photo et workers locaux ou LAN, la simulation de capture, la reprise CAO, le contrôle qualité et le passeport pièce avec FD-05 à FD-07. Toute campagne matérielle nécessite une autorisation distincte.
