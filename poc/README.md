# POC-01 · Activation locale et supervision Klipper

## Installer sur un serveur ou un LXC Proxmox

Dans le terminal du serveur ou du LXC Debian ou Ubuntu, suivre les [quatre commandes d’installation](../README.md#installation). Garder le terminal ouvert pour récupérer le jeton du premier démarrage. Pour démarrer FabCore sous un compte dédié, lancer le script depuis ce compte. L’installation des paquets système utilise root ou sudo.

### 4. Ouvrir l’interface

FabCore écoute par défaut uniquement dans le serveur, sur `127.0.0.1:3000`. Depuis un autre poste, ouvrir un tunnel SSH dans un second terminal en remplaçant l’utilisateur et l’adresse par ceux du LXC ou du serveur. La connexion SSH doit déjà fonctionner pour ce compte.

```bash
ssh -N -L 3000:127.0.0.1:3000 utilisateur@IP_DU_LXC
```

Pour un accès durable par un nom de domaine en HTTPS, suivre plutôt le [guide reverse proxy](../docs/REVERSE-PROXY.md). Ouvrir [127.0.0.1:3000](http://127.0.0.1:3000) dans le navigateur et saisir le jeton du premier démarrage. Si le port 3000 est déjà occupé sur le poste, conserver le numéro de port côté FabCore et ouvrir le tunnel avec `ssh -N -L 3001:127.0.0.1:3000 utilisateur@IP_DU_LXC`. Dans ce cas, redémarrer FabCore avec `FABCORE_ORIGIN=http://127.0.0.1:3001 bash scripts/install.sh`, puis ouvrir [127.0.0.1:3001](http://127.0.0.1:3001).

Le LXC doit pouvoir joindre Moonraker sur le réseau local. Pour vérifier l’accès, remplacer l’adresse par celle de l’imprimante et exécuter la commande depuis le LXC. Une réponse HTTP 401 ou 403 confirme que le service répond et que l’accès à ce point d’entrée est refusé.

```bash
curl -i --max-time 5 http://192.168.1.50:7125/server/info
```

## Essai sur l’Ender 3

1. Copier le jeton affiché au démarrage dans le terminal FabCore. Il est utilisable une fois pendant 15 minutes. Tant que le premier compte n’existe pas, un redémarrage permet de générer un nouveau jeton.
2. Créer l’administrateur local avec un mot de passe de 12 caractères au minimum.
3. Dans **Vue d’ensemble → Ajouter une machine**, saisir le nom et l’origine Moonraker sur une IPv4 privée, par exemple `http://192.168.1.50:7125`. Renseigner la clé API Moonraker si l’accès la requiert. La clé n’apparaît pas dans les réponses de FabCore. Un champ vide conserve la clé uniquement à origine identique. Après un changement de protocole, d’adresse ou de port, saisir la clé de la nouvelle instance si elle en exige une. Utiliser un certificat approuvé par Node pour un Moonraker en HTTPS.
4. Attendre quelques secondes, puis comparer l’état, la température de buse, la température du plateau et la progression à Mainsail ou Fluidd. La progression provient de `virtual_sdcard`. Un capteur absent est affiché par un tiret.
5. Hors fabrication, rendre temporairement Moonraker inaccessible depuis FabCore, puis rétablir la liaison. Vérifier le passage **Hors ligne**, le retour de la télémétrie et la conservation de l’identifiant.
6. Se déconnecter, se reconnecter, puis redémarrer FabCore. Vérifier que l’activation n’est plus proposée et que le parc a été conservé.

Les tests reproduisent la suite activation → connexion → ajout → impression → hors ligne → reconnexion. Ils utilisent un simulateur au niveau du transport HTTP Moonraker. Les mesures sur l’Ender 3 sont à confirmer sur le matériel.

## POC-02 · Essai sur une Bambu Lab P2S

Dans **Ajouter une machine**, choisir **Bambu Lab · P2S**, saisir son IPv4 locale, son numéro de série et son code d’accès LAN. Saisir le code dans FabCore uniquement. Essayer avec les réglages actuels avant de modifier la configuration de l’imprimante. Le bouton **Tester la connexion** attend un premier rapport MQTT sans enregistrer la machine. Dans la fiche machine, **Modifier la machine** permet de corriger l’adresse ou le code LAN. Laisser le code vide conserve le code déjà enregistré.

Le LXC doit pouvoir joindre le port TCP 8883 de la P2S. FabCore ouvre une connexion MQTT chiffrée en TLS 1.2 et vérifie la chaîne Bambu ainsi que l’identité de l’imprimante à partir du numéro de série. Les certificats publics proviennent de [ha-bambulab](https://github.com/greghesp/ha-bambulab/tree/a939068e7cb32cfa555a8304ac52f968cccc95f7/custom_components/bambu_lab/pybambu/certs). Le seul message émis vers la P2S demande un rapport d’état.

Comparer l’état et les températures avec Bambu Studio. Pendant une impression, comparer la progression. Hors impression, éteindre puis rallumer la P2S, puis observer le retour de la télémétrie sur la même fiche.

Si MQTT ne répond pas ou ne renvoie aucun rapport, vérifier la version du micrologiciel et les paramètres LAN de la P2S. Le [manuel P2S](https://csm.bblcdn.cn/hub/79f028a6cf6f429b9f09ef91f41a85c3.pdf) décrit le mode LAN uniquement, qui coupe l’accès via Bambu Handy, et le réglage du mode développeur.

## POC-03 · Essai sur les Elegoo Centauri Carbon

- **Centauri Carbon (CC1).** Choisir le modèle et saisir son IPv4. FabCore recherche le MainboardID sur le réseau local en UDP 3000 et lit l’état via SDCP sur le port 3030. Si la découverte ne traverse pas le réseau, saisir le MainboardID manuellement.
- **Centauri Carbon 2 (CC2).** Choisir le modèle, saisir son IPv4 et le code LAN de l’imprimante. FabCore récupère son numéro de série sur le port 80, puis vérifie l’état via MQTT sur le port 1883. Selon le firmware, activer **LAN uniquement** pour accéder à ces interfaces. Sous OpenCentauri, sélectionner Klipper/Moonraker. Sur le firmware officiel, [le choix manuel CANVAS](../docs/protocols/ELEGOO-LAN.md#association-canvas-expérimentale) est expérimental et limité au lancement individuel. Sans association, vérifier la source choisie par la machine. Le transport local CC2 est en clair, code LAN compris. Utiliser un réseau local de confiance.
- Cliquer sur **Tester la connexion**, puis ajouter les machines avec des noms distincts. Comparer état, températures et progression avec l’interface de l’imprimante. Hors impression, éteindre puis rallumer une seule CC2 et vérifier que l’autre fiche conserve sa télémétrie.
- Le POC interroge uniquement l’état. Références de protocole [elegoo-link](https://github.com/ELEGOO-3D/elegoo-link) et [pycentauri](https://github.com/bjan/pycentauri/blob/main/docs/PROTOCOL.md).

## Creality OS en réseau local

Dans **Ajouter une machine**, sélectionner **Creality OS · LAN** et renseigner le nom et l’IPv4 privée. Cliquer sur **Tester la connexion**. Le service local du firmware doit exposer le port WebSocket 9999 sur un réseau de confiance, sans clé ni chiffrement. L’ajout vérifie la présence d’un état et d’une température. Il n’envoie aucune commande de fabrication.

Pour les machines déjà accessibles par Moonraker ou OctoPrint, utiliser le connecteur correspondant. Voir [choix par firmware et limites](../docs/protocols/CREALITY-LAN.md).

## POC-04 · Découverte réseau

Dans **Ajouter une machine → Détecter sur le réseau**, sélectionner un sous-réseau directement raccordé au serveur FabCore et lancer le scan. Choisir un résultat pour préremplir le protocole et l’adresse, puis saisir le code d’accès si nécessaire et tester la connexion. Les machines déjà enregistrées sont signalées.

Le scan est réservé à l’administrateur connecté et limité à une tranche IPv4 privée de 254 hôtes maximum. Il cherche d’abord Moonraker sur le port 7125 (et sur les origines Moonraker déjà enregistrées). Seulement si cet hôte est reconnu, il vérifie les ports 7125 à 7134 sur cette même IP, avec une ligne distincte par origine IP/port. Un port ouvert seul ne suffit pas : la réponse doit identifier Moonraker. L’adresse affichée et préremplie conserve le port ; une instance ajoutée ne marque pas ses voisines comme déjà ajoutées. Le nom enregistré dans FabCore est prioritaire, sinon la métadonnée Moonraker `fabcore/display_name` est utilisée si elle existe ; sinon le libellé reste « Klipper · Moonraker ». Les ports personnalisés hors de cette plage restent disponibles en ajout manuel. Pour les autres familles, il utilise la découverte SDCP en UDP, le certificat MQTT Bambu et les métadonnées publiques du point d’entrée CC2. La détection CC2 dépend du firmware et peut être absente lorsque les informations exigent le code LAN. L’ajout manuel couvre aussi les machines hors du sous-réseau scanné et les instances Moonraker configurées sur un port non standard.

## POC-05 · Caméras Elegoo

Sur la fiche d’une **Centauri Carbon** ou d’une **Centauri Carbon 2**, cliquer sur **Ouvrir le flux**. Le serveur vérifie l’identité de l’imprimante et relaie son flux MJPEG via la session FabCore. Le LXC doit atteindre le port caméra de chaque imprimante, 3031 pour la CC1 et 8080 pour la CC2. Référence de protocole [pycentauri](https://github.com/bjan/pycentauri/blob/main/docs/PROTOCOL.md).

Ouvrir une CC2 différente dans chacun de deux onglets, vérifier les images, puis fermer le premier flux et constater que le second continue. Refaire l’essai en éteignant la première machine hors impression. Le flux est ouvert à la demande et reste réservé à la session authentifiée. Ce jalon couvre la visualisation en direct sur les deux modèles Elegoo.

## POC-06 · Pause, reprise et Observateur

Sur une imprimante Klipper enregistrée, ouvrir la fiche en administrateur pendant une impression de test et choisir **Mettre en pause**, puis **Reprendre**. La commande vise l’adresse Moonraker enregistrée. Confirmer le changement dans FabCore et dans Mainsail ou Fluidd. En cas de réponse non confirmée, vérifier l’état réel avant de réessayer.

En administrateur, créer un compte dans **Comptes et accès**, puis se connecter dans une fenêtre privée. Depuis MVP-04.4, on peut aussi **Inviter un utilisateur** : l’invité choisit son mot de passe avec un lien à usage unique de 72 h, envoyé par e-mail si SMTP est configuré dans Notifications, sinon affiché une seule fois à l’administrateur. Chaque compte peut être désactivé (connexion refusée, sessions coupées), recevoir un lien de nouveau mot de passe (24 h) ou perdre son 2FA ; l’administrateur lui-même se récupère par `fabcore account`. Un observateur peut suivre les impressions et ouvrir les caméras autorisées. Un opérateur (MVP-04.1) ne voit que les machines cochées pour son compte et peut y mettre en pause, reprendre, arrêter, déclencher l’arrêt d’urgence, chauffer, déplacer, envoyer, transférer et lancer des fichiers. La modification du parc, la console G-code, la configuration Klipper, le nivellement, les journaux machine et l’administration sont réservés à l’administrateur. Depuis MVP-04.2, les machines s’attribuent aussi par groupe (créé sur le même écran) et l’administrateur coche les types de commande permis à chaque opérateur : tâche en cours, lancement, réglages, fichiers ; l’arrêt d’urgence reste toujours permis sur ses machines. Un changement de rôle, de groupe, de machines ou de types de commande s’applique aussitôt aux sessions ouvertes. Depuis MVP-04.6, un flux caméra déjà ouvert est coupé dès que la machine n’est plus permise (ou que le compte est désactivé), et l’opérateur ne voit dans Projets et Production que les travaux de ses machines et ceux sans machine.

## Première installation et connexion par compte

1. Si vous utilisez Pocket ID, préparez [le fournisseur OIDC](#connexion-oidc-avec-pocket-id) et HTTPS avant de démarrer. Les secrets restent sur le serveur.
2. Ouvrez `/app`. L’assistant compte huit étapes : Activation, Administrateur, Connexion, Notifications, SMTP, Découverte, Machines et Vérification.
3. **Activation** : saisissez le jeton du terminal (15 minutes). Jeton expiré ou perdu : sur le serveur, `fabcore setup-token rotate` en affiche un nouveau, sans redémarrer FabCore. Seul le dernier jeton émis est accepté ; un redémarrage en émet un autre. Le contrôle ne crée aucun compte. Il vérifie la découverte OIDC et la présence des URL HTTPS nécessaires. Il ne valide ni le secret client ni l’appartenance effective de votre utilisateur au groupe administrateur.
4. **Administrateur** puis **Connexion** : créez le compte administrateur local de secours, puis choisissez le mode de l’installation. Conservez ses identifiants en lieu sûr. Dans le même onglet, un rechargement conserve l’identifiant et le choix de mode si le stockage de session est disponible. Saisissez de nouveau le jeton et les mots de passe. Après redémarrage du serveur, utilisez le nouveau jeton. Un jeton expiré ou refusé ramène à l’étape Activation.
5. **Activer FabCore** enregistre l’administrateur. Après enregistrement durable, les deux routes d’activation refusent une nouvelle installation avec `409 installed`. En cas de perte de réponse, rechargez la page pour retrouver la session ou la connexion.
6. Les étapes 4 à 8 s’ouvrent une fois l’administrateur connecté, y compris après une connexion OIDC. Elles sont facultatives. **Notifications** et **SMTP** enregistrent et testent chaque canal, et chaque test envoie un vrai message. **Découverte** scanne un réseau local. **Machines** nomme et teste chaque machine détectée, ou en ajoute une à la main. **Vérification** relit sur le serveur le verrouillage, le mode, les canaux et le nombre de machines. **Terminer plus tard** garde l’étape en cours dans ce navigateur. L’assistant reste accessible dans **Compte et paramètres → Assistant d’installation**. Pour PostgreSQL, utilisez `fabcore database check` sur le serveur.

| Mode | Connexions autorisées |
| --- | --- |
| Local | Comptes locaux, avec code obligatoire pour les comptes TOTP. |
| Hybride | OIDC en premier, puis 2FA si configuré. « Autres moyens de connexion » donne accès au formulaire des comptes locaux sans second facteur. |
| OIDC uniquement | Aucun mot de passe seul, même pour l’administrateur. La création du compte de secours ne délivre pas de session. Un groupe administrateur configuré est requis. |

Le choix est enregistré dans `authMode` (JSON ou PostgreSQL). Les installations antérieures sans ce champ conservent leur comportement automatique, hybride avec fournisseur HTTPS configuré, local sinon. Un mode local explicitement enregistré désactive OIDC.

### Activer le 2FA par QR code

Chaque administrateur ou observateur connecté avec son compte local peut activer le second facteur sans modifier de fichier serveur. Utilisez HTTPS ou le tunnel local décrit plus haut.

1. Ouvrez **Compte et paramètres → Sécurité · 2FA**.
2. Confirmez votre mot de passe puis choisissez **Afficher le QR code**.
3. Scannez le QR code dans une application TOTP. Ne le partagez pas. Le navigateur le génère localement, sans service tiers.
4. Saisissez les six chiffres et choisissez **Activer le 2FA**. La confirmation doit arriver depuis la même session sous cinq minutes. Après cinq erreurs, recommencez avec un nouveau QR code.
5. FabCore affiche une seule fois dix [codes de récupération](#codes-de-récupération-2fa). Copiez-les ou notez-les hors du téléphone, puis choisissez **J’ai noté mes codes**.
6. Les autres sessions du compte sont fermées. À la prochaine connexion, attendez un nouveau code de l’application. Le mot de passe seul est refusé, y compris via « Autres moyens de connexion ».

Avant confirmation, **Annuler** invalide le QR code. Une interruption ou un échec d’enregistrement laisse le compte inchangé. Les comptes fédérés et les facteurs imposés par une règle serveur restent gérés par leur fournisseur ou leur administrateur. En cas de perte du téléphone, utilisez un code de récupération. Sans code, contactez l’exploitant. Le [secours administrateur](#accès-de-secours) ne réinitialise pas le second facteur.

**Sauvegardes** — FabCore crée automatiquement `totp.key` en mode `0600` dans son répertoire de données. Le secret chiffré par AES-256-GCM est enregistré dans l’état JSON ou PostgreSQL. Conservez la clé avec les données lors des migrations et protégez les archives complètes, car elles contiennent les deux. Les codes de récupération n’y figurent que sous forme d’empreintes HMAC-SHA-256 calculées avec cette même clé. Une clé manquante ou illisible empêche la validation des codes, codes de récupération compris, sans autoriser la connexion par mot de passe seul.

### Codes de récupération 2FA

Ils remplacent le code à six chiffres quand le téléphone est perdu, en panne ou réinitialisé. Ils concernent uniquement le 2FA personnel activé par QR code. Les règles TOTP du fichier serveur et le code de [secours administrateur](#accès-de-secours) `FABCORE_RECOVERY_CODE` en restent distincts.

- **Émission** — Dix codes de douze caractères, au format `xxxx-xxxx-xxxx`, sont générés à l’activation, à chaque changement de téléphone et à la demande. Ils ne s’affichent qu’une fois. Le serveur ne garde que leurs empreintes.
- **Connexion** — Sur l’écran de connexion, choisissez **Utiliser un code de récupération** puis saisissez l’un des codes avec le mot de passe. Majuscules, espaces et tirets sont tolérés. Chaque code n’est accepté qu’une fois. Il est effacé durablement avant l’ouverture de la session. Si cet enregistrement échoue, la connexion est refusée et le code reste valable.
- **Après une perte** — Une fois connecté, ouvrez **Sécurité · 2FA** et choisissez **Changer de téléphone** avec un autre code de récupération. La confirmation du nouveau téléphone émet dix nouveaux codes et invalide les anciens. Un code de récupération permet aussi de **Désactiver le 2FA**.
- **Suivi et régénération** — La page indique le nombre de codes restants et alerte à partir de deux. **Régénérer les codes de récupération** exige le mot de passe et un code du téléphone ou de récupération. Les anciens codes cessent aussitôt de fonctionner. Les sessions ouvertes sont conservées.
- Les 2FA personnels activés avant cette version n’ont aucun code et la page le signale. Régénérez-les une fois.

### Changer de téléphone ou désactiver le 2FA

Dans **Compte et paramètres → Sécurité · 2FA**, choisissez l’action souhaitée. Les deux opérations exigent le mot de passe et un code inédit du téléphone actuel, ou un code de récupération. Si vous venez de vous connecter avec le téléphone, attendez le prochain code.

- **Changer de téléphone** — Conservez l’ancienne entrée. Scannez le nouveau QR avec le nouveau téléphone, puis confirmez avec un code de ce dernier dans les cinq minutes. La confirmation remplace les codes de récupération par dix nouveaux codes, affichés une fois. L’ancienne clé reste active pendant la préparation. Annuler, laisser expirer le QR ou échouer à enregistrer le changement conserve cette clé. Supprimez l’ancienne entrée seulement après confirmation.
- **Désactiver le 2FA** — Vérifiez l’avertissement puis sélectionnez **Confirmer la désactivation**. Le compte local pourra ensuite se connecter avec son mot de passe seul. Si d’autres comptes utilisent le 2FA, sélectionnez **Autres moyens de connexion**.

Après succès, FabCore ferme les autres sessions du compte. Les codes du facteur retiré ne sont plus acceptés. Si le téléphone actuel est inaccessible, utilisez un code de récupération. Sans téléphone ni code, ces deux opérations restent bloquées. Le mot de passe seul ne permet pas de retirer la protection.

### Règles par identifiant

Pour imposer une méthode à certains comptes depuis le serveur, définissez `FABCORE_ACCOUNT_AUTH_FILE` avec le chemin absolu d’un fichier JSON privé, lisible par le service, mode `0600`. Exemple de structure avec une valeur fictive à remplacer avant démarrage.

```json
{
  "atelier": "oidc",
  "gestion": { "totp": "<secret Base32 de 32 caractères>" }
}
```

- Les clés correspondent exactement aux identifiants locaux, casse comprise. Déclarez explicitement chaque compte fédéré à protéger en mode hybride. Un nom affiché par Pocket ID ne crée pas de liaison automatique. L’autorisation et le rôle OIDC restent déterminés par les groupes du fournisseur.
- Pour `atelier`, le serveur refuse toute connexion locale ordinaire. Pour `gestion`, il exige le mot de passe et le code de l’application, y compris lors de la première connexion. Un retour OIDC sous ce même identifiant est refusé. Les autres comptes locaux suivent le mode de l’installation.
- Pour chaque compte TOTP, générez séparément 20 octets aléatoires (par exemple `openssl rand 20 | base32`) et saisissez la même clé dans l’application d’authentification par un canal privé. Utilisez SHA-1, six chiffres, 30 secondes. Synchronisez les horloges. Le serveur tolère un intervalle de décalage et bloque la réutilisation d’un code pendant le processus courant.
- Redémarrez après modification. Un chemin déclaré illisible, des permissions trop larges ou une règle invalide empêchent le démarrage. Conservez le fichier et la variable lors des mises à jour et restaurations. Sans variable, seules les règles de ce fichier sont absentes. Le 2FA activé dans l’interface reste obligatoire. Le fichier contient des secrets et doit être sauvegardé séparément, hors du dépôt.
- Évitez les doubles configurations. Une règle OIDC interdit la connexion locale et un 2FA personnel actif interdit la connexion fédérée sous le même identifiant.
- Une règle OIDC requiert le mode hybride ou OIDC. Une règle TOTP requiert le mode local ou hybride. Si les deux existent, choisissez hybride.

### Accès de secours

En cas de panne du fournisseur ou de perte du second facteur, l’exploitant disposant du serveur peut définir temporairement `FABCORE_RECOVERY_CODE` avec une valeur aléatoire neuve (par exemple `openssl rand -hex 32`) et redémarrer. Ce mode exige un administrateur déjà installé. Seuls son identifiant, son mot de passe **et** ce code supplémentaire permettent une connexion. OIDC et les connexions des observateurs sont alors indisponibles. Le code est consommé après succès en mémoire. Un redémarrage avec la même variable le réactiverait.

Retirez immédiatement la variable après intervention, rétablissez la configuration du fournisseur ou du second facteur, puis redémarrez et vérifiez le mode normal. Le secours ne réinitialise pas le mot de passe et ne rouvre jamais l’installation.

### Récupération locale avec la commande `fabcore`

Sur le serveur, avec les droits de l’exploitant :

- `fabcore account reset-password <identifiant>` remplace le mot de passe oublié d’un compte local (administrateur ou observateur). Le nouveau mot de passe est saisi deux fois sans écho, jamais passé en argument. Le 2FA et la liaison Pocket ID restent en place.
- `fabcore account reset-2fa <identifiant>` retire le 2FA personnel d’un compte dont le téléphone et les codes de récupération sont perdus. Un compte lié à Pocket ID se reconnecte alors par Pocket ID ; sinon le mot de passe seul suffit jusqu’à la réactivation du 2FA, à faire aussitôt. Une règle TOTP de `FABCORE_ACCOUNT_AUTH_FILE` se modifie dans ce fichier.

Chaque commande demande de retaper l’identifiant (`--yes` pour un script, le mot de passe étant alors lu sur l’entrée standard), fait une sauvegarde, arrête FabCore, écrit le changement puis le redémarre : toutes les sessions sont fermées. Elle ne crée aucun compte et ne rouvre jamais l’installation. Avec PostgreSQL, elle refuse si une autre instance tient la base.

`fabcore doctor` vérifie en lecture seule Node.js, le service, la réponse de `/api/session`, l’accès de secours resté actif, les droits du dossier de données et des clés, l’espace libre, le stockage et l’âge de la dernière sauvegarde. Il n’affiche aucun secret et sort en erreur si un contrôle échoue : joindre sa sortie à une demande d’aide.

## Connexion OIDC avec Pocket ID

Créer un client OIDC **confidentiel**, avec PKCE, dans Pocket ID. Enregistrer l’URL de retour exacte `https://fabcore.example.com/api/oidc/callback`, en remplaçant le domaine par celui de FabCore. Le serveur FabCore doit pouvoir joindre l’URL HTTPS du fournisseur.

| Variable | Valeur |
| --- | --- |
| `FABCORE_OIDC_ISSUER` | URL publique HTTPS de Pocket ID, par exemple `https://id.example.com` |
| `FABCORE_OIDC_CLIENT_ID` | Identifiant du client |
| `FABCORE_OIDC_CLIENT_SECRET` | Secret du client, conservé côté serveur |
| `FABCORE_OIDC_ADMIN_GROUP` | Nom exact du groupe autorisé à administrer FabCore, facultatif |
| `FABCORE_OIDC_OBSERVER_GROUP` | Nom exact du groupe autorisé à consulter FabCore, facultatif |
| `FABCORE_OIDC_OPERATOR_GROUP` | Nom exact du groupe opérateur (MVP-04.1), facultatif ; ses machines se cochent dans **Comptes et accès** |

Configurer au moins un groupe et des noms distincts si les deux rôles sont utilisés. Lorsqu’un utilisateur appartient aux deux groupes, le rôle Administrateur s’applique. FabCore demande la portée `groups` et lit les groupes dans la réponse UserInfo. Un membre sans groupe FabCore autorisé voit la page de connexion. Limiter également l’accès au client aux groupes concernés dans Pocket ID.

Depuis MVP-04.3, le plus simple est l’assistant **Comptes et accès → Connexion Pocket ID** : saisir l’URL, le client, le secret et les groupes, **Vérifier**, **Enregistrer** (secret chiffré par `oidc.key` dans le dossier de données, sans redémarrage), **Tester avec Pocket ID** (aucune session ouverte : FabCore affiche le compte, les groupes reçus et le rôle obtenu), associer ce compte à l’administrateur si besoin, puis choisir le mode de connexion. « Pocket ID seulement » exige un essai récent donnant accès administrateur. Sauvegarder `oidc.key` avec les données : sans elle, les réglages enregistrés sont ignorés. Les variables ci-dessus restent possibles et prioritaires (assistant en lecture seule) : définir ces variables dans l’environnement de FabCore, puis redémarrer le service. Le bouton **Se connecter avec Pocket ID** apparaît une fois le compte administrateur local créé et FabCore accessible en HTTPS. La connexion locale dépend du mode choisi et des règles du compte. La déconnexion ferme la session FabCore. Les groupes sont réévalués à chaque connexion OIDC.

[Documentation des clients Pocket ID](https://pocket-id.org/docs/setup/connect-an-app)

## Notifications ntfy et SMTP

La page **Notifications** s’ouvre après la création du premier administrateur et reste accessible depuis la barre supérieure. Choisir **Serveur interne**, **Serveur existant** ou **Configurer plus tard**. SMTP peut être activé indépendamment.

Pour un **serveur interne**, lancer l’installateur sur le même serveur Debian ou Ubuntu que FabCore. Il installe le binaire depuis le dépôt APT signé de ntfy et démarre un service systemd dédié sur `127.0.0.1:8086`.

```bash
sudo bash scripts/install-ntfy.sh
```

Si FabCore s’exécute avec un autre compte ou un autre répertoire de données, préciser les deux valeurs. Exemple pour un LXC avec le service FabCore.

```bash
sudo bash scripts/install-ntfy.sh fabcore /var/lib/fabcore
```

Revenir dans **Notifications**, choisir **Serveur interne** puis enregistrer et envoyer un test. Le sujet est `fabcore`. Le compte de lecture et son mot de passe se trouvent dans `/etc/fabcore-ntfy/subscriber.txt` sur le serveur, accessible à root. Pour recevoir la notification sur un autre appareil, utiliser un tunnel vers le port 8086 ou configurer un reverse proxy HTTPS vers le service local. La publication est réservée au compte FabCore et la lecture au compte abonné.

Pour un **serveur existant**, indiquer l’URL HTTPS, le sujet et le mode d’authentification. En mode SMTP, indiquer l’hôte, le port, STARTTLS ou TLS, l’expéditeur, le destinataire et les identifiants si le relais les exige. Enregistrer puis cliquer sur **Envoyer un test**. L’interface confirme l’acceptation par le serveur. Vérifier la réception sur l’appareil ou dans la boîte mail.

### Alertes automatiques

Dès qu’un canal ntfy ou SMTP est configuré, FabCore envoie aussi des **alertes automatiques**, même navigateur fermé : fabrication terminée (la machine annonce une fin, pas un simple retour à disponible), erreur, machine hors ligne depuis environ 45 secondes, puis de nouveau en ligne, **température anormale** (une chauffe qui avait atteint sa consigne s’en écarte de plus de 15 °C, 10 °C pour le plateau, pendant environ trois minutes d’impression ; lue une fois par minute) et **intervention requise** (pause que FabCore n’a pas demandée : fin de filament, porte, pause à l’écran). Le serveur relit le parc toutes les 15 secondes ; le premier relevé après un démarrage sert de référence et n’alerte pas. Une alerte refusée par le fournisseur n’est pas renvoyée. Chaque alerte laisse une trace dans **Diagnostics** (envoyée, refusée, aucun canal configuré), sans destinataire ni secret. Pour ne plus recevoir d’alertes, désactiver le canal dans **Notifications**, ou choisir dans **Notifications → Envoi des alertes** les types (fin, erreur, hors ligne, retour) et les machines envoyés par ntfy et par e-mail. Une alerte écartée ainsi reste visible dans **Alertes** avec l’issue « non envoyée : exclue des réglages d’envoi » et la trace `alert-muted` dans **Diagnostics**. Chaque compte choisit aussi, dans **Alertes → Choisir mes alertes**, les types et les machines qu’il voit dans son centre et reçoit en notification push ; ce choix ne change pas les envois ntfy et e-mail. Les réglages sont dans `alerts/preferences.json` et `alerts/routing.json` du dossier de données, inclus dans la sauvegarde.

L’écran **Alertes** (menu latéral et barre mobile) rassemble ces alertes pour chaque compte, avec un badge des non lues : seulement les machines que le compte voit, l’issue réelle de l’envoi (ntfy, e-mail, refusé, aucun canal) et un lien vers la machine. Les alertes sont enregistrées même sans canal configuré. **Tout marquer comme lu** ne concerne que son propre compte. L’historique est conservé dans `alerts/` du dossier de données (inclus dans les sauvegardes, environ 1 Mio par fichier, deux fichiers).

**Notifications push (PWA).** Dans **Alertes → Notifications sur cet appareil**, chaque compte active les notifications sur son téléphone ou son ordinateur, envoie un essai et retire ses anciens appareils. Une alerte arrive alors même FabCore fermé, pour les machines que le compte voit et selon ses choix de **Choisir mes alertes** ; un clic ouvre la fiche de la machine. Conditions : FabCore ouvert en HTTPS (voir [reverse proxy](../docs/REVERSE-PROXY.md)) et, sur iPhone ou iPad (iOS 16.4 ou plus), FabCore ajouté à l’écran d’accueil (**Partager → Sur l’écran d’accueil**) puis ouvert depuis l’icône. Le serveur FabCore doit pouvoir joindre en HTTPS le service de notification du navigateur (Google, Apple, Mozilla ou Microsoft) ; le contenu est chiffré pour l’appareil. Les clés VAPID et les abonnements sont dans `push/` du dossier de données, inclus dans les sauvegardes : les supprimer oblige chaque appareil à se réabonner. Un appareil refusé par son service (abonnement expiré) est retiré automatiquement.

**Langue des messages.** Dans **Notifications → Langue des messages envoyés**, choisir français (par défaut) ou anglais pour tout ce que le serveur envoie : invitations, liens de mot de passe, alertes, avis de sécurité, panne de ntfy et essais, par e-mail, ntfy et notification push. Les e-mails ajoutent le lien vers la machine ou l’écran concerné. Un compte dont l’adresse est connue (invitation) reçoit un **avis de sécurité** quand son mot de passe est changé par lien, quand il est désactivé ou réactivé, et quand sa double authentification est retirée ou désactivée ; ces envois sont tracés dans **Diagnostics** sans adresse.

**Surveillance de ntfy.** FabCore vérifie le serveur ntfy configuré toutes les 5 minutes (`/v1/health`, sans rien publier) et tient compte de chaque envoi réel. Après deux échecs de suite, **Notifications → ntfy** affiche « En panne » avec la cause (serveur injoignable, réponse anormale, envoi refusé), et les administrateurs sont prévenus une fois par e-mail (si SMTP est actif) et sur leurs appareils push. Depuis ce bloc : **Vérifier maintenant**, **Désactiver ntfy**, ou corriger les réglages puis enregistrer. Les passages en panne et les retours sont tracés dans **Diagnostics** (`ntfy-failing`, `ntfy-recovered`).

### Historique des fabrications et événements

L’écran **Historique** (menu latéral et barre mobile) garde ce que la boucle serveur relève toutes les 15 secondes, même navigateur fermé. La vue **Fabrications** donne, pour chaque impression ou gravure observée, la machine, le fichier, le début, la fin, la durée (pauses comprises), la dernière progression et l’issue : terminée (fin annoncée par la machine), en erreur, arrêtée (retour à disponible sans fin annoncée), interrompue (retrouvée disponible après une coupure ou un redémarrage de FabCore, issue réelle inconnue). Une fabrication déjà en cours au démarrage de FabCore est marquée « déjà en cours » : son début est approximatif. La vue **Événements** liste les changements d’état, les alertes automatiques et les commandes envoyées depuis FabCore (pause, reprise, arrêt, lancement d’un fichier, arrêt d’urgence) avec le compte qui les a demandées. Filtres : machine, période, issue ou type, recherche dans le fichier, la machine ou le compte ; pages de 100 entrées. Chaque compte ne voit que les machines qu’il voit ailleurs ; une machine supprimée reste visible des administrateurs. Les données sont dans `history/` du dossier de données, incluses dans les sauvegardes : `history.log` (environ 4 Mio par fichier, cinq fichiers, les plus anciennes entrées sont retirées au-delà) et `running.json` (fabrications en cours, pour reprendre le suivi après un redémarrage). L’écran est en lecture seule.

### Parc : cartes ou liste, durée et temps restant

Les écrans **Vue d’ensemble** et **Machines** proposent **Cartes** (par défaut) ou **Liste** (une ligne par machine : état, fichier, progression, temps, températures) ; le choix est gardé par le navigateur. Pendant une fabrication, cartes, liste et fiche affichent la durée écoulée depuis le début observé par FabCore (« au moins » si elle tournait déjà à sa première lecture) et, à partir de 5 % de progression, un temps restant estimé « ≈ » calculé par FabCore, pas fourni par la machine. Aucune estimation en pause.

[Dépôt APT ntfy](https://docs.ntfy.sh/install/) · [Accès aux sujets ntfy](https://docs.ntfy.sh/config/#access-control)

## Caméra Bambu Lab P2S

FabCore relaie la vidéo RTSPS de la P2S au navigateur sous forme de MJPEG. Vérifier que le port local TCP 322 est joignable et que la caméra est annoncée dans les réglages de diffusion locale de la P2S. L’installateur FabCore installe FFmpeg depuis les dépôts du système. Sur une installation existante faite à la main, installer le paquet `ffmpeg`. Le flux s’ouvre sur la fiche de la P2S et utilise le code d’accès LAN déjà enregistré.

## Fichiers et visualiseur G-code en direct

Sur **PrusaLink**, ajouter manuellement l’adresse LAN et la clé API. Dans **Fichiers**, l’envoi et le lancement sont séparés. Les fichiers binaires BGCODE et BGC peuvent être téléchargés, envoyés et lancés sur un firmware compatible. Le visualiseur les décode dans le navigateur (Deflate, Heatshrink, MeatPack), sans suivi en direct. Voir les [limites et essais](../docs/protocols/HTTP-LAN.md#prusalink--essais-simulés-du-15-décembre-2026).

Sur la fiche d’une machine Klipper (Moonraker) ou OctoPrint, le panneau **Fichiers de la machine** liste les fichiers G-code présents sur la machine (dossier `gcodes` de Moonraker, stockage local d’OctoPrint).

- **Visualiser** ouvre le fichier dans le visualiseur par couches : sélection de couche, zoom à la molette ou aux boutons, déplacement par glisser. Le fichier est lu depuis la machine à travers FabCore.
- Pendant une impression, **Suivre en direct** ouvre le fichier en cours. Le visualiseur se place sur la couche en cours, colore la partie déjà imprimée et marque la position de la buse. Il s’appuie sur la position de lecture dans le fichier (`virtual_sdcard.file_position` pour Klipper, `progress.filepos` pour OctoPrint), actualisée avec la télémétrie. Choisir une autre couche suspend le suivi ; cocher **Suivre la couche en cours** le reprend.
- L’administrateur peut **envoyer un fichier** (`.gcode`, `.gco` ou `.g`, nom ASCII, 512 Mo au maximum) et **lancer l’impression** d’un fichier quand la machine est disponible ou a terminé. Le lancement demande une confirmation et n’est jamais renvoyé automatiquement si son résultat est incertain.
- L’observateur peut consulter la liste et le visualiseur, sans envoyer ni lancer.

Le visualiseur gère `G0`/`G1`, les arcs `G2`/`G3` donnés par `I`/`J`, `G90`/`G91`, `M82`/`M83`, `G92`, `G20`/`G21` et `G28`. Les autres trajectoires (`G5`, arcs `R`, plans `G18`/`G19`…) sont ignorées et listées avec leur première ligne. Les fichiers imprimés depuis la carte SD d’OctoPrint ne sont pas lisibles par FabCore.

## Terminal G-code

Sur la fiche d’une machine Klipper (Moonraker) ou OctoPrint, l’administrateur dispose d’un **Terminal G-code**. Saisir une commande sur une ligne (256 caractères ASCII au maximum), puis **Envoyer**.

- **Moonraker** : la commande est marquée **Exécutée** quand Klipper l’a traitée, avec les réponses de la machine. Une erreur Klipper apparaît comme **Refusée** avec son message.
- **OctoPrint** : l’API ne confirme que la mise en file. La commande est marquée **Acceptée** et la réponse de l’imprimante reste visible dans le terminal d’OctoPrint.
- Pendant une impression ou une pause, toute commande autre qu’une lecture d’état (`M105`, `M114`, `M115`, `M119`, `M27`, `M31`, `M503`, `STATUS`, `HELP`, `GET_POSITION`, `QUERY_ENDSTOPS`, `QUERY_PROBE`) demande une confirmation. Le serveur refuse l’envoi sans elle.
- Une machine hors ligne ne reçoit rien. Une commande à la fois par machine, deux par seconde et trente par minute au maximum.
- Si la réponse n’arrive pas, la commande est marquée **Résultat inconnu** et n’est jamais renvoyée automatiquement. Vérifier la machine avant de la renvoyer.
- Le journal garde les cinquante dernières commandes de la machine dans l’onglet du navigateur. Le journal de diagnostic note le résultat sans le texte de la commande.

## Fonctionnement et limites

- Pour la télémétrie, l’adaptateur interroge `GET /printer/objects/query`. Les requêtes ne suivent pas les redirections. Une indisponibilité de Klippy, un refus Moonraker et une perte de liaison sont distingués.
- Le navigateur actualise la télémétrie toutes les deux secondes pendant une session de supervision. Les requêtes concurrentes partagent un résultat par machine et les erreurs de transport sont visibles.
- Le POC prend en charge un administrateur local, jusqu’à seize observateurs et jusqu’à huit machines Klipper, Bambu P2S, Elegoo CC1/CC2 ou xTool M2. Les sessions et l’activité récente sont en mémoire. Le registre et le hachage de mot de passe sont persistés.
- Le fichier `.fabcore/state.json` est créé avec les droits `0600`. Il contient les clés API Moonraker et les codes d’accès LAN nécessaires à la reconnexion. Protéger le répertoire et ses sauvegardes comme des secrets. Exécuter une seule instance par répertoire de données.
- Le POC couvre l’ajout et la supervision Klipper, Bambu P2S et Elegoo CC1/CC2. Les commandes sur les autres modèles, les alertes automatiques et les autres constructeurs restent pour les jalons suivants.

## Ajouter une xTool M2

Relier la M2 au réseau local et relever son adresse IPv4 dans les paramètres Wi-Fi de xTool Studio. Dans FabCore, choisir **Ajouter une machine** → **xTool · M2**, saisir l’adresse, puis cliquer sur **Tester la connexion** et **Ajouter**. Le serveur FabCore doit pouvoir joindre le port TCP 28900 de la machine.

FabCore lit le numéro de série et l’état de la M2. À l’ajout, il mémorise l’empreinte du certificat présenté par la machine et la vérifie aux connexions suivantes. L’intégration couvre la supervision de l’état. Référence de protocole LAN : [ha-xtool](https://github.com/thecodingdad/ha-xtool).

## Paramètres d’exécution

| Variable | Valeur par défaut | Usage |
| --- | --- | --- |
| `FABCORE_HOST` | `127.0.0.1` | Adresse d’écoute |
| `FABCORE_PORT` | `3000` | Port HTTP |
| `FABCORE_LOG_LEVEL` | `debug` | Seuil des journaux machine : `debug` (échanges protocolaires), `info`, `warn` ou `error` |
| `FABCORE_ORIGIN` | `http://127.0.0.1:3000` si port par défaut | Origine exacte utilisée par le navigateur |
| `FABCORE_DATA` | `.fabcore` | Répertoire de stockage |
| `FABCORE_DATABASE_URL` | absent | PostgreSQL ≥ 16 (`postgres://…`) : remplace `state.json` ; schéma migré au démarrage. Fichiers et journaux restent dans `FABCORE_DATA` |
| `FABCORE_SLICER_COMMAND` | absent | Slicer local facultatif (MVP-13b) : chemin absolu de `AppRun` d’OrcaSlicer 2.5.4 extrait. Absent : tranchage non installé |
| `FABCORE_SLICER_PROFILES` | absent | Chemin absolu des profils système JSON de la même version (`resources/profiles` de l’étiquette `v2.5.4` du dépôt OrcaSlicer) ; obligatoire avec `FABCORE_SLICER_COMMAND` |
| `FABCORE_SLICER_MEMORY_MB` | `1024` | Mémoire maximale d’un tranchage (256 à 65 536 Mo) ; au-delà, le tranchage est arrêté (« mémoire insuffisante ») |
| `FABCORE_SLICER_TIMEOUT_S` | `600` | Durée maximale d’un tranchage (30 à 7 200 s) |

### Passer de state.json à PostgreSQL (MIG-04)

**Tout-en-un (LXC Debian/Ubuntu, root) :** `fabcore database setup`. La commande installe PostgreSQL ≥ 16 (dépôt officiel PGDG si la distribution fournit une version plus ancienne), crée le rôle et la base `fabcore` avec un mot de passe aléatoire, écrit `/etc/fabcore/database.env` (0600, root), vérifie la base, puis arrête le service, sauvegarde, importe `state.json` et ajoute au service `fabcore` le complément `database.conf` (`EnvironmentFile`). Si le service ne redémarre pas, le complément est retiré et FabCore repart sur `state.json`. Elle refuse si une base est déjà configurée ou si le fichier existe.

**Base externe :** définir les variables ci-dessous (environnement du service ou fichier `FABCORE_CONFIG`), contrôler avec `fabcore database check`, puis suivre les étapes manuelles.

| Variable | Défaut | Usage |
| --- | --- | --- |
| `FABCORE_DATABASE_URL` | absent | `postgresql://utilisateur:motdepasse@hôte:5432/base` ; `?options=-c%20search_path%3Dschema` pour un schéma dédié |
| `FABCORE_DATABASE_SSL` | selon l'URL | `disable`, `require` (chiffré sans vérification) ou `verify-full` (certificat et nom vérifiés, recommandé hors réseau local) ; pas à la fois ici et dans l'URL |
| `FABCORE_DATABASE_CA_FILE` | magasin système | Autorité de certification PEM, avec `verify-full` |
| `FABCORE_DATABASE_POOL_MAX` | `4` | Connexions simultanées (2 à 50) |
| `FABCORE_DATABASE_CONNECT_TIMEOUT_MS` | `10000` | Délai de connexion (1 000 à 60 000 ms) |
| `FABCORE_CONFIG` | absent | Fichier `NOM=valeur` (mode 0600 exigé) lu après l'environnement |

Configuration invalide : FabCore refuse de démarrer en nommant la variable, jamais sa valeur. `fabcore database check` contrôle connexion, TLS (refusé sur le réseau sans chiffrement), version ≥ 16, création de tables dans le schéma courant, et indique si la base contient déjà une installation.

**Étapes manuelles :**

1. Arrêter FabCore et sauvegarder tout `FABCORE_DATA` : `fabcore backup`.
2. Simulation (écrit, vérifie les contraintes, relit et compare, puis annule) : `fabcore import` (ou `FABCORE_DATABASE_URL=… node scripts/import-state.mjs --data <dossier>`). Le rapport JSON donne les comptes et les anomalies (codes et chemins, jamais de valeur). Code de sortie 2 si une anomalie bloque.
3. Import réel : `fabcore import --apply`. Relancer est sans effet (`already-imported`) ; une base contenant d’autres données est refusée (`database-not-empty`).
4. Démarrer FabCore avec `FABCORE_DATABASE_URL`. Sans import, une base vide à côté d’un `state.json` refuse de démarrer (`database-import-required`) ; une seconde instance sur la même base aussi (`database-in-use`).

Sauvegarde : `fabcore backup` archive `FABCORE_DATA` et, avec PostgreSQL, un `pg_dump` du schéma FabCore (client `postgresql-client-<version>` de la même version majeure que le serveur requis : un client plus récent produit des archives que PostgreSQL 16 refuse) ; à chaud, un envoi de fichier en cours peut manquer. `fabcore restore` vérifie l’empreinte et l’archive, refuse si FabCore utilise encore la base, si le schéma diffère ou si une sauvegarde JSON est remise sur une installation PostgreSQL, sauvegarde l’état actuel, puis restaure la base en une seule transaction. Pour répéter une restauration sur copie : `FABCORE_SERVICE=none FABCORE_DATA=<copie> FABCORE_DATABASE_URL=<base de copie> fabcore restore <archive> --yes`.

`state.json` n’est plus modifié une fois PostgreSQL actif : un retour au JSON perdrait les changements ultérieurs. L’URL ne doit pas être passée en argument (liste des processus) ni journalisée. Base indisponible pendant une écriture : réponse 503 `storage-unavailable`, état précédent conservé.

### Mise à jour et retour arrière

`fabcore update` sauvegarde d’abord les données et la base (archive `avant-mise-a-jour`), prépare les dépendances de la nouvelle version à part, puis change le code. Avec le service systemd de l’installation, FabCore est redémarré et doit répondre 200 sur [`/api/health`](#santé-journaux-et-diagnostic) dans les 90 secondes (`FABCORE_UPDATE_WAIT`). Sans réponse, la mise à jour est annulée : service arrêté, code et dépendances d’avant remis, puis données et base remises depuis l’archive `avant-mise-a-jour` (l’état abandonné est gardé dans une archive `avant-restauration`), et service relancé. Les migrations de la base s’appliquent au démarrage de la nouvelle version ; elles ne vont que vers l’avant, d’où la restauration de la sauvegarde pour revenir en arrière.

Après une mise à jour réussie, `fabcore rollback --check` montre la version précédente et l’archive associée ; `fabcore rollback` (confirmation `REVENIR`, ou `--yes`) arrête le service, remet le code, les dépendances et cette archive, puis redémarre et vérifie la réponse HTTP. Les changements faits depuis la mise à jour sont remplacés, mais gardés dans l’archive `avant-restauration`. Un seul retour arrière par mise à jour ; refusé si le code a changé depuis, si l’archive a été supprimée (rotation `FABCORE_BACKUP_KEEP`) ou si le stockage a changé entre-temps (sauvegarde JSON alors que PostgreSQL est configuré : suivre la [recette R14](../docs/MVP-RECETTE.md#r14--retour-arrière-sur-la-copie)). Après `fabcore update --no-backup`, seul le code revient.

Un ancien code face à une base déjà migrée par une version plus récente refuse de démarrer avec `database-newer-than-code` : revenir à la version récente (`fabcore update`) ou restaurer la sauvegarde d’avant la mise à jour.

### Santé, journaux et diagnostic

`GET /api/health` (et `HEAD`) répond sans session : `200 {"status":"ok","checks":{"storage":"ok"},"uptimeSeconds":…}`, ou `503` avec `"status":"degraded"` si `state.json` n’est plus accessible en écriture ou si PostgreSQL ne répond pas dans les 3 secondes. Aucune version, donnée ni secret. C’est la seule adresse servie quel que soit l’hôte demandé (pas de 421) : une supervision locale peut lire `http://127.0.0.1:3000/api/health`, une supervision externe ou Zoraxy l’adresse publique. `fabcore update` l’attend après chaque redémarrage.

`fabcore logs` affiche le journal du service systemd (100 dernières lignes ; `-n 500`, `-f` pour suivre, `--errors` pour les avertissements et erreurs). `fabcore logs --machine <identifiant>` lit le journal JSON d’une machine dans `FABCORE_DATA/machine-logs`, même interface arrêtée ; le début de l’identifiant suffit (visible dans l’adresse de la fiche, `/app#machines/<identifiant>`), et une valeur inconnue liste les journaux présents. Le niveau du journal serveur se règle par `FABCORE_LOG_LEVEL` (`debug`, `info`, `warn`, `error`).

Journal d’audit (MVP-04.5) : chaque écriture de l’API (connexions, comptes, droits, invitations, réglages, commandes, contrôles, G-code, fichiers, projets) est ajoutée à `FABCORE_DATA/audit/audit.log` (JSON Lines, droits 0600, rotation 2 Mio × 4, compris dans `fabcore backup`) avec l’auteur, la machine, une précision bornée et l’issue (`ok`, `refused`, `failed`). Aucun mot de passe, secret ni corps de requête n’y figure. Lecture : écran administrateur **Journal d’audit** (menu du compte, `/app#audit`), `GET /api/audit` ou `fabcore logs --audit` (`--errors` : refus et échecs seuls).

`fabcore doctor` ajoute à ses contrôles la santé `/api/health`, le nombre de relances du service après un arrêt inattendu et les erreurs du journal sur 24 heures (journal lisible par root ou le groupe `systemd-journal`). Pour que systemd relance FabCore après un arrêt inattendu, l’unité doit contenir `Restart=on-failure` (par exemple `RestartSec=5`) dans sa section `[Service]`.

### Limite des envois derrière un reverse proxy

Réglages complets par proxy : [guide reverse proxy](../docs/REVERSE-PROXY.md).

FabCore accepte jusqu’à 512 Mo par fichier ; tous les proxys traversés doivent accepter au moins cette taille. Pour Nginx, ajouter `client_max_body_size 512m;` dans le bloc `server` FabCore existant, vérifier avec `nginx -t`, puis recharger Nginx. Conserver les restrictions d’accès, certificats et en-têtes existants. Ne pas recréer le bloc du site à l’aveugle. Une erreur HTTP 413 signifie que le serveur/proxy a refusé la taille ; vérifier aussi le proxy public s’il y en a plusieurs.

### Flux temps réel (SSE) derrière un reverse proxy

`GET /api/events` reste ouvert (maintien toutes les 15 s). FabCore envoie `X-Accel-Buffering: no`, que Nginx respecte ; si un autre proxy est traversé, désactiver sa mise en tampon pour ce chemin et autoriser une connexion longue (par exemple `proxy_read_timeout 1h;` pour `location /api/events`). Sans cela, les événements arrivent par paquets ou la connexion est coupée, puis rétablie automatiquement par le navigateur.

Incident du 20 novembre 2026 : un fichier de 6,7 Mo était refusé par Nginx avant d’atteindre FabCore/Moonraker. La configuration du LXC a été sauvegardée puis sa limite alignée sur 512 Mo. Un envoi non authentifié de plus de 2 Mo atteint désormais le contrôle d’accès FabCore (HTTP 401), sans toucher une machine. Un petit fichier de commentaires a aussi été transféré directement par le connecteur Moonraker (HTTP 201), puis supprimé sans exécution. L’essai utilisateur du fichier initial reste à confirmer.

### Bobine simple renseignée manuellement

Sur la fiche d’une imprimante FDM sans module AMS/CANVAS remonté, un administrateur peut choisir **Renseigner une bobine** : matière, nom/marque facultatif et couleur facultative. La fiche et la pastille sans numéro dans le parc/la vue d’ensemble portent la provenance manuelle. Une couleur non renseignée reste inconnue. Modification et retrait de l’information sont possibles ; elle est conservée dans les données FabCore, y compris après redémarrage ou édition de la machine.

Cette saisie ne charge/décharge pas de filament, ne sélectionne aucun emplacement, ne modifie pas le G-code et ne valide pas la compatibilité du matériau. Les modules signalés par le connecteur gardent la priorité ; l’information manuelle reste conservée mais masquée si un module apparaît. Les observateurs peuvent lire ces informations et ne peuvent pas les modifier.

Une écoute hors boucle locale impose une origine HTTPS et un reverse proxy qui préserve l’en-tête `Host` et termine TLS : réglages et vérifications dans le [guide reverse proxy](../docs/REVERSE-PROXY.md) (Zoraxy, Caddy, Nginx). Pour la recette POC, le tunnel SSH garde l’écoute en local. La maquette de revue s’ouvre toujours directement avec `design/prototype.html`.

Références Moonraker pour le [suivi d’impression](https://moonraker.readthedocs.io/en/latest/external_api/introduction/#basic-print-status), les [objets Klipper](https://moonraker.readthedocs.io/en/latest/printer_objects/) et [l’autorisation API](https://moonraker.readthedocs.io/en/latest/external_api/authorization/).

## Fichiers et pilotage : extension expérimentale

Les fiches disposent d’un visualiseur G-code local (sans envoi à la machine). Le panneau de fichiers et les commandes disponibles dépendent du connecteur : voir la [matrice de recette](../docs/POC.md#extension-fichiers-et-commandes--en-développement). Lancer depuis le panneau exige un fichier préparé pour le modèle concerné et une confirmation administrateur. Pause/Reprendre et Stop s’affichent selon l’état. Stop annule la fabrication, sans remplacer l’arrêt d’urgence matériel.

Pour Bambu : accès FTPS implicite sur le port 990 avec le code LAN existant ; G-code et 3MF déjà tranché à un seul plateau. Un 3MF de modèle 3D non tranché n’est pas imprimable. Les projets multi-plateaux et BGCODE restent refusés. La bobine externe reste le choix par défaut. Pour un projet P2S compatible, ouvrez **Fichiers → Lancer → Utiliser l’AMS de la P2S (expérimental)**. Choisissez un emplacement distinct pour chaque filament du plateau. Vérifiez physiquement les bobines, la matière, la couleur et le profil avant de confirmer. Si le projet ou les choix ont changé, rouvrez la fenêtre. Aucun basculement automatique sur la bobine externe. Le lancement par lot et le G-code brut restent sur bobine externe. [Limites et recette AMS](../docs/protocols/BAMBU-LAN.md#association-ams-expérimentale). Selon le firmware et ses restrictions d’autorisation, les commandes LAN peuvent être refusées ; aucun contournement n’est tenté.

Pour Elegoo : seules les copies des fichiers envoyés avec succès par FabCore sont listées et visualisables, pas l’intégralité du stockage. Ces copies persistent sous le dossier de données FabCore (`files/`) ; prévoir leur sauvegarde avec les autres données. La limite est de 300 fichiers ou 2 Go par identité machine. Un nom déjà présent est refusé pour éviter un remplacement involontaire. La reprise CC2 reste à effectuer sur l’écran de la machine.

Pour xTool M2 : Lancer agit sur le projet déjà préparé dans la machine ; les confirmations physiques restent nécessaires. Le transfert des projets natifs M2 n’est pas implémenté. Le visualiseur local accepte du G-code laser avec M3/M4, M5 et les puissances S ; il ne lit pas les projets xTool Studio et ne tranche ni ne convertit un modèle.

### Récupérer ou transférer un fichier

Dans la liste, **Télécharger** récupère le fichier original sur votre ordinateur (le `.3mf` reste un `.3mf`). **Transférer** (administrateur, ou opérateur ayant le type « fichiers ») ouvre le choix d’**une** machine de destination proposant ce format et permet de modifier le nom à destination. FabCore Community n’envoie pas vers plusieurs machines à la fois. La progression affiche une animation pendant la copie, puis ✓ ou ✕ avec le résultat.

À la fin, choisissez **Ne pas lancer** ou cochez la confirmation puis **Lancer la fabrication**, si la machine est disponible. Une copie échouée n’est jamais proposée au lancement. Vérifiez les plateaux, matériaux et le profil machine : FabCore copie le fichier sans le retrancher. Les restrictions AMS/CANVAS et celles des connecteurs restent applicables. Gardez la page ouverte jusqu’au bilan ; un résultat inconnu doit être vérifié sur la machine avant de recommencer.

### Bibliothèque de fichiers

L’écran **Bibliothèque** (menu latéral, ou bouton **Bibliothèque de fichiers** de l’écran Machines sur mobile) garde des fichiers dans FabCore, indépendamment des machines : G-code (`.gcode`, `.gco`, `.g`), G-code binaire Prusa (`.bgcode`, `.bgc`), projet Bambu (`.3mf`) et fichiers GRBL (`.gc`, `.nc`). Un administrateur, ou un opérateur ayant le type de commande « fichiers », dépose un fichier en choisissant son type de machine (impression 3D ou laser, proposé d’après l’extension). Tout compte connecté consulte la liste et télécharge l’original. Un opérateur ne retire que ses propres dépôts ; l’administrateur retire tout.

**Envoyer vers une machine** ouvre la même fenêtre que le transfert : une seule machine compatible (même type, format et taille acceptés ; pour un opérateur, ses machines seulement), nom modifiable, refus d’un nom déjà présent, aucun lancement. Ensuite, **Ne pas lancer** ou confirmation puis **Lancer la fabrication**. L’envoi est tracé dans **Historique** avec son auteur. **Visualiser** ouvre un G-code texte ou binaire de la bibliothèque dans le visualiseur, en mode laser pour les fichiers déclarés laser ; les projets `.3mf` ne s’y ouvrent pas. Limites : 512 Mio par fichier (16 Mio vers la Ray5), 10 Gio pour toute la bibliothèque. Un reverse proxy doit accepter des requêtes de cette taille. Les fichiers sont dans `library/` du dossier de données, inclus dans les sauvegardes ; retirer un fichier de la bibliothèque ne supprime pas les copies déjà envoyées sur les machines.

Les fichiers accessibles dépendent du connecteur : stockage natif sur Bambu, Moonraker, OctoPrint et PrusaLink ; copies des envois FabCore pour Elegoo. Le transfert natif xTool M2, résine et CNC n’est pas ajouté par cette fonction.

## Contrôles manuels

Le panneau **Contrôles** affiche les états d’éclairage, températures actuelles/cibles et ventilateurs disponibles. Les administrateurs disposent des actions prises en charge ; les observateurs voient les mesures seules. **Couper** fixe la consigne du chauffage concerné à zéro. Les plafonds FabCore sont 260 °C pour la buse et 100 °C pour le plateau, ou moins si la configuration Klipper l’exige.

Sur Klipper/OctoPrint, les déplacements utilisent des pas de 0,1, 1 ou 10 mm ; la prise d’origine demande confirmation. Ils sont interdits pendant une impression ou une pause. Klipper exige les axes référencés et vérifie les limites remontées ; OctoPrint confie ces vérifications au firmware. Une modification de chauffe/ventilateur pendant fabrication demande une confirmation supplémentaire. Aucun état optimiste ni renvoi automatique en cas de réponse perdue : vérifier la machine avant de recommencer.

La [matrice du POC](../docs/POC.md#contrôles-manuels--19-novembre-2026) précise les capacités : P2S lumière/chauffe/ventilateurs, Klipper selon objets déclarés, OctoPrint chauffe/déplacement, CC2 chauffe buse/plateau via la commande MQTT native 1028 (recette matérielle à faire). Les CC2 proposent Appliquer et Couper séparément ; une consigne n’est confirmée qu’après son retour dans la télémétrie. Lumière, ventilateurs et déplacements CC2 restent non activés. Ce jalon n’ajoute pas de pilotage manuel xTool, CC1 ou PrusaLink.

### Agencement de la fiche machine

**Vue machine** regroupe la caméra, les filaments, la fabrication, les températures et les contrôles disponibles. Les consignes sont à côté des températures ; les actions rapides regroupent lumière et ventilateurs, puis la croix X/Y et les commandes Z si le connecteur les permet. Un contrôle grisé est explicitement indisponible. Tous les modules AMS/CANVAS remontés sont visibles, avec une représentation compacte.

**Fichiers** conserve recherche, tri, pagination, téléchargement, transfert et lancement. **Choisir un fichier** ouvre cet onglet. **Console** est disponible sur les connecteurs avec terminal. La caméra ne démarre pas automatiquement en quittant/revenant aux onglets : la vue machine charge un aperçu, puis **Voir la caméra** ouvre le flux. Sur la fiche, les réglages du compte, langue, thème, diagnostics et déconnexion sont regroupés dans le menu utilisateur en haut à droite.

## Connexions LAN uniquement

FabCore ne gère plus de compte cloud constructeur (décision du 14 décembre 2026) : chaque machine se connecte en LAN, avec son mode LAN ou Développeur quand il est requis. Au premier démarrage de cette version, après la sauvegarde automatique de `fabcore update`, les comptes cloud, leurs jetons, `cloud-secret.key`, `cloud-logs/` et `bambu-application-credentials/` sont effacés. Une machine ajoutée en mode cloud reste listée hors ligne « Connexion cloud retirée » : la supprimer depuis ses paramètres, puis l’ajouter en LAN. Une ancienne sauvegarde restaurée est purgée de la même manière au démarrage.

## Longer Ray5 en Wi-Fi · pilote expérimental

Le scan interroge les interfaces GRBL TCP 8080 et ESP3D 8848/8849. Une réponse GRBL générique reste une famille à confirmer. Pour une Ray5 déjà ajoutée, la session de supervision est réutilisée. L’ajout manuel reste disponible : **Longer · Ray5 Wi-Fi**, IPv4 privée, TCP 8080 et port SD HTTP 80 sur le firmware observé ; ports configurables.

La fiche propose les déplacements XY, zéro G54, origine si activée dans le firmware, M5, impulsion de test bornée, annulation de jog, Reset et déverrouillage séparé. Pause/Reprise/Stop utilisent la session TCP et un rapport d’état récent. Le mode ESP3D reste sans contrôles manuels dans cette livraison. La carte SD native est listée via `/upload`, les originaux lus via `/SD/`, les uploads vérifiés sans lancement et le démarrage reste confirmé séparément, avec présence opérateur. Formats `.gc/.nc/.gcode/.gco/.g`, 16 Mio par fichier ; limites d’inventaire affichées. Transferts laser/FDM bloqués.

**Recette matérielle du pilotage encore à faire.** Aucun tir, déplacement, upload ou lancement réel effectué pendant le développement. Source des commandes, différences de firmware, lectures réellement constatées, limites et ordre des essais : [dossier Longer Ray5](../docs/protocols/LONGER-RAY5-LAN.md).

Chaque réponse HTTP porte un en-tête `X-Request-Id`, repris d'un proxy amont s'il est valide. Les entrées de journal machine et diagnostic écrites pendant la requête portent le même `requestId`, avec un niveau (`debug`, `info`, `warn`, `error`).
