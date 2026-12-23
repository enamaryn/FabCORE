# Recette de la candidate MVP (MIG-08)

Cette feuille sert à clôturer [MIG‑06 et MIG‑08](MIGRATION-MVP.md). Elle se déroule dans l’ordre, sur une **copie** de l’installation existante, puis se termine par la bascule officielle. Chaque étape donne l’action, le résultat attendu et la conduite à tenir en cas d’échec. Cocher la case lorsque le résultat est conforme. Sinon, noter « échoué » ou « à faire » et l’écart observé dans le [relevé final](#r16--consigner-le-résultat).

Les commandes sont à lancer par l’exploitant, dans le LXC indiqué, avec le compte qui a installé FabCore. Aucune commande n’est lancée à distance par un assistant. La [matrice de parité MIG‑06](MIG-06-PARITY.md) détaille les variantes et la couverture automatique existante. Le [guide d’exploitation](../poc/README.md) décrit chaque fonction en détail.

## Règles de la recette

- **Une seule connexion par machine.** Pendant que la copie tourne, le FabCore de production reste arrêté. Deux instances connectées à la même P2S ou à la même CC2 faussent la recette et peuvent saturer la machine. Pour interrompre la recette, arrêter la copie puis redémarrer la production.
- **Pas de commande machine hors de l’étape [R12](#r12--commandes-supervisées).** Ne lancer ni impression, ni chauffe, ni mouvement avant. Les étapes de R12 se font devant la machine, plateau dégagé.
- **Aucun secret dans les relevés.** Ne pas copier dans cette feuille, dans une issue ou dans une PR un jeton, un mot de passe, un code TOTP, un code de récupération, une URL PostgreSQL ou un code d’accès machine. Le `requestId`, le code d’erreur et le statut HTTP suffisent.
- **Une étape bloquante échouée arrête la bascule.** Les étapes marquées *(facultatif)* concernent une fonction que l’atelier n’utilise pas. Les noter « non applicable ».
- **Conduite par défaut en cas d’échec :** relever l’heure, l’URL, le `requestId` éventuel, puis exporter les journaux utiles (`journalctl -u fabcore --since "10 min ago"`, journal machine depuis la fiche, page Diagnostics). Continuer avec les étapes indépendantes.

## R0 · Préparer

- [x] **R0.1 · Remplir le relevé de départ**
  - Action : compléter le tableau ci-dessous.
  - Attendu : chaque machine a un modèle, un firmware et un mode de connexion connus.
  - Si échec : un firmware inconnu se lit sur l’écran de la machine ou dans l’application constructeur. À défaut, noter « non relevé ».

| Élément | Valeur |
| --- | --- |
| Date de la recette | |
| Commit de production (`fabcore status`) | |
| Commit candidat après mise à jour | |
| Stockage de production (`state.json` ou PostgreSQL) | |
| Navigateurs testés (ordinateur, téléphone) | |
| Applications TOTP sur deux téléphones | |
| Pocket ID (version, URL de la copie) | |
| Machines : modèle · firmware · mode (LAN, Développeur) | |

- [x] **R0.2 · Réunir le matériel**
  - Action : prévoir deux téléphones avec une application TOTP, un ordinateur, un téléphone pour l’affichage étroit, un accès à la boîte mail SMTP de test et à l’application ntfy, l’accès administrateur Proxmox et Pocket ID.
  - Attendu : tout est disponible avant de commencer R1.
  - Si échec : les étapes R7 (deux téléphones), R8 (Pocket ID) et R9 (canaux) peuvent être reportées. Les marquer « à faire ».

## R1 · Sauvegarder la production et créer la copie

- [x] **R1.1 · Relever l’état de la production**
  - Action : dans le LXC de production, `fabcore status`.
  - Attendu : la version, l’état du service, le dossier de données, le stockage et la dernière sauvegarde s’affichent.
  - Si échec : commande introuvable → `/usr/local/bin/fabcore status` (root) ou `~/.local/bin/fabcore status`. Si elle reste absente, relancer `bash scripts/install.sh` depuis le dossier FabCore.

- [x] **R1.2 · Sauvegarder et vérifier l’archive**
  - Action : `fabcore backup`, puis `fabcore restore <archive> --check` avec le chemin affiché. Copier l’archive et son `.sha256` hors du LXC.
  - Attendu : « Archive valide (json ou postgresql, créée …, version …). Aucune modification. » La version correspond au commit relevé en R0.1.
  - Si échec : ne pas continuer. Vérifier l’espace disque (`df -h`) et, avec PostgreSQL, la présence de `pg_dump` de la même version majeure que le serveur.

- [ ] **R1.3 · Vérifier que les clés sont dans l’archive**
  - Action : `tar -xzf <archive> --to-stdout data.tar | tar -t | grep -E 'state.json|totp.key'`.
  - Attendu : `state.json` (stockage JSON), `totp.key` si un 2FA a déjà été activé.
  - Si échec : une clé absente rend illisibles les secrets qu’elle protège. Ne pas continuer avant d’avoir compris pourquoi.

- [x] **R1.4 · Créer la copie**
  - Action : dans Proxmox, prendre un instantané du LXC de production, puis le **cloner en clone complet** vers un nouvel identifiant, avec un autre nom d’hôte. Arrêter le service FabCore de production (`systemctl stop fabcore`, ou `Ctrl+C` dans le terminal), puis démarrer la copie.
  - Attendu : la copie démarre avec sa propre adresse IP. La production est arrêtée mais intacte.
  - Si échec : un clone impossible à chaud se fait depuis l’instantané. Base PostgreSQL externe : créer une base de copie séparée et y restaurer l’archive avec `FABCORE_SERVICE=none FABCORE_DATA=<copie> FABCORE_DATABASE_URL=<base de copie> fabcore restore <archive> --yes`. Ne jamais faire pointer la copie vers la base de production.

- [x] **R1.5 · Adapter l’accès à la copie**
  - Action : ouvrir un tunnel SSH vers la copie (`ssh -N -L 3000:127.0.0.1:3000 utilisateur@IP_DE_LA_COPIE`) ou un nom HTTPS dédié. Ajuster `FABCORE_ORIGIN` si l’URL change.
  - Attendu : `/app` de la copie s’ouvre et affiche l’écran de connexion.
  - Si échec : une réponse 421 indique que l’adresse utilisée ne correspond pas à `FABCORE_ORIGIN`. Corriger la variable et redémarrer.

## R2 · Mettre à jour la copie et contrôler sa santé

- [x] **R2.1 · Mettre à jour**
  - Action : dans la copie, `fabcore update`. Si FabCore tourne dans un terminal, l’arrêter avant, puis relancer `bash scripts/install.sh` après.
  - Attendu : une sauvegarde `avant-mise-a-jour` est créée, puis le code passe au dernier `main`. `fabcore status` affiche le nouveau commit, à reporter en R0.1.
  - Si échec : le script rétablit la version précédente. Relever le message, puis `fabcore update --check` pour comparer les commits.
  - Depuis MVP-03.4 : la nouvelle version doit répondre en HTTP après redémarrage ; sinon le code et l’archive `avant-mise-a-jour` sont remis automatiquement. `fabcore rollback --check` affiche alors la version précédente et l’archive associée.

- [x] **R2.2 · Contrôler la santé sans action machine**
  - Action : dans la copie, exécuter les trois contrôles suivants.
    - `curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' http://127.0.0.1:3000/` → `303 …/app`
    - `curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3000/app` → `200` (le premier appel peut attendre la compilation de l’interface)
    - `curl -s http://127.0.0.1:3000/api/session` → `"installed":true` et `"authenticated":false`
  - Attendu : les trois réponses sont conformes, et `journalctl -u fabcore -n 50` ne montre aucune erreur au démarrage.
  - Si échec : 500 sur `/app` → `npm run build:web` dans le dossier FabCore, puis relire le message de compilation. Service arrêté → `journalctl -u fabcore -n 100`.

## R3 · Passer la copie de `state.json` à PostgreSQL

À faire seulement si la production est encore en JSON. Si elle est déjà sur PostgreSQL, exécuter `fabcore database check` et passer à R4.

- [x] **R3.1 · Relever les données avant import**
  - Action : connecté en administrateur, noter le nombre de machines, d’observateurs, l’état ntfy et SMTP, et une bobine manuelle renseignée.
  - Attendu : un état de référence noté dans le relevé.
  - Si échec : sans connexion possible, s’arrêter et consigner l’erreur de connexion.

- [x] **R3.2 · Basculer avec la commande tout-en-un**
  - Action : en root dans la copie, `fabcore database setup` puis taper `POSTGRESQL`. Sans service systemd, démarrer ensuite FabCore avec `FABCORE_CONFIG=/etc/fabcore/database.env`.
  - Attendu : PostgreSQL 16 ou plus est présent, la sauvegarde `avant-postgresql` est créée, le rapport d’import ne contient aucune anomalie bloquante, et « FabCore utilise PostgreSQL » s’affiche. `fabcore status` indique `Stockage : PostgreSQL`.
  - Si échec : la commande revient seule sur `state.json`. Relever le code du rapport, par exemple `database-not-empty` ou `database-import-required`. Le rapport contient des codes et des chemins, jamais de valeur.

- [x] **R3.3 · Comparer après import**
  - Action : `fabcore database check`, puis se reconnecter en administrateur et en observateur et comparer avec R3.1.
  - Attendu : mêmes machines, mêmes noms, observateurs et réglages de notification. Les états des machines reviennent dans la minute.
  - Si échec : noter l’élément manquant. Le retour arrière se répète en R14, ne pas corriger à la main dans la base.

- [x] **R3.4 · Vérifier la sauvegarde PostgreSQL**
  - Action : `fabcore backup`, puis `fabcore restore <archive> --check`.
  - Attendu : « Archive valide (postgresql, …) ». Conserver ce chemin pour R14.
  - Si échec : `pg_dump … introuvable` → installer `postgresql-client-<version>` de la même version majeure que le serveur.

## R4 · Interface `/app` dans le navigateur

- [x] **R4.1 · Anciens favoris et icône**
  - Action : ouvrir `/`, un ancien lien `/?machine=<id>&tab=files` copié depuis la barre d’adresse de la production, et `/?screen=notifications`.
  - Attendu : chaque lien arrive sur l’écran correspondant de `/app` (fiche machine onglet Fichiers, Notifications). L’onglet du navigateur affiche l’icône FabCore et le titre « FabCore ».
  - Si échec : noter le lien exact et l’adresse d’arrivée.

- [x] **R4.2 · Administrateur et observateur**
  - Action : se connecter en administrateur, créer un observateur de test dans Accès, puis se connecter avec lui dans une fenêtre privée.
  - Attendu : l’observateur lit le parc, les fiches et les fichiers autorisés. Il ne voit ni l’ajout de machine, ni l’administration, ni les commandes. Un essai direct d’écriture renvoie 403.
  - Si échec : noter l’écran et l’action visible à tort. Le serveur doit refuser même si un bouton apparaît.

- [x] **R4.3 · Navigation, affichage et langues**
  - Action : parc → fiche → fichiers → visualiseur → retour, à la souris puis au clavier (Tab, Entrée, Échap). Recommencer sur téléphone. Basculer les thèmes clair, sombre et système, puis FR et EN.
  - Attendu : aucun débordement horizontal, le focus reste visible, les textes sont traduits, le retour ramène à l’écran précédent.
  - Si échec : capture d’écran avec la largeur de la fenêtre et la langue.

- [x] **R4.4 · Caméra**
  - Action : ouvrir l’aperçu puis le direct sur une CC2 et sur la P2S, quitter la fiche, revenir.
  - Attendu : le flux se ferme à la sortie de la fiche. Une interruption CC2 indique la phase, le code sûr, la première image vue ou non, et le `requestId`.
  - Si échec : relever le `requestId` dans le journal machine.

- [x] **R4.5 · Temps réel**
  - Action : sur une fiche ouverte, couper le Wi-Fi du poste 30 secondes puis le rétablir. Recommencer pendant la saisie d’un réglage.
  - Attendu : l’interface signale la coupure, relit le dernier état au retour et ne renvoie aucune écriture. La saisie en cours est conservée.
  - Si échec : noter l’heure et vérifier dans le journal machine qu’aucune commande n’est partie deux fois.

- [x] **R4.6 · Fichiers**
  - Action : sur une machine avec stockage, trier puis rechercher, télécharger le fichier sélectionné et l’ouvrir dans le visualiseur.
  - Attendu : le fichier téléchargé est bien celui sélectionné. Le transfert et le lancement restent deux actions séparées, aucun lancement n’est proposé sans confirmation.
  - Si échec : noter le nom affiché et le nom reçu.

- [ ] **R4.7 · Téléphone : listes de machines et menu du compte (MVP-12.3)**
  - Action : sur un téléphone, avec au moins une machine au nom long, ouvrir **Historique**, **Diagnostics**, **Journal d’audit** et l’onglet **Fichiers** d’une machine. Ouvrir **Compte et paramètres**, puis **Comptes et accès**. Passer en anglais et recommencer.
  - Attendu : aucune page ne défile horizontalement ; les listes déroulantes et le bouton **Actualiser** restent dans l’écran ; l’entrée du menu s’appelle « Comptes et accès » (« Accounts and access ») et ouvre l’écran des comptes.
  - Si échec : capture d’écran avec le modèle du téléphone et la langue.

- [ ] **R4.9 · Thème du compte sur deux appareils (MVP-01.7)**
  - Action : sur l’ordinateur, choisir le thème clair dans **Compte et paramètres**. Se connecter avec le même compte sur le téléphone. Choisir ensuite **Système** sur le téléphone, puis recharger l’ordinateur. Se connecter enfin avec un autre compte sur l’ordinateur.
  - Attendu : le téléphone s’ouvre en thème clair dès la connexion ; l’ordinateur passe en « Système » au rechargement ; l’autre compte garde son propre thème.
  - Si échec : noter le navigateur et le thème affiché.

- [ ] **R4.8 · Clavier et lecteur d’écran (MVP-12.4)**
  - Action : sans souris, depuis l’écran de connexion, se connecter, ouvrir une machine, son onglet **Fichiers**, ouvrir **Lancer** puis **Annuler** avec Échap, aller dans **Production** et faire défiler le planning avec les flèches. Recommencer en thème clair. Puis activer VoiceOver (iPhone ou Mac) ou NVDA (Windows) et parcourir la vue d’ensemble et une fiche machine.
  - Attendu : chaque élément atteint montre un cadre de focus ; aucune action ne demande la souris ; Échap ferme la fenêtre et rend le focus au bouton ; le lecteur annonce le logo « FabCore Community », les boutons et les états des machines dans la langue choisie.
  - Si échec : noter l’écran, l’élément et le navigateur ou le lecteur utilisé.

## R5 · Assistant de première installation sur un dossier neuf

Se fait dans la copie, avec une seconde instance JSON sur un autre port. Arrêter le service de la copie pendant cette étape pour ne pas connecter deux fois les machines (`systemctl stop fabcore`).

- [x] **R5.1 · Démarrer une installation vierge**
  - Action : depuis le dossier FabCore de la copie, `FABCORE_DATA=/root/fabcore-neuf FABCORE_PORT=3100 FABCORE_ORIGIN=http://127.0.0.1:3100 npm start`. Ouvrir un tunnel sur le port 3100 et afficher `http://127.0.0.1:3100/app`.
  - Attendu : le terminal affiche un jeton d’activation valable 15 minutes. L’assistant s’ouvre sur l’étape Activation, numérotée 1 sur 8.
  - Si échec : port occupé → choisir un autre port et adapter `FABCORE_ORIGIN` et le tunnel.

- [x] **R5.2 · Jeton refusé, puis expiré**
  - Action : saisir un faux jeton. Attendre 15 minutes et saisir le vrai.
  - Attendu : le faux est refusé, l’expiré aussi. Après `Ctrl+C` et redémarrage, un nouveau jeton s’affiche et fonctionne.
  - Si échec : noter le message affiché et le statut HTTP (outils du navigateur, onglet Réseau).

- [x] **R5.3 · Reprise après rechargement**
  - Action : après le contrôle du jeton, saisir l’identifiant et le mode, puis recharger la page.
  - Attendu : l’identifiant et le mode sont restaurés dans l’onglet. Le jeton et les mots de passe sont à ressaisir.
  - Si échec : noter le navigateur. Le stockage de session peut être désactivé en navigation privée.

- [x] **R5.4 · Activer**
  - Action : terminer Administrateur et Connexion en mode local, puis **Activer FabCore**. Ensuite, `curl -s -o /dev/null -w '%{http_code}\n' -X POST -H 'Origin: http://127.0.0.1:3100' -H 'Content-Type: application/json' -d '{}' http://127.0.0.1:3100/api/setup`.
  - Attendu : l’administrateur est connecté et les étapes 4 à 8 s’ouvrent. La commande `curl` répond `409`.
  - Si échec : une réponse autre que 409 est bloquante, l’installation ne doit pas pouvoir être refaite.

- [x] **R5.5 · Étapes 4 à 8**
  - Action : Notifications et SMTP (enregistrer et tester, voir R9), Découverte (scanner le réseau de l’atelier), Machines (nommer deux machines identiques, par exemple les deux CC2, et tester), Vérification.
  - Attendu : chaque test indique le résultat réel. Les deux machines identiques ont des noms distincts. Vérification relit sur le serveur le verrouillage, le mode, les canaux et le nombre de machines.
  - Si échec : noter l’étape et le message. Une étape facultative peut être passée sans bloquer la suite.

- [x] **R5.6 · Terminer plus tard et reprendre**
  - Action : à l’étape Découverte, choisir **Terminer plus tard**, se déconnecter, se reconnecter.
  - Attendu : l’assistant reprend à la même étape. Il reste accessible dans **Compte et paramètres → Assistant d’installation**.
  - Si échec : noter l’étape affichée à la reprise.

- [x] **R5.7 · Nettoyer**
  - Action : `Ctrl+C`, `rm -rf /root/fabcore-neuf`, puis `systemctl start fabcore`.
  - Attendu : la copie repart avec ses données (vérifier avec `fabcore status`).
  - Si échec : `journalctl -u fabcore -n 100`.

## R6 · Assistant sur l’installation copiée et ajout de machine

- [x] **R6.1 · Assistant depuis Compte et paramètres**
  - Action : sur la copie, ouvrir **Compte et paramètres → Assistant d’installation**.
  - Attendu : il s’ouvre directement sur les étapes 4 à 8, sans redemander d’activation. Vérification affiche l’état réel de la copie.
  - Si échec : noter l’étape affichée et le message.

- [ ] **R6.2 · Ajouter une machine manuellement**
  - Action : **Ajouter une machine**, saisir l’adresse d’une machine déjà dans le parc et cliquer **Tester la connexion** : le refus doit être immédiat. Puis, sur la copie, supprimer cette machine du parc et l’ajouter à nouveau (bouton œil pour vérifier le code LAN ou la clé API), tester puis enregistrer.
  - Attendu : adresse déjà enregistrée → « Cette machine est déjà enregistrée », sans connexion à la machine. Après suppression, le test réussit et la machine réapparaît dans le parc avec son état. La limite de huit machines est respectée.
  - Si échec : CC2 « a refusé d’enregistrer FabCore » → vérifier que la production est bien arrêtée (une seule instance par CC2), redémarrer la CC2 et réessayer. Sinon noter le type, le code d’erreur et le `requestId`.

## R7 · Second facteur (2FA)

Avec un compte local de test sur la copie, et deux téléphones A et B.

- [X] **R7.1 · Activation par QR code**
  - Action : **Compte et paramètres → Sécurité · 2FA**, confirmer le mot de passe, afficher un QR, **Annuler**, afficher un nouveau QR, le scanner avec A. Saisir un code faux, puis le bon.
  - Attendu : le premier QR ne fonctionne plus, le code faux est refusé, le bon active le 2FA. Dix codes de récupération s’affichent une seule fois. Les autres sessions du compte sont fermées.
  - Si échec : vérifier l’heure du téléphone et du serveur (`timedatectl`). Après cinq erreurs, recommencer avec un nouveau QR.

- [X] **R7.2 · Mot de passe seul refusé**
  - Action : se déconnecter, essayer le mot de passe seul, puis via **Autres moyens de connexion**. Se connecter avec un code de A, puis réessayer le même code.
  - Attendu : le mot de passe seul est refusé partout. Le code est accepté une fois, puis refusé au rejeu.
  - Si échec : bloquant pour la bascule. Noter le chemin de connexion utilisé.

- [X] **R7.3 · Persistance après redémarrage**
  - Action : `systemctl restart fabcore`, puis se connecter avec un nouveau code de A.
  - Attendu : connexion acceptée. `totp.key` est présent dans le dossier de données en mode `0600` (`ls -l <données>/totp.key`) et dans une nouvelle archive (`fabcore backup`, puis la commande de R1.3).
  - Si échec : clé absente ou illisible → bloquant, le 2FA serait perdu à la restauration.

- [X] **R7.4 · Codes de récupération**
  - Action : se connecter avec **Utiliser un code de récupération**. Se déconnecter et réutiliser le même code.
  - Attendu : accepté la première fois, refusé la seconde. La page Sécurité indique 9 codes restants.
  - Si échec : noter le compteur affiché.

- [X] **R7.5 · Changer de téléphone**
  - Action : **Changer de téléphone** avec un mot de passe faux, puis sans code : refus. Préparer avec un code de récupération, scanner avec B, **Annuler** : A fonctionne encore. Recommencer et confirmer avec un code de B.
  - Attendu : après confirmation, seul B fonctionne. Dix nouveaux codes s’affichent et les anciens sont refusés.
  - Si échec : noter l’étape. Ne supprimer l’entrée de A qu’après le succès.

- [X] **R7.6 · Régénérer les codes**
  - Action : **Régénérer les codes de récupération** avec mot de passe et code de B. Redémarrer le service et utiliser un nouveau code.
  - Attendu : les codes précédents sont refusés, un nouveau code fonctionne après redémarrage.
  - Si échec : noter le compteur avant et après.

- [X] **R7.7 · Désactiver**
  - Action : **Désactiver le 2FA** avec un code déjà utilisé, puis avec un nouveau code de B.
  - Attendu : le code déjà utilisé est refusé, le nouveau désactive. La connexion par mot de passe seul fonctionne de nouveau.
  - Si échec : noter le message. Un compte protégé par une règle serveur ne doit pas pouvoir retirer sa protection.

- [ ] **R7.8 · Accès de secours** *(facultatif)*
  - Action : définir temporairement `FABCORE_RECOVERY_CODE` (valeur `openssl rand -hex 32`), redémarrer, se connecter en administrateur avec mot de passe, 2FA éventuel et ce code. Retirer la variable et redémarrer.
  - Attendu : seul l’administrateur entre pendant le secours, OIDC et observateurs sont indisponibles. Après retrait, le mode normal revient.
  - Si échec : retirer la variable dans tous les cas avant de continuer.

## R8 · Pocket ID réel et mode hybride

Créer dans Pocket ID un **client séparé pour la copie**, avec l’URL de retour `https://<nom de la copie>/api/oidc/callback`. Ne pas modifier le client de production. La copie doit être servie en HTTPS.

- [X] **R8.1 · Configurer**
  - Action : renseigner `FABCORE_OIDC_ISSUER`, `FABCORE_OIDC_CLIENT_ID`, `FABCORE_OIDC_CLIENT_SECRET`, `FABCORE_OIDC_ADMIN_GROUP` et `FABCORE_OIDC_OBSERVER_GROUP` dans l’environnement du service de la copie, puis redémarrer.
  - Attendu : le bouton **Se connecter avec Pocket ID** apparaît sur l’écran de connexion.
  - Si échec : FabCore nomme la variable fautive au démarrage. Vérifier que le LXC joint l’URL HTTPS de Pocket ID.

- [X] **R8.2 · Groupes**
  - Action : se connecter avec un utilisateur du groupe administrateur, puis du groupe observateur, puis d’aucun groupe FabCore.
  - Attendu : rôles Administrateur puis Observateur. L’utilisateur sans groupe revient sur la page de connexion, sans session.
  - Si échec : vérifier la portée `groups` du client et les noms exacts des groupes.

- [ ] **R8.3 · Mode hybride**
  - Action : dans l’assistant, étape Connexion, choisir Hybride. Se connecter par Pocket ID, puis par **Autres moyens de connexion** avec un compte local.
  - Attendu : les deux fonctionnent. Un compte local avec 2FA doit toujours fournir son code.
  - Si échec : noter le mode affiché par Vérification.

- [ ] **R8.3 bis · Compte local portant le même identifiant que Pocket ID**
  - Règle : Pocket ID, ou mot de passe + 2FA ; le mot de passe seul uniquement si le compte n’a ni Pocket ID ni 2FA. Le compte est « lié » à sa première connexion Pocket ID réussie.
  - Action : 2FA désactivé, se connecter une fois par Pocket ID, se déconnecter, essayer le mot de passe seul. Puis, connecté par Pocket ID, ouvrir **Connexion à deux facteurs** et activer le 2FA (mot de passe demandé). Se déconnecter, se reconnecter par Pocket ID, puis par mot de passe + code.
  - Attendu : mot de passe seul refusé avec « Ce compte est lié à Pocket ID… ». La page 2FA indique le lien et permet l’activation. Avec 2FA actif, Pocket ID fonctionne sans code et le mot de passe exige le code.
  - Si échec : noter le message et le `requestId`. En dernier recours, `FABCORE_RECOVERY_CODE` (R7.8) rend l’accès administrateur.

- [ ] **R8.4 · OIDC uniquement**
  - Action : choisir OIDC uniquement, se déconnecter, essayer le mot de passe administrateur seul.
  - Attendu : refusé, y compris pour l’administrateur. La connexion Pocket ID fonctionne. Remettre ensuite le mode prévu pour la production.
  - Si échec : bloquant si la production doit tourner en OIDC uniquement.

- [ ] **R8.5 · Reprise de l’assistant après OIDC**
  - Action : sur une installation neuve configurée en OIDC (refaire R5.1 avec les variables OIDC et HTTPS), choisir **Terminer plus tard**, puis revenir par Pocket ID.
  - Attendu : l’assistant reprend à la même étape après la connexion Pocket ID.
  - Si échec : noter l’étape affichée.

## R9 · Notifications réelles

- [X] **R9.1 · ntfy**
  - Action : dans **Notifications**, choisir le serveur interne ou le serveur existant, enregistrer, **Envoyer un test**.
  - Attendu : l’interface confirme l’acceptation et le message arrive sur le téléphone abonné.
  - Si échec : serveur interne → `systemctl status fabcore-ntfy` et `curl -s http://127.0.0.1:8086/v1/health`. Identifiants d’abonné : `/etc/fabcore-ntfy/subscriber.txt`.

- [X] **R9.2 · SMTP**
  - Action : renseigner le relais, choisir STARTTLS ou TLS, enregistrer, **Envoyer un test** vers une adresse de test.
  - Attendu : le message arrive, hors courrier indésirable de préférence.
  - Si échec : noter le code renvoyé (authentification, TLS, refus du destinataire). Aucun mot de passe ne doit apparaître dans l’interface après enregistrement.

- [ ] **R9.3 · Alerte automatique de fin**
  - Action : ntfy ou SMTP configuré, lancer une courte impression (ou un G-code sans extrusion) et fermer le navigateur.
  - Attendu : à la fin annoncée par la machine, une alerte « fabrication terminée » arrive sur le téléphone ou dans la boîte mail, une seule fois. **Diagnostics** montre « Alerte automatique envoyée ». À distinguer du test d’envoi R9.1/R9.2.
  - Si échec : noter l’état affiché par la fiche à la fin (terminé ou disponible) et la trace des diagnostics.

- [ ] **R9.4 · Alerte hors ligne puis retour**
  - Action : couper une machine au repos (ou son câble réseau) une minute, puis la rallumer.
  - Attendu : une alerte « hors ligne » après environ 45 s, puis « de nouveau en ligne » au retour. **Tout éclairer** allume l’éclairage des machines filmées (comparer à l’écran de la P2S et de la CC2 Canvas), **Éteindre** sur une carte n’agit que sur sa machine, un observateur ne voit aucun bouton d’éclairage. Aucune autre commande n’est envoyée à la machine.

- [ ] **R9.5 · Écran Alertes**
  - Action : après R9.3 et R9.4, ouvrir **Alertes** en administrateur, puis avec un opérateur limité à une autre machine.
  - Attendu : badge des non lues ; l’administrateur voit les alertes et leur issue (« envoyée par ntfy », « non envoyée : aucun canal configuré »…) ; l’opérateur ne voit que ses machines. **Tout marquer comme lu** remet le badge à zéro pour ce compte seulement. Une nouvelle alerte apparaît sans recharger la page.

- [ ] **R9.6 · Préférences et envoi des alertes**
  - Action : en administrateur, **Notifications → Envoi des alertes** : décocher une machine pour ntfy, enregistrer, puis terminer une fabrication sur cette machine. Avec l’opérateur, **Alertes → Choisir mes alertes** : décocher « De nouveau en ligne », enregistrer.
  - Attendu : aucune notification ntfy pour cette machine ; l’alerte figure dans **Alertes** avec « non envoyée : exclue des réglages d’envoi » et `alert-muted` dans **Diagnostics**. L’opérateur ne voit plus les retours en ligne ; l’administrateur les voit toujours. L’opérateur ne peut cocher que ses machines.

- [ ] **R9.7 · Notifications push sur le téléphone**
  - Action : depuis `https://` sur le téléphone (iPhone : ajouter d’abord FabCore à l’écran d’accueil et l’ouvrir depuis l’icône), **Alertes → Notifications sur cet appareil → Activer**, accepter l’autorisation, puis **Envoyer un essai**. Fermer FabCore et terminer une fabrication. Refaire avec l’opérateur limité à une autre machine.
  - Attendu : l’essai arrive (« 1 appareil joint ») ; la fin arrive application fermée et ouvre la fiche machine au toucher ; l’alerte indique « envoyée par notification push » dans **Alertes** ; l’opérateur ne reçoit rien pour une machine qu’il ne voit pas. **Retirer** l’appareil arrête les envois.

- [ ] **R9.8 · Surveillance de ntfy**
  - Action : **Notifications → ntfy → Vérifier maintenant** ; puis arrêter le serveur ntfy (`sudo systemctl stop fabcore-ntfy` pour le serveur interne) et attendre une dizaine de minutes ; le relancer.
  - Attendu : « Fonctionne » après la vérification ; « En panne · Serveur injoignable » après deux vérifications ratées, un seul e-mail « ntfy ne répond plus » (et une notification push aux administrateurs abonnés), `ntfy-failing` dans **Diagnostics** ; au retour, « Fonctionne » et `ntfy-recovered`. **Désactiver ntfy** passe l’état à « Désactivé ».

- [ ] **R9.9 · Langue et avis de sécurité**
  - Action : **Notifications → Langue des messages envoyés → English**, puis **Envoyer un test** par e-mail ; inviter un compte avec une adresse réelle, le désactiver puis le réactiver dans **Comptes et accès**. Revenir en français.
  - Attendu : test et invitation en anglais ; le compte reçoit « Security: account disabled » puis « account enabled again », sans mot de passe ni jeton autre que le lien d’invitation. **Diagnostics** montre « Avis de sécurité envoyé ». L’interface ne change pas de langue.

- [ ] **R9.10 · Température anormale et intervention requise**
  - Action : pendant une impression d’essai sur une machine Klipper, provoquer une pause depuis l’écran de l’imprimante (ou une fin de filament), puis reprendre. Ensuite, baisser la consigne de buse depuis l’imprimante puis la remettre (ou couper brièvement le ventilateur de la buse si c’est sans risque) ; ne pas débrancher de chauffe.
  - Attendu : une alerte « intervention requise » à la pause faite sur la machine, aucune pour une pause demandée dans FabCore. Une consigne changée sur la machine ne déclenche pas d’alerte ; un écart de plus de 15 °C tenu environ trois minutes déclenche une seule « température anormale » avec les deux valeurs.

## R10 · Découverte dans l’atelier

- [X] **R10.1 · Scanner le réseau**
  - Action : **Ajouter une machine → Détecter sur le réseau**, choisir le sous-réseau de l’atelier, lancer le scan.
  - Attendu : les machines détectables apparaissent : Moonraker (port 7125 et instances voisines), CC1 (SDCP), P2S (certificat Bambu), CC2 selon le firmware. Les machines déjà enregistrées sont signalées.
  - Si échec : une CC2 absente du scan reste ajoutable à la main, c’est une limite connue. Noter le modèle et le firmware.

## R11 · État en direct par machine, en lecture seule

Pour chaque machine du relevé, cocher les lignes qui s’appliquent. Relever en cas d’échec le statut HTTP et le `requestId` du journal machine.

| Machine | Vérifier en lecture seule | ☐ |
| --- | --- | --- |
| Bambu P2S (LAN) | Identité, températures, AMS, état, caméra aperçu et direct, liste FTPS, téléchargement d’un fichier | ☐ |
| Elegoo CC2 officielle (Canva) | Identité, températures, CANVAS, caméra, liste interne, téléchargement (relever l’issue et la phase) | ☐ |
| Klipper / Moonraker | Températures, état, fichiers, lecture de la configuration, réponses de la console à `M115` | [Partiel](COMPATIBILITY.md#recette-klipper-du-14-décembre-2026) |
| OctoPrint / PrusaLink *(facultatif)* | État, fichiers | ☐ |
| Elegoo CC1 *(facultatif)* | État SDCP, copies FabCore | ☐ |
| xTool M2 *(facultatif)* | Session, caméra | ☐ |
| Longer Ray5 *(facultatif)* | État GRBL, carte SD à l’arrêt, aucun bouton de lancement après envoi ou dans le visualiseur, suivi après démarrage local | ☐ |

- [X] **R11.1 · Coupure réseau d’une machine**
  - Action : débrancher ou couper le Wi-Fi de la P2S puis d’une CC2 pendant une minute, puis rétablir.
  - Attendu : la machine passe hors ligne, puis revient sans redémarrer FabCore, sans état périmé et sans commande rejouée.
  - Si échec : noter la durée avant retour et exporter le journal machine.

- [ ] **R11.3 · Une machine muette ne bloque pas les autres (MVP-01.5)**
  - Action : pendant que plusieurs machines sont suivies, débrancher l’alimentation réseau d’une seule machine Klipper ou de la P2S (ou bloquer son adresse sur le routeur pour qu’elle ne réponde plus du tout), puis observer la vue d’ensemble et **Machines** pendant deux minutes. Rétablir la machine.
  - Attendu : les autres machines continuent de se mettre à jour sans pause ; la machine muette passe hors ligne en moins de 10 s, avec un motif de connexion ou « La machine ne répond plus dans le délai de lecture » ; elle revient seule au rétablissement, sans commande rejouée.
  - Si échec : noter l’heure, la machine et les machines figées, et exporter le journal de diagnostic.

- [X] **R11.2 · Modifier puis supprimer une machine connectée**
  - Action : renommer une machine, puis supprimer une machine ajoutée pour l’essai.
  - Attendu : aucune connexion résiduelle dans le journal de diagnostic après suppression.
  - Si échec : noter l’heure et le `requestId`.

## R12 · Commandes supervisées

Devant la machine, avec un petit fichier de test, uniquement les commandes que le modèle annonce.

- [X] **R12.1 · Envoi et lancement séparés**
  - Action : envoyer un fichier, relire la liste, puis lancer avec confirmation.
  - Attendu : l’envoi n’entraîne aucun lancement. Le lancement n’est annoncé qu’une fois l’impression réellement démarrée.
  - Si échec : arrêter depuis la machine. Noter le résultat affiché (refusé, inconnu) et vérifier qu’il n’y a pas eu de double envoi.

- [ ] **R12.2 · Pause, reprise et arrêt**
  - Action : sur P2S puis sur CC2, Pause, Reprise si prise en charge, puis Stop avec confirmation.
  - Attendu : chaque action est confirmée par l’état de la machine. Une réponse perdue affiche « inconnu » sans renvoi.
  - Si échec : arrêter depuis l’écran de la machine. Sur P2S en mode non développeur, un refus `bambu-authorization` est un résultat attendu à noter.

- [ ] **R12.3 · Chauffe et réglages**
  - Action : régler une température de buse basse, puis couper. En cours d’impression, modifier vitesse ou ventilation.
  - Attendu : confirmation demandée pendant une fabrication, valeur appliquée lisible sur la fiche, aucun doublon.
  - Si échec : couper la chauffe depuis la machine.

- [ ] **R12.4 · Klipper/Moonraker par instance**
  - Relever les versions de Klipper et Moonraker, vérifier la liaison MCU et identifier la machine par son origine complète, port compris. En cas de `shutdown`, suspendre les essais de pilotage.
  - Refaire R11, comparer températures et état à Mainsail ou Fluidd. Vérifier la caméra uniquement si un flux MJPEG est déclaré.
  - En présence de l’opérateur, refaire R12.1 sur un fichier adapté à la machine. Confirmer pause, reprise et annulation sur la machine et dans FabCore. Consigner séparément les résultats de chaque instance dans R16.

- [ ] **R12.5 · P2S LAN en mode développeur**
  - Relever le firmware et les modules AMS. Vérifier R11 et comparer la liste des fichiers au stockage réel. Envoyer un petit lot sous des noms distincts, vérifier les tailles et l’absence de lancement.
  - Sous supervision, tester séparément la bobine externe et un 3MF P2S mono-plateau avec AMS standard. Vérifier sur l’écran de la machine les emplacements réellement utilisés et l’état remonté. Consigner le résultat par mode dans R16.
  - Vérifier pause, reprise et annulation. Si le résultat est incertain, contrôler la machine avant toute autre tentative. Ne pas étendre le statut de la P2S aux A1, P1 ou X1.

- [ ] **R12.6 · Elegoo CC1 et CC2 officielles**
  - Distinguer CC1 SDCP et CC2 MQTT. Pour la CC2 OpenCentauri, suivre R12.4. Relever versions et ports. Vérifier séparément la caméra de la [Canva officielle](protocols/ELEGOO-LAN.md#recette-du-14-décembre-2026).
  - Hors impression, transférer un fichier adapté sous un nouveau nom, vérifier la taille et l’absence de lancement, puis le téléchargement. CC1 ne liste que les copies FabCore. CC2 interroge le stockage interne.
  - Pour la CC2 avec CANVAS, choisir un fichier dont les outils et matériaux sont connus. Confirmer chaque emplacement et contrôler le filament effectivement chargé sous surveillance. Ne valider ni le choix des bobines ni le lancement sur le seul accusé MQTT.
  - Contrôler Pause et Stop. Tester Reprise uniquement sur CC1 pour les connecteurs Elegoo officiels. Consigner séparément les résultats dans R16.

- [ ] **R12.7 · OctoPrint avec imprimante physique**
  - La [recette virtuelle](protocols/HTTP-LAN.md#octoprint-203--recette-virtuelle-du-14-décembre-2026) couvre la liaison logicielle. Relever séparément la version du serveur, le modèle et le firmware réels.
  - Vérifier l’aperçu, le direct et le retour à l’aperçu avec la caméra de la machine. Contrôler les températures et l’état après reconnexion.
  - Sous supervision, reprendre R12.1 et R12.2 avec un fichier adapté. Comparer les changements sur la machine et la fiche FabCore, notamment la fin de la mise en pause. Reporter les résultats dans R16.

- [ ] **R12.8 · PrusaLink**
  - Consigner le modèle, le firmware, la version de PrusaLink, le stockage et le mode d’authentification dans R16. Tester une instance LAN avec clé API. Les [essais simulés](protocols/HTTP-LAN.md#prusalink--essais-simulés-du-15-décembre-2026) ne valident aucun modèle.
  - Vérifier l’inventaire et les sous-dossiers. Envoyer un nouveau fichier adapté, vérifier que l’impression ne démarre pas, puis comparer les octets téléchargés à l’original. Confirmer le refus d’un doublon. Refaire le test en binaire uniquement si le firmware le prend en charge.
  - Sous supervision, confirmer séparément le lancement, la pause, la reprise et l’annulation du même travail. Comparer les états à l’écran de l’imprimante et dans FabCore. En cas de réponse perdue, contrôler l’état avant toute nouvelle action.

- [ ] **R12.9 · Creality selon firmware**
  - Consigner dans R16 chaque modèle et version séparément (K1, K1C, K1 Max, K2, K2 Plus et variante exacte d’Ender). Identifier [l’interface disponible](protocols/CREALITY-LAN.md). Utiliser R12.4 pour Moonraker ou R12.7 pour OctoPrint.
  - Sur Creality OS, comparer état, températures, fichier et progression à l’écran de la machine. Vérifier la déconnexion, la disparition des mesures périmées, la reconnexion et l’absence de commande spontanée.
  - Contrôler l’aperçu puis le direct MJPEG si disponible. Noter les modèles WebRTC séparément.
  - Sur une impression de test lancée par l’opérateur et sous sa surveillance, confirmer pause, reprise et annulation. Noter les codes natifs et les délais. En cas de doute, contrôler la machine avant toute autre commande.

- [ ] **R12.10 · Historique des fabrications et événements**
  - Action : après R12.2, ouvrir **Historique**. Vue **Fabrications** : filtrer par machine, période et issue. Vue **Événements** : filtrer sur **Commande** et sur **Alerte**. Redémarrer le service FabCore pendant une impression d’essai, puis rouvrir **Historique** une fois la fabrication finie. Se connecter avec un compte opérateur limité à une machine.
  - Attendu : chaque fabrication observée apparaît avec machine, fichier, début, fin, durée et issue (terminée, en erreur, arrêtée, interrompue). La pause, la reprise et l’arrêt envoyés depuis FabCore apparaissent avec le compte qui les a demandés. Après le redémarrage, la fabrication reste suivie jusqu’à sa fin. L’opérateur ne voit que sa machine. Aucune commande n’est envoyée par l’écran Historique.

- [ ] **R12.11 · Bibliothèque et envoi vers une machine**
  - Action : ouvrir **Bibliothèque**, déposer un petit G-code d’essai adapté à une machine disponible, le télécharger et comparer sa taille. **Envoyer vers une machine** : choisir une seule machine, garder ou modifier le nom, envoyer. Choisir **Ne pas lancer**, vérifier le fichier dans **Fichiers** de la machine, puis le renvoyer sous le même nom. Avec un compte opérateur, vérifier la liste des machines proposées et le retrait d’un fichier déposé par l’administrateur. Sur une copie entre machines (**Transférer**), vérifier qu’une seule destination est proposée.
  - Attendu : téléchargement identique à l’original ; envoi vers une seule machine, aucune fabrication lancée ; second envoi refusé « Un fichier porte déjà ce nom » ; l’opérateur ne voit que ses machines et ne peut pas retirer le fichier de l’administrateur ; l’envoi apparaît dans **Historique → Événements** avec son auteur.

- [ ] **R12.12 · Visualiseur : G-code binaire et bibliothèque**
  - Action : sur une Prusa (PrusaLink), ouvrir **Fichiers** et cliquer **Visualiser** sur un `.bgcode` tranché par PrusaSlicer. Faire de même avec un `.bgcode` déposé dans **Bibliothèque**, puis avec un G-code texte de la bibliothèque. Sur un ordinateur, ouvrir **Visualiser un fichier local** et choisir un `.bgcode`.
  - Attendu : couches et trajectoires identiques à l’aperçu de PrusaSlicer ; aucun fichier modifié ni lancé ; le bouton de retour ramène à la bibliothèque ; un `.bgcode` abîmé affiche « G-code binaire illisible » sans bloquer la page.

- [ ] **R12.13 · Parc en liste, durée écoulée et temps restant**
  - Action : ouvrir **Machines**, choisir **Liste** puis **Cartes**, recharger la page. Pendant une impression lancée après la mise à jour, relever la durée écoulée sur la carte, dans la liste et sur la fiche, puis la comparer à l’écran de la machine. Mettre en pause et observer.
  - Attendu : le choix d’affichage est gardé ; la durée écoulée suit l’horloge (à la minute près) ; en pause, les durées ne bougent plus. Klipper, OctoPrint et PrusaLink : durée écoulée identique à l’écran de la machine (ou à Mainsail, Fluidd, OctoPrint) à la minute près, même pour une impression déjà en cours au démarrage de FabCore. OctoPrint, PrusaLink et P2S : restant **sans** « ≈ », égal à celui de la machine à la minute près (infobulle « Durée restante donnée par la machine »). Klipper et autres machines : restant « ≈ » après 5 % ; une impression déjà en cours au démarrage de FabCore affiche « au moins » sans estimation (sauf Klipper, OctoPrint et PrusaLink).

- [ ] **R12.14 · Caméras : mur, plein écran, reconnexion et permissions**
  - Action : ouvrir **Caméras** (menu latéral, ou **Machines → Caméras** sur mobile). Lancer **Tout éclairer**, puis **Tout en direct**, puis **Plein écran** sur une caméra et quitter avec Échap. Pendant un direct, débrancher le câble réseau de la machine (ou la redémarrer) 30 s, puis la rebrancher. Machines conseillées : la P2S et la CC2 Canvas, dont la caméra est réparée. Dans **Comptes et accès**, cocher **Limiter les caméras de ce compte** pour l’observateur et ne garder qu’une caméra, pendant que ce compte regarde une autre caméra en direct. Sur un iPhone, ouvrir une fiche machine.
  - Attendu : seules les caméras permises apparaissent ; l’aperçu se rafraîchit toutes les 30 s hors direct ; le plein écran occupe tout l’écran et Échap le quitte ; pendant la coupure, « Flux interrompu : reconnexion automatique » puis « Machine déconnectée : le direct reprendra seul » ; le direct revient sans clic au retour de la machine ; le flux de l’observateur se coupe dès l’enregistrement, sa fiche affiche « Caméra non permise pour votre compte » et la caméra disparaît de son mur ; sur iPhone, **Pleine page** remplace **Plein écran**. Aucune commande n’est envoyée à la machine.

- [ ] **R12.15 · Console G-code de la Longer Ray5**
  - Action : Ray5 ajoutée en TCP direct, au repos, laser éloigné de toute matière. Ouvrir la fiche, onglet **Console**. Cliquer **$I**, **$G**, **$#**, **$$**. Envoyer `G0 X10 Y10` puis `G0 X0 Y0`. Envoyer `G5` (commande inconnue). Envoyer `M3 S100`, `$30=500` et `!`. Lancer une gravure courte à faible puissance depuis l’écran de la machine et envoyer `$G` pendant la gravure. Avec un compte observateur, ouvrir la fiche.
  - Attendu : réponses de la Ray5 affichées en entier (version, état G-code, décalages, réglages) avec « exécutée par la machine » ; la tête se déplace puis revient ; `G5` affiche « refusée » avec `error:20` (ou le code de la machine) ; `M3 S100`, `$30=500` et `!` sont refusés avec leur explication et **le laser ne s’allume pas** ; pendant la gravure, « Machine occupée » sans effet sur la gravure ; une Ray5 en ESP3D n’a pas d’onglet Console ; l’observateur n’a pas de console.
  - Si échec : arrêter la machine par son bouton, noter la commande et le message affiché, sans relancer la commande.

- [ ] **R12.16 · Inventaire des fichiers de chaque machine**
  - Action : avant l’essai, copier sur la machine un fichier **sans FabCore** (clé USB, carte SD, logiciel du fabricant ou interface Mainsail/Fluidd). Ouvrir l’onglet **Fichiers** de la CC2, de la P2S, de la Ray5 (au repos) et d’une machine Klipper. Lire l’encadré d’inventaire, la colonne **Support**, puis utiliser le filtre **Support** sur la P2S. Ouvrir ensuite une machine Creality, Flashforge ou xTool si elle existe, et la CC1 si elle existe. Cliquer sur **Bibliothèque** dans l’encadré.
  - Attendu : le fichier copié sans FabCore apparaît avec son support (CC2 « Mémoire interne », P2S « Stockage de la machine » ou « Cache de la machine », Ray5 « Carte SD », Klipper « Mémoire interne ») ; l’encadré indique les supports non lus (CC2 « Clé USB », Ray5 « Mémoire interne ») ; le filtre n’affiche que le support choisi ; Creality, Flashforge et xTool affichent « Inventaire des fichiers indisponible » sans liste ; la CC1 indique « Inventaire natif indisponible » et ses fichiers sont des « Copie FabCore » ; le lien ouvre la Bibliothèque. Aucune commande n’est envoyée à la machine. Noter si la clé USB de la CC2 contient des fichiers que FabCore ne montre pas.

- [ ] **R12.17 · Slicer local réel (MVP-13b)** *(facultatif si le module n’est pas installé)*
  - Action : sur la copie, `sudo fabcore slicer install`, puis `fabcore doctor`. Dans **Bibliothèque**, déposer un petit STL, **Préparer pour une machine** pour la P2S, placer la pièce sur le plateau, trancher, puis **Envoyer vers une machine** sans lancer. Refaire avec une matière distincte pour les supports sur l’AMS de la P2S, puis sur le Canvas de la CC2, et lancer une seule fois sous surveillance.
  - Attendu : le G-code tranché apparaît dans la bibliothèque avec durée et matière estimées ; l’envoi ne lance rien ; au lancement, la machine utilise les emplacements choisis pour la pièce et pour les supports.
  - Si échec : noter l’imprimante, le réglage, la matière et le message affiché. Arrêter la machine depuis son écran en cas de doute.

## R13 · Exploitation

- [ ] **R13.1 · Journaux bornés et secrets**
  - Action : consulter le journal d’une machine, puis le télécharger. Chercher un code d’accès, un mot de passe ou un jeton connu dans le fichier.
  - Attendu : aucun secret en clair. La taille reste bornée (2 × 1 Mio par machine).
  - Si échec : bloquant. Ne pas joindre le fichier à une issue, noter seulement le nom du champ en cause.

- [X] **R13.2 · Sessions**
  - Action : redémarrer le service, puis recharger l’interface.
  - Attendu : la session est fermée et la connexion est redemandée (sessions en mémoire, 8 heures maximum).
  - Si échec : noter le comportement.

- [ ] **R13.4 · Limite de connexion par compte (MVP-12.1)**
  - Action : sur l’installation derrière le proxy inverse, depuis un téléphone, saisir dix fois un mauvais mot de passe pour un identifiant fictif. Dans la minute, se connecter avec le compte administrateur depuis un ordinateur.
  - Attendu : après huit essais, le téléphone affiche un refus temporaire ; l’administrateur se connecte normalement. Le journal d’audit liste les essais refusés, sans mot de passe.
  - Si échec : noter le message affiché et l’heure, sans joindre d’identifiant réel.

- [X] **R13.3 · Parc simulé**
  - Action : avec toutes les machines déclarées, compter les connexions ouvertes par FabCore (`ss -tnp | grep -c node`) et reporter les délais de retour observés en R4.5 et R11.1.
  - Attendu : une connexion au plus par machine à session persistante (P2S, CC2, xTool M2, Ray5) et des délais relevés dans le relevé final.
  - Si échec : noter « non mesuré ».

## R14 · Retour arrière sur la copie

La preuve est le redémarrage de la version précédente avec les données restaurées.

- [X] **R14.1 · Revenir à la version et aux données de départ**
  - Action : dans la copie, `systemctl stop fabcore`. Si R3 a été fait, retirer `/etc/systemd/system/fabcore.service.d/database.conf` puis `systemctl daemon-reload`. Revenir au commit de départ : `git switch --detach <commit R0.1>` puis `npm ci --include=dev --no-audit --no-fund`. Restaurer l’archive `avant-mise-a-jour` : `fabcore restore <archive> --yes`. Démarrer `systemctl start fabcore`.
  - Attendu : `fabcore status` affiche le commit de départ et le stockage d’origine. Mêmes comptes, machines, observateurs et accès qu’en R3.1. Connexion administrateur et observateur possibles.
  - Si échec : noter la commande et son message. La production n’est pas concernée. Un JSON restauré alors que PostgreSQL est encore configuré est refusé : vérifier que le complément `database.conf` est retiré.
  - Sans R3 (stockage inchangé depuis la mise à jour), `fabcore rollback` fait ces étapes en une commande : à essayer une fois sur la copie, puis comparer comme ci-dessus.

- [ ] **R14.2 · Arrêter la copie**
  - Action : arrêter le LXC de copie dans Proxmox. Le garder jusqu’à la fin de R15.
  - Attendu : plus aucune connexion de la copie vers les machines.
  - Si échec : arrêter le service FabCore de la copie à la main.

## R15 · Bascule officielle

À faire seulement si toutes les étapes bloquantes sont réussies. Choisir un moment sans impression en cours.

- [ ] **R15.1 · Sauvegarder la production**
  - Action : dans la production, `fabcore backup`, `fabcore restore <archive> --check`, copie hors du LXC.
  - Attendu : archive valide, conservée hors du serveur.
  - Si échec : ne pas basculer.

- [ ] **R15.2 · Mettre à jour la production**
  - Action : `fabcore update`, puis `fabcore database setup` si PostgreSQL est retenu. Démarrer le service.
  - Attendu : même résultat qu’en R2 et R3.
  - Si échec : revenir en arrière comme en R14.1, sur la production, avec l’archive de R15.1.

- [ ] **R15.3 · Contrôle court**
  - Action : contrôles de R2.2, connexion administrateur et observateur, état en direct de chaque machine, un test ntfy.
  - Attendu : identique à la copie.
  - Si échec : retour arrière R14.1 avec l’archive de R15.1.

- [ ] **R15.4 · Conserver le filet de sécurité**
  - Action : garder la copie arrêtée et l’archive de R15.1 pendant au moins une semaine d’usage normal, puis supprimer le clone.
  - Attendu : aucune régression signalée pendant cette période.
  - Si échec : consigner l’anomalie et décider entre correctif et retour arrière.

## R16 · Consigner le résultat

- [ ] **R16.1 · Relevé final**
  - Action : compléter le tableau ci-dessous et le joindre à la PR qui passe MIG-08 à « Déployé/Testé » dans [MIGRATION-MVP.md](MIGRATION-MVP.md).
  - Attendu : chaque section a un résultat, et chaque écart a un `requestId` ou une référence de journal, sans secret.
  - Si échec : les écarts non résolus deviennent des réserves de la candidate.

| Section | Résultat (réussi, échoué, à faire, non applicable) | Écart et référence |
| --- | --- | --- |
| R1 Sauvegarde et copie | | |
| R2 Mise à jour et santé | | |
| R3 PostgreSQL | | |
| R4 Interface | | |
| R5 Assistant sur dossier neuf | | |
| R6 Assistant et ajout de machine | | |
| R7 2FA | | |
| R8 Pocket ID et hybride | | |
| R9 Notifications | | |
| R10 Découverte | | |
| R11 État en direct | | |
| R12 Commandes supervisées | | |
| R13 Exploitation | | |
| R14 Retour arrière | | |
| R15 Bascule | | |

La validation matérielle est consignée séparément par modèle, firmware et mode. Les parcours testés uniquement en simulation restent marqués comme tels.
