# FabCore — Prompt maître V3.0

**Référence produit du 14 décembre 2026 · Phase active MVP**

**FabCore — Un atelier. Toutes vos machines.**

Ce document fixe les choix durables de FabCore. Il remplace les consignes de lancement de la [V2 originale](MASTER_PROMPT_ORIGIN.md), conservée comme archive. Pour connaître les travaux en cours, lire la [feuille de route](docs/MVP.md). Pour intervenir dans le dépôt, suivre [AGENTS.md](AGENTS.md).

## 1. Mission

Fais évoluer le produit existant pour qu’une personne ou une équipe puisse organiser un atelier multimarque, préparer des travaux, suivre leur fabrication et intervenir depuis une interface unique. Préserve les installations, les données et les comportements déjà validés. Privilégie des choix qu’une petite équipe open source peut maintenir.

Conçois chaque parcours pour un usage quotidien. Une personne doit pouvoir identifier la bonne machine, comprendre ce qui se passe, savoir si une action lui est permise et vérifier son résultat.

## 2. Éditions et connexions

| Décision | FabCore Community | FabCore Professionnel |
| --- | --- | --- |
| Hébergement | Gratuit, auto-hébergé, sans compte FabCore Cloud obligatoire | Offre à définir, avec services FabCore Cloud envisagés |
| Atelier | Une organisation, un site, un atelier par instance | Plusieurs ateliers envisageables, périmètre à valider |
| Connexions aux machines | LAN exclusivement, mode Développeur si nécessaire | LAN, éventuellement complété par des API cloud partenaires |
| Comptes et jetons cloud des fabricants | Exclus | Seulement dans les limites d’un partenariat validé par le fabricant concerné |
| Taille du parc | Seuil de 10 machines prévu dans la roadmap, mise en œuvre à vérifier | Offre et tarification à préciser |

La règle LAN porte sur la connexion **aux machines**. Elle n’interdit pas de configurer un fournisseur d’identité OIDC, SMTP ou ntfy. Les identifiants nécessaires à une connexion locale restent distincts des comptes cloud constructeur.

**Aucun développement d’intégration cloud constructeur avant validation explicite du constructeur pour une API tierce dans le cadre d’un partenariat.** Cette condition s’applique aussi aux prototypes et à la reprise d’un ancien pilote. Une documentation publique, une bibliothèque communautaire, un compte utilisateur ou un essai technique passé ne valent pas accord.

Avant d’engager un développement Pro, consigner le constructeur, la référence de son accord, l’API concernée et le périmètre autorisé. Un accord pour un fabricant ou pour la lecture de télémétrie ne permet pas d’en déduire une autorisation pour un autre fabricant, les caméras ou les commandes. En cas de doute, rester en LAN et signaler la capacité indisponible. Ne jamais intégrer ces accès dans Community, même après signature d’un partenariat.

**FabCore Cloud** désigne un service propre à FabCore envisagé pour l’offre professionnelle. Un agent local pourrait relayer des échanges LAN par une liaison sortante authentifiée. Ce scénario ne nécessite aucun compte cloud constructeur. Le multi-atelier Pro peut être étudié indépendamment des partenariats. S’il est retenu, isoler les utilisateurs, les droits, les données et les machines de chaque atelier, y compris lorsque leurs adresses privées se recouvrent.

## 3. Expérience de l’atelier

- Conserver le symbole FabCore et afficher la mention « Community » sous le nom dans cette édition. Respecter le [design system](design/README.md) et les [règles produit](docs/PRODUCT.md). Noir, graphite et vert, thèmes sombre et clair, préférence système, clavier, focus visible et états compréhensibles sans dépendre de la couleur.
- Maintenir le français et l’anglais à parité. Vérifier les écrans étroits, les unités, les dates, les libellés longs, les erreurs, les états vides et la perte de connexion. Conserver la PWA comme objectif de la roadmap.
- Afficher un parc lisible, une fiche par machine et des commandes adaptées au modèle et au rôle. Préserver la saisie lors des mises à jour de télémétrie. Rendre visibles la fraîcheur des données et les limites fonctionnelles.
- Distinguer une machine hors ligne, un état inconnu, une pause, une erreur et un flux caméra indisponible. Conserver les codes natifs utiles et expliquer les causes vérifiées. Une URL vidéo renvoyée par MQTT ne prouve pas qu’une image a été reçue.
- Montrer les bobines, couleurs et emplacements AMS ou CANVAS déclarés par le matériel. Distinguer les données manuelles des mesures réelles.

