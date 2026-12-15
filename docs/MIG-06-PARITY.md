# MIG-06 · Parité de l’interface React

Socle/parc et cockpit fusionnés dans #126 et #127 ; fichiers/transferts en revue, 23 novembre 2026. Branche `mig/06-files-transfers`, base `9912e28` (#127). Migration progressive de l’ADR 0002 : aucune nouvelle fonction de pilotage, aucun déploiement pendant le développement.

## Accès et limites

Après fusion et mise à jour habituelle, **`/` redirige vers `/app`**, seule interface de FabCore. Tous les anciens liens (`/?machine=…` avec ou sans onglet ou visualiseur, `/?screen=…`) redirigent vers leur écran React. L'ancienne interface (`poc/live.js`, `poc/cloud.js`) a été retirée ; `design/prototype.html` reste la référence des styles et jetons lus par la compilation React. La session serveur est commune ; aucune connexion aux machines depuis le navigateur.

| Étape | État de ce lot | Suite |
| --- | --- | --- |
| 06.1.1 Identité, thèmes, i18n, composants | Fusionné (#126) : identité existante, FR/EN ICU, langues par dossier, thèmes clair/sombre/système, connexion locale avec œil à bascule, liens OIDC et installation | Dialogues et formulaires des autres parcours à porter avec leur écran |
| 06.1.2 Navigation, vue d’ensemble, parc | Fusionné (#126) : toutes les machines, grille dense à 1–4 colonnes selon largeur disponible, pastilles et activité reçue pendant la session | Recette navigateur et comparaison visuelle sur le parc utilisateur |
| 06.1.3 Cockpit six blocs | Fusionné (#127) : caméra, filaments, fabrication, températures, actions rapides, déplacements ; indisponibilités visibles, droits et confirmations | Recette navigateur et matériel sur parc utilisateur |
| 06.2.1 Fichiers et transferts | Fusionné (#128) : liste native ou copies identifiées, recherche/tri/pages 5–20, téléchargement original, envoi avec progression, transferts séquentiels et lancements séparés | Recette navigateur et transferts réels du parc utilisateur |
| 06.2.2 Visualiseur et caméras | Fusionné (#129) : visualiseur React (fichier de la machine, suivi en direct, fichier local), couches, 2D/3D, zoom/déplacement/rotation, simulation locale ; ressources libérées à chaque navigation. Caméra portée avec le cockpit | Recette navigateur sur le parc utilisateur (gros fichiers, mobile/tactile, P2S/CC2/xTool) |
| 06.2.3 Administration et installation | Fusionné : notifications (#131), diagnostics, accès, installation, logs machine (#132), ajout/paramètres machine (#161), console (#162), comptes cloud (#163) ; ancienne interface retirée | Recette navigateur et matériel sur le parc utilisateur |

L’activité React est limitée aux changements d’état réellement reçus pendant la session ; elle n’est pas un journal historique persistant. Le parc n’ouvre aucune caméra. Les valeurs manquantes restent « Non communiqué ». Les modules réels priment sur une bobine manuelle ; celle-ci reste informative et sans numéro. Observateur : pas d’ajout de machine ni d’administration dans la navigation ; les contrôles serveur demeurent autoritaires.

## Architecture et mise à jour

- `web/src/App.tsx` : session, connexion/déconnexion, navigation, requêtes et historique de températures limité à 30 minutes par machine pendant la session.
- `web/src/components/machine/MachineDetail.tsx` et `MachineHeader.tsx` : navigation commune et six blocs stables, état réel et actions existantes ; `CameraPanel` ferme l’image du flux au démontage/changement de vue, annule l’aperçu et révoque son URL. Un aperçu à l’entrée, jamais de direct automatique. Vues xTool conservées.
- `web/src/components/controls/` : chauffe/coupure, lumière, ventilation, vitesse, déplacements et contrôles Ray5 selon équipement réellement annoncé. Les brouillons restent montés lors d’une erreur de lecture, les commandes deviennent inaccessibles. Une confirmation relit les dernières propriétés avant envoi ; un verrou bloque les doublons ; aucune écriture rejouée. `src/domain/control.ts` est la validation pure unique importée par React et réexportée par le POC. Le serveur reste autoritaire pour rôle, état, limites, confirmation et débit.
- `GET /api/machines` ajoute les capacités publiques configurées, décrites dans OpenAPI. Aucun secret de connexion ; ESP3D conserve les commandes désactivées. Lecture des contrôles toutes les cinq secondes seulement pour la fiche équipée ouverte. Cache séparé par utilisateur/rôle/machine/connexion, invalidé après commande et supprimé à la déconnexion. Les capacités de formats `projects` et de périmètre `retainedOnly` sont aussi décrites dans OpenAPI.
- `web/src/components/` : rendu React ; identité/CSS issus du prototype validé, styles de grille et pastilles dans `fleet.css`.
- `web/src/events.ts` : un SSE par instance de l’interface, invalidation REST regroupée à 1 s, sécurité à 30 s, secours à 2 s pendant la coupure. Relecture à la reconnexion ; arrêt des flux et timers au démontage. Les mutations de session ne sont pas rejouées automatiquement.
- `web/locales/<langue>/<namespace>.json` : i18next + ICU, repli anglais puis français ; tests de complétude FR/EN et de syntaxe ICU. Dates/nombres/unités avec `Intl`.
- `src/http/web-build.ts` : build Vite dédupliqué et ressources servies depuis une table de fichiers compilés, aucun accès à un chemin fourni par le client. Empreinte des sources, du verrouillage et de l’identité pour reconstruire après mise à jour. Cache d’un échec de build jusqu’au redémarrage, pour éviter des compilations répétées par des requêtes entrantes.
- `web/dist` est généré localement et ignoré par Git. Le premier accès à `/app` peut donc attendre la compilation. `npm run build:web` permet de la préparer ; `npm run dev:web` lance Vite sur loopback avec proxy API vers le serveur local.
- Les outils de build sont des dépendances de développement ; les scripts d’installation et de mise à jour utilisent explicitement `--include=dev`, même si `NODE_ENV=production`. Le mécanisme paresseux sert aussi le premier update exécuté par un ancien script, sans demander une deuxième commande.
- Vite **7.3.8**, branche toujours maintenue pour correctifs importants et sécurité ([éditeur](https://vite.dev/releases)). Vite 8 introduisait Lightning CSS/MPL non admis par le contrôle actuel : la politique de licences n’a pas été affaiblie pour ce lot. Aucune dépendance déjà verrouillée n’est mise à jour ; les ajouts sont limités au frontend prévu par les ADR.

## Vérifications

Tests versionnés : `web/test/api.test.ts`, `events.test.ts`, `components.test.mjs`, `cockpit.test.mjs`, `cockpit-data.test.ts`, `controls.test.mjs`, `poc/react-pages.test.mjs` et tests HTTP de commandes existants.

Ils couvrent : refus de session/écriture sans répétition, réponses invalides et annulation, SSE regroupement/secours/reconnexion/nettoyage, parité des catalogues et syntaxe ICU, SSR des huit machines sans limite de six, droits observateur, valeurs inconnues, échappement, pastilles/compteur/priorité/couleurs, routes et fichiers compilés sans CDN, garde d’hôte, confinement et liens entrants autorisés. La revue indépendante a conduit à protéger le lien entrant par l’identité de session et à relire le parc à la reconnexion SSE.

Le lot cockpit ajoute la parité SSR des six blocs pour huit connecteurs, quatre modules/humidité bornée, droits admin/observateur, états pause/reprise/stop, validation partagée et états Ray5, données manquantes, historique borné, ruptures du graphe, liens entrants vers les onglets conservés, résultats inconnus et absence de rejeu des écritures. Les tests serveur vérifient les capacités publiées et le maintien de la lecture seule ESP3D.

Typage serveur + web, lint, tests, licences, OpenAPI, compilation et audit npm sont exécutés avant PR ; résultat exact dans la description. Les cinq tests PostgreSQL locaux nécessitent `FABCORE_TEST_DATABASE_URL` et sont exécutés par la CI avec PostgreSQL 16.

**Limite de validation navigateur** : lancement Chromium tenté dans l’environnement de développement, bloqué par l’interdiction des sockets Unix (`ProcessSingleton`, EPERM). Aucun succès E2E ni capture de rendu n’est annoncé. Avant clôture 06.1.2 : connexion admin/observateur, clavier et mobile, trois/quatre colonnes, absence de débordement, FR/EN et trois thèmes, retour depuis la fiche, coupure/reprise SSE et déconnexion. Aucune commande ou recette physique pendant ce lot.

Pour la recette cockpit après fusion : caméra aperçu/direct/fermeture/changement de vue et sortie de fiche ; quatre modules ; bobine informative ; saisie conservée pendant SSE et coupure de lecture ; observateur sans écriture ; confirmations home/stop et réglages en cours de fabrication ; résultat refusé ou inconnu sans double envoi ; retour depuis fichiers/logs/console. Aucun démarrage, chauffe ou mouvement exécuté pendant le développement. Les contrôles d’arrêt affichés annulent une fabrication via le protocole existant ; ils ne sont pas présentés comme une coupure électrique d’urgence.

## Lot fichiers et transferts (06.2.1)

- `web/src/components/files/FilesPanel.tsx` : requête d’inventaire bornée à 300, recherche nom/chemin, tri naturel A–Z ou récent/ancien (dates inconnues en dernier), cinq ou vingt lignes, sélection attachée au chemin exact. Les champs et la page ne sont pas réinitialisés par une actualisation de télémétrie ; la page affichée est bornée si la liste rétrécit. Une erreur de lecture ne devient pas une fausse liste vide.
- Périmètre explicite : CC2 natif, copies FabCore seules lorsque `retainedOnly`, SD Ray5 accessible à l’arrêt et formats spécifiques. Sans stockage distant compatible, le lien vers l’aperçu local reste disponible. Le téléchargement utilise `download=1` et restitue l’original, y compris le projet `.3mf` ; il ne passe pas par l’extraction du visualiseur.
- `web/src/api.ts` : envoi binaire XHR sans transformation du fichier, progression réseau puis attente de réponse HTTP 201 et du chemin de stockage. 100 % transmis ne signifie pas « enregistré ». Une interruption ou réponse ambiguë affiche un résultat inconnu et invite à relire la liste ; aucun renvoi. Les envois et copies ont une échéance de 15 minutes ; les lectures et lancements ont une échéance de 30 secondes. Le serveur conserve ses limites, verrous et contrôles.
- `TransferDialog.tsx` et `web/src/file-batch.ts` : une copie à la fois, une seule tentative par cible, résultat individuel avec ✓/✕ et indication « non tenté » si la session ou les droits sont perdus. Une erreur sur une machine n’efface pas les autres résultats. Navigation/déconnexion : annulation locale et arrêt des demandes suivantes, sans supposer l’annulation matérielle d’une demande déjà transmise.
- Aucun lancement après copie ou envoi sans une nouvelle confirmation. Depuis MVP-09.2 (décision du 15 décembre 2026), une copie part vers une seule machine ; ensuite « Ne pas lancer » ou « Lancer la fabrication » confirmé. Le chemin est celui retourné par le stockage. Droits, disponibilité, formats/famille et identité de connexion sont revérifiés avant chaque demande ; seuls les lancements confirmés par `status: printing` sont annoncés démarrés. Présence opérateur laser et bobine externe sans mappage AMS/CANVAS conservées. ESP3D reste exclu du lancement. Un refus Bambu propre à une machine n’empêche pas les autres destinations.
- Le visualiseur reste celui déjà validé : accès direct au fichier sélectionné via un lien entrant `machine` + `view` validé ; aperçu local par le sélecteur de l’interface conservée, sans envoi préalable au serveur. Aucune réécriture du parseur ou de l’animation dans ce lot. Logs, console et administration restent inchangés.

Tests ajoutés : pagination/tri/identité du chemin, limites de noms/tailles, contrats et ambiguïtés API, événements XHR (100 % sans confirmation, perte, expiration, révocation), SSR des listes et droits, filtres de compatibilité, séquentialité et absence de rejeu, changement de rôle/état/connexion et arrêt de la file après déconnexion. Les liens entrants du visualiseur sont testés pour chemins valides et refus des traversées. La CI exécute aussi les tests HTTP existants de lecture, téléchargement original, envoi, transfert et lancement. Les tests SSR et de transport ne constituent pas une recette navigateur interactive.

Recette après fusion : liste native CC2/P2S, envoi puis relecture et téléchargement binaire, visualisation du bon fichier après tri/recherche, envoi interrompu sans doublon ; une destination, échec puis nouvel essai manuel ; aucun lancement sans confirmation, lancement ou non, machine devenue occupée ; session observateur et révocation ; contrôle mobile/clavier/FR–EN et progression visible. Aucun transfert ni lancement réel effectué pendant le développement.

## Lot visualiseur (06.2.2)

- Routes : `#machine/<id>/view/<chemin encodé>` (fichier de la machine, `/follow` pour suivre le fichier en cours) et `#machine/<id>/view-local` (fichier choisi sur l’appareil, lu dans le navigateur sans envoi). MVP-09.3 ajoute `#library/<id>/view` (fichier de la bibliothèque) et le G-code binaire `.bgcode`, décodé dans le navigateur (`web/src/viewer/bgcode.ts`). Chemins validés par les mêmes règles que la liste de fichiers (`safeFilePath`) ; un lien invalide ne change pas d’écran. Les liens « Visualiser », « Suivre le fichier en cours » et « Visualiser un fichier local » de l’onglet Fichiers ouvrent désormais le visualiseur React ; l’interface conservée garde le sien jusqu’à son retrait.
- Parseur unique : `poc/gcode.mjs` (typé par `poc/gcode.d.mts`), aucune réécriture. `web/src/viewer/load.ts` lit en flux avec progression et annulation ; `web/src/viewer/render.ts` regroupe cadrage, projection 3D, zoom, rotation, avance de simulation et dessin, en fonctions pures testées sans navigateur.
- `web/src/components/viewer/ViewerPage.tsx` : couches (curseur, précédente/suivante), déplacements à vide, couches précédentes, 2D/3D (pièce entière en 3D), suivi de la couche en cours par la position remontée (`filePosition`, statut et progression), simulation locale ×1 à ×100 sans ordre machine, légende imprimé/laser. Lancement réservé à l’administrateur sur une machine prête, par la confirmation existante (`PrintFileDialog`).
- Libération : la lecture est annulée (corps HTTP annulé) au démontage ou au changement de fichier ; une seule boucle `requestAnimationFrame`, arrêtée en pause, en fin de fichier et au démontage ; `ResizeObserver`, molette et pointeurs détachés ; la clé de route démonte le visualiseur à chaque changement de fichier ou de session.
- Vérifications : `web/test/viewer.test.ts` (routes et refus, cadrage/zoom/rotation, simulation bornée, dessin, lecture avec progression, code d’erreur filtré, annulation qui libère la réponse, fichier local). Essai Chromium local avec un faux Moonraker (2 042 lignes, 40 couches) : ouverture depuis la liste, dessin 2D, 3D cadré, simulation qui avance, **aucune trame d’animation après sortie**, suivi « En direct · couche 21 / 40 · 50 % », aucune erreur console. Aucune recette sur le parc réel, ni tactile, ni très gros fichier.

## Lot notifications (06.2.3, #121)

- `#notifications` (administrateur ; lien du menu Compte) : `web/src/components/admin/NotificationsPage.tsx`, un formulaire par canal. ntfy et SMTP s’enregistrent (`POST /api/notifications` avec `{ ntfy }` **ou** `{ smtp }`) et se testent séparément : un canal incomplet ou un ntfy interne non installé ne bloque plus l’autre.
- Validation unique `src/application/notifications.ts` (`ntfySettings`, `smtpSettings`), importée par React : le champ en cause (`smtp.from`, `ntfy.url`…) est signalé sous la saisie avec le format attendu ; le serveur reste l’autorité. Un canal absent de la requête garde sa configuration ; l’interface conservée, qui envoie les deux canaux, garde son comportement.
- Secrets jamais relus : champ vide = conservé tant que serveur, port, chiffrement et identifiant ne changent pas ; affichage masqué au changement d’onglet. Bouton de test grisé avec explication tant que le canal n’est pas activé et enregistré ; seul le résultat accepté/refusé est affiché, jamais la réponse du fournisseur.
- Vérifications : `src/application/services.test.ts` (#121 : enregistrement d’un seul canal, conservation de l’autre et du mot de passe, champs en cause). Chromium local : ntfy externe incomplet non enregistré, adresse d’expédition `mail.didrod.fr` signalée, SMTP enregistré seul, test grisé puis accepté, aucune erreur console. Envoi réel confirmé par l’utilisateur sur son LXC.

## Lot administration (06.2.3)

- Routes administrateur `#diagnostics`, `#access` et `#machine/<id>/logs` (menu Compte et onglet Logs de la fiche) ; un observateur est renvoyé au parc, le serveur refuse de toute façon.
- `DiagnosticsPage` : 300 événements au plus depuis le démarrage, filtre parc/FabCore/machine, dernier rapport MQTT et dernière image. `AccessPage` : création d’observateur avec confirmation du mot de passe, jamais réaffiché ; doublon, limite et stockage indisponible expliqués. `LogsPanel` : 500 dernières entrées, recherche locale, détails en texte (jamais HTML), téléchargement complet.
- Première installation en React (jeton, administrateur, confirmation) ; le parc s’ouvre après activation. Correction associée : après connexion ou activation, l’écran restait sur le formulaire (session relue sans son observateur) ; la connexion revient désormais à la page ouverte.
- Libellés : catalogue `codes` (problèmes machine, messages de diagnostic, événements de journal, états) extrait des tables de l’interface conservée, aussi utilisé pour le problème affiché sur la fiche. Un code inconnu reste affiché tel quel.
- Vérifications : Chromium local : jeton refusé puis activation, observateur créé puis doublon refusé, diagnostics traduits, logs machine, déconnexion/reconnexion React ; aucune erreur console.
- Ce document, vidé par erreur lors de #131, est restauré depuis sa version précédente avec les ajouts de #131.

## Version, mise à jour et menu Compte

- `GET /api/version` (toute session) : commit installé lu directement dans `.git` (HEAD détachée, branche, références regroupées ; aucun lancement de git, impossible pour un service à utilisateur dédié), dernier commit de `main` lu sur GitHub en HTTPS (protocole Git, sans quota d’API), cache serveur de 10 min, 5 min après échec ; une mise à jour faite entre-temps est relue aussitôt. `src/application/version.ts`.
- Interface : version relue à chaque changement de page. En bas à gauche, « Version abc1234 · à jour », ou un encadré « Mise à jour disponible » bien visible (et dans le menu Compte sur mobile). Administrateur : fenêtre « Ne pas me rappeler » (cette version ; une version plus récente est annoncée à nouveau), « Me rappeler plus tard » (24 h au plus une fois), « Faire la mise à jour » (commande `fabcore update` à copier : l’interface ne lance pas la mise à jour, qui demande les droits root du serveur). Choix gardés dans le navigateur.
- Menu Compte refermé à chaque changement de page ; rôle affiché à côté du menu, plus en bas de la barre latérale.
- Vérifications : `src/application/version.test.ts`, `web/test/update-prompt.test.ts` ; Chromium local avec dépôt d’origine simulé : fenêtre affichée puis « plus tard » respecté au changement de page, encadré visible, menu refermé après un lien et après la navigation latérale, une seule interrogation de GitHub.

## Fiche machine : mise en page alignée

- Trois rangées en paires, hauteurs alignées : Fabrication | Déplacements, Caméra | Températures, Filaments | Actions rapides. Une colonne sous 900 px.
- Réglages en lignes alignées (nom | état | commande) ; éclairage en interrupteur, vert quand allumé ; libellés de saisie portés par `aria-label`. Chauffes : mesure, consigne remontée et saisie sur la même ligne.
- Caméra : clic sur l'image pour agrandir/réduire dans la page ; « Pleine page » occupe la fenêtre du navigateur (pas le plein écran système), Échap pour revenir. Un seul flux à la fois.
- Correctif : la politique de sécurité autorise désormais les images `blob:` (`img-src 'self' blob:`), nécessaires à l'aperçu caméra React, qui échouait jusque-là.

## Ajout, scan et paramètres de machine

- `#machines/add` : scan d'un réseau local (appareils reconnus, déjà ajoutés signalés), formulaire prérempli ; ou saisie manuelle par type (catalogue `GET /api/connectors`, administrateur). Test de connexion sans enregistrement, appairage M2, enregistrement vérifié par le serveur, puis ouverture de la fiche.
- `#machine/<id>/settings` : connexion modifiable (secrets jamais relus, vide = conservé), « Détecter à nouveau » sur le réseau de la machine (adresse, mode et ports repris, enregistrement explicite), suppression confirmée. Les machines Bambu Cloud renvoient vers les comptes cloud.
- Anciens liens `/?screen=add` et `/?machine=<id>&tab=settings` redirigés vers ces écrans.
## Console G-code

- `#machine/<id>/console` (administrateur, machines avec terminal) : une ligne par envoi, réponses affichées en entier en texte brut (Moonraker : 100 messages, 8 000 caractères chacun, 64 000 au total, au lieu de 30 × 500), historique ↑/↓, lectures rapides selon le connecteur, journal conservé pendant la session du navigateur.
- Pendant une impression, le serveur exige une confirmation explicite pour toute commande autre qu'une lecture d'état ; un résultat inconnu n'est jamais renvoyé automatiquement.
- L'ancien lien `/?machine=<id>&tab=console` redirige vers cet écran.

## Comptes cloud (MIG-06.2.3 lot B)

> **Retiré le 14 décembre 2026** ([#190](https://github.com/enamaryn/FabCORE/pull/190)) : FabCore se connecte uniquement en LAN. L’écran `#cloud` et ses routes n’existent plus ; `/?screen=cloud` répond 404. Section conservée pour l’historique.

- `#cloud` (menu Compte, administrateur) : certificats applicatifs Bambu (import des 3 PEM, URL de renouvellement, renouvellement immédiat, échéances), comptes constructeur (ajout, connexion mot de passe puis code, déconnexion, suppression confirmée), inventaire des machines (ajout automatique au parc, retrait confirmé), suivi cloud (températures, AMS, modules ; relecture locale toutes les 5 s, jamais de requête Bambu) et journal du compte (300 lignes, téléchargement).
- Les secrets (mot de passe, code, URL de renouvellement) sont lus une fois dans le champ puis effacés ; jamais placés dans l'état React ni le stockage du navigateur.
- L'ancien lien `/?screen=cloud` redirige vers cet écran. L'ancienne interface (`poc/live.js`, `poc/cloud.js`) est ensuite retirée, avec ses tests d'interface ; les scripts `/live.js`, `/shared.js`, `/cloud.js` et `/gcode.mjs` ne sont plus servis.