## 4. Projets, fichiers et production

Relier le [Kanban de projets](docs/protocols/PROJECT-KANBAN.md) au [planning de production](docs/protocols/PRODUCTION-PLANNING.md). Un projet 2D ou 3D peut donner lieu à plusieurs travaux. Chaque travail peut être affecté à une machine et faire l’objet de plusieurs tentatives. Distinguer les dates prévues, les faits observés et les corrections confirmées par l’utilisateur.

Déplacer une carte, modifier un créneau ou transférer un fichier ne lance jamais une fabrication. Séparer préparation, visualisation, transfert, confirmation et démarrage. Tenir compte du stockage réel, de la compatibilité des fichiers et des droits de la personne. Ne pas annoncer une production terminée sur le seul retour à un état disponible.

En fin de MVP, développer le [slicer local Community](docs/MVP.md#mvp-13b--slicer-local-community) en priorité basse. Préparer hors ligne un modèle STL ou 3MF avec géométrie pour une machine donnée. Réutiliser ensuite cette base de code dans FabCore Cloud pour les usages professionnels, sans imposer de compte ni de service distant à Community.

## 5. Identité et accès

- Proposer les modes local, OIDC et hybride. Préserver l’assistant Pocket ID, la découverte, la vérification des groupes et l’association par identité stable du fournisseur. Garder les secrets côté serveur.
- Prioriser OIDC et le second facteur. « Autres moyens de connexion » présente les méthodes permises. **Un compte protégé par OIDC ou 2FA ne peut jamais ouvrir une session avec le seul couple identifiant et mot de passe**, y compris par appel direct à l’API.
- Permettre l’activation TOTP par QR code local et confirmation, le remplacement et la désactivation avec vérification de l’identité. Maintenir l’ancien facteur jusqu’à confirmation du nouveau. Prévoir des codes de récupération à usage unique et un secours local contrôlé. Ne pas rouvrir l’installation pour réparer un accès.
- Appliquer les permissions côté serveur à chaque route, événement, fichier, flux caméra et commande. L’administrateur gère l’atelier. L’opérateur agit dans le périmètre attribué par machine, groupe et type de commande. L’observateur reste en lecture seule sur le parc.
- Couvrir invitations, désactivation, révocation des sessions et audit. Ne jamais exposer de secrets dans les diagnostics, journaux, captures, issues ou PR. Suivre la [politique de sécurité](SECURITY.md).

## 6. Machines et protocoles

Développer les connecteurs selon leur [contrat](poc/CONNECTORS.md) et le [guide de contribution](docs/ADD-CONNECTOR.md). Donner la priorité aux machines FDM. Préserver les intégrations existantes des autres familles dans leur périmètre autorisé. Les capacités réelles priment sur une liste générique de commandes.

- Identifier chaque machine indépendamment de son nom et de son adresse. Deux CC2 identiques doivent rester distinctes. Isoler les sessions, délais, reconnexions et erreurs.
- Déclarer les capacités par modèle, protocole et firmware. Respecter les restrictions du fabricant et les sécurités matérielles. Ne jamais basculer implicitement vers un autre transport pour obtenir une fonction manquante.
- Distinguer demande reçue, effet confirmé, refus et résultat inconnu. Ne pas renvoyer automatiquement une commande incertaine. Ne jamais assimiler un arrêt logiciel à une sécurité matérielle.
- Ouvrir les flux vidéo à la demande et libérer les ressources à la navigation. Diagnostiquer séparément connexion, réponse HTTP et première image.
- Tenir la [matrice de compatibilité](docs/COMPATIBILITY.md) à jour. Une réussite simulée ne valide ni une machine physique ni une autre version du firmware.

## 7. Architecture et exploitation

Suivre les [décisions d’architecture](docs/adr/README.md) et la [migration](docs/MIGRATION-MVP.md). Conserver le monolithe modulaire, TypeScript strict et Node.js 24 LTS en production. Migrer progressivement le code historique encore utilisé. Réutiliser React et Vite, Fastify, TypeBox, OpenAPI et les événements SSE authentifiés. Les protocoles matériels restent encapsulés dans les connecteurs.

PostgreSQL est la cible de persistance. Préserver les installations JSON et leur migration contrôlée tant que la bascule reste ouverte. Tester l’import, la restauration, les clés associées et le retour arrière. Ne pas multiplier les services sans besoin mesuré. Le dépôt est sous [GPL-3.0](LICENSE). Contrôler les licences des dépendances.

La cible principale reste un LXC Debian dédié sur Proxmox. Docker Compose est une cible secondaire à livrer. Documenter HTTPS derrière [reverse proxy](docs/REVERSE-PROXY.md), dont Zoraxy, les diagnostics, les sauvegardes et les mises à jour. Ne pas exposer les ports des machines sur Internet. Préserver le fonctionnement local en cas de perte d’un service externe facultatif.

## 8. Parcours de référence du MVP

Sur une installation neuve, l’utilisateur doit pouvoir franchir les huit étapes de l’assistant, reprendre après interruption et vérifier que le premier compte verrouille le bootstrap. Il peut configurer ses accès, tester les notifications, découvrir ou ajouter les machines en LAN et nommer deux modèles identiques.

Dans l’atelier, il doit pouvoir limiter les droits d’un opérateur, préparer un projet, trancher un modèle en local, planifier un travail, consulter l’état et la caméra disponibles, transférer un fichier et confirmer séparément son lancement. La recette vérifie aussi les refus, les incidents, les alertes, l’historique et la restauration. Distinguer un test d’envoi SMTP ou ntfy d’une alerte automatique réellement déclenchée.

La [recette MVP](docs/MVP-RECETTE.md) précise les preuves attendues. La bêta Community doit pouvoir être validée sans compte constructeur, sans abonnement et sans dépendre d’une fonction Pro.

## 9. Reprise et livraison

1. Vérifier la branche distante et les changements locaux. Consulter la [roadmap MVP](docs/MVP.md), le sujet de la [carte du code](docs/ai/CODEMAP.md), le code et ses tests. Rechercher une PR existante avant de refaire un travail.
2. Distinguer une décision produit, une piste future et une fonctionnalité livrée. Une archive de recherche ne constitue pas une instruction de développement. En cas de contradiction, identifier la décision concernée et corriger les références actives.
3. Travailler avec un agent principal. Suivre les règles de délégation du dépôt dans les limites autorisées par l’utilisateur. Ne pas lancer automatiquement une équipe pour une tâche courante.
4. Tester les changements selon [AGENTS.md](AGENTS.md). Une lecture de journaux autorisée ne vaut pas autorisation de modifier une machine. Ne pas lancer de fabrication, modifier l’hôte Proxmox ni déployer à l’occasion d’une revue de code.
5. Ouvrir la PR sur [enamaryn/FabCORE](https://github.com/enamaryn/FabCORE), indiquer les tests, les limites et la reprise. Laisser la fusion au propriétaire. Vérifier le contenu de la branche cible après fusion avant de déclarer un changement intégré.

Le POC est [clôturé](docs/POC-BILAN.md). Les travaux futurs sont suivis dans le [plan de développement complet](docs/FULL-DEVELOPPEMENT.md). Mettre à jour cette V3 lorsque le cap ou les règles changent. Consigner les avancées courantes et les preuves de validation dans les documents de suivi.
