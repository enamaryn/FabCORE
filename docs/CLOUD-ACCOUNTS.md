# Comptes cloud constructeur · pilote Bambu Lab

> **Abandonné le 14 décembre 2026** : FabCore se connecte uniquement en LAN (mode LAN et/ou mode Développeur). Ce document est conservé pour mémoire ; le code correspondant est retiré.

État : branche `feat/cloud-accounts`, proposée en PR, non déployée. Premier périmètre : authentification HTTPS et inventaire retourné par un compte Bambu. Le pilote initial couvrait authentification et inventaire ; le suivi MQTT lecture seule est décrit dans le complément ci-dessous. Aucune commande de fabrication cloud.

## Utiliser la page

1. Se connecter à FabCore comme administrateur et ouvrir **Comptes cloud** dans les actions du compte.
2. Ajouter un compte : nom libre, fabricant, région internationale (Europe comprise) ou Chine, adresse email. Plusieurs comptes du même fabricant sont permis (24 comptes au maximum dans le POC).
3. Pour Bambu Lab, saisir le mot de passe Bambu. Si demandé, saisir le code email reçu ou le code TOTP. Le challenge dure dix minutes, appartient à la session FabCore qui l’a initié et disparaît au redémarrage/déconnexion.
4. Après authentification, consulter les machines réellement renvoyées : nom, modèle, série, état cloud et date de lecture. « Relire les machines » est une action explicite ; pas de polling de l’historique.
5. Ouvrir **Journal du compte** et, si nécessaire, **Télécharger le fichier log** pour transmettre le diagnostic.

Les marques Creality, Elegoo, Prusa, xTool et Anycubic ont des fiches de compte possibles, mais leur connexion reste explicitement « à venir ». Cela ne déclare aucune compatibilité cloud pour ces fabricants. Le modèle de compte est indépendant du connecteur Bambu.

L’inventaire seul n’ajoute pas de machine au parc ; le bouton explicite « Ajout automatique » du complément ci-dessous le permet. Une série Bambu déjà enregistrée en LAN est signalée dans la liste. Les connexions LAN existantes restent inchangées. L’affichage est plafonné aux 200 premières entrées reçues, avec mention si la réponse en contient plus. La réussite de login ne garantit pas la disponibilité de la liste : les deux étapes et leurs erreurs sont distinctes.

## Compte créé avec Google, Apple ou Facebook

Le premier pilote n’intègre pas de bouton OAuth Google/Apple/Facebook. Il ne demande jamais le mot de passe Google. D’après la [documentation ha-bambulab](https://github.com/greghesp/ha-bambulab/blob/main/docs/setup.mdx), ouvrir Bambu Handy avec la connexion sociale habituelle, puis **Profil → Sécurité du compte → Modifier le mot de passe** pour définir un mot de passe Bambu. Utiliser ensuite dans FabCore l’email associé et ce mot de passe Bambu. Cette aide est également affichée dans le formulaire.

Bambu documente ses méthodes de connexion dans son [livre blanc sécurité](https://cdn1.bambulab.com/trust-center/file/bambulab-security-whitepaper-en.pdf), section 4.2.1. Un OAuth entre Google et Bambu n’équivaut pas à une autorisation OAuth fournie à FabCore ; un tel parcours serait une intégration distincte à qualifier.

## Connexion et diagnostic

Transport sortant HTTPS uniquement, hôtes fixés dans le code par région. Aucun hôte fourni par l’utilisateur, aucune redirection suivie, aucune identité Bambu Studio/Orca imitée. Délai de huit secondes par requête, réponses limitées à 1 Mo, cinq opérations par minute et par compte plus la limite HTTP existante. Aucun retry automatique, aucune commande de fabrication.

Parcours utilisés : login `/v1/user-service/user/login`, inventaire GET `/v1/iot-service/api/user/bind`. Le login déclenche déjà l’email de vérification : aucun second appel d’envoi de code n’est fait après `verifyCode`. Un nouveau démarrage de connexion est temporisé une minute par compte, sans bloquer la vérification en cours. Pour TOTP, requête CSRF puis `/api/sign-in/tfa` sur le portail régional, avec les cookies de cette seule vérification. Un blocage de portail ou un refus est affiché ; aucun contournement automatique. **Le parcours TOTP réel reste à vérifier : cet endpoint peut refuser les clients tiers.**

Référence d’implémentation étudiée : [ha-bambulab, bambu_cloud.py](https://github.com/greghesp/ha-bambulab/blob/main/custom_components/bambu_lab/pybambu/bambu_cloud.py). La recherche complémentaire figure dans la PR documentaire #80 ; les appels réels n’ont pas été effectués avec un compte utilisateur pendant ce développement.

## Journaux par compte

Répertoire : `$FABCORE_DATA/cloud-logs/`. Une paire de fichiers par identifiant interne : `<id>.log` et `<id>.log.1`. Chaque ligne est un objet JSON daté. Rotation après environ 256 Kio ; deux fichiers au maximum par compte (environ 512 Kio plus une ligne). L’interface lit les 300 dernières lignes ; le téléchargement rassemble les deux fichiers conservés. Permissions créées : répertoire 0700, fichiers 0600.

Le journal conserve méthode, hôte et chemin, statut HTTP, durée, taille, type de contenu, requête et réponse JSON expurgées. Les champs JSON inconnus restent visibles pour qualifier les évolutions du protocole ; profondeur, chaînes et collections sont bornées. Les noms, modèles, séries et états des machines sont présents dans la réponse d’inventaire et dans une entrée `devices-read`. Une entrée dépassant 64 Kio est remplacée par une indication de troncature. Les erreurs réseau restent des codes techniques, sans exception brute.

**Les mots de passe, codes MFA/email, jetons, cookies, clés CSRF/TFA, codes LAN ne sont jamais journalisés ; seuls les corps JSON expurgés sont conservés.** « Toutes les informations de debug » signifie les éléments utiles et non secrets, pas un dump du trafic. Les corps du constructeur peuvent contenir des secrets, même dans un message d’erreur. Aucun mode verbose ne désactive ce filtrage.

Accès à l’écran, API et téléchargement réservé aux administrateurs. Les observateurs ne reçoivent ni comptes ni logs. La suppression du compte efface son jeton chiffré, son inventaire enregistré et ses deux fichiers log ; la déconnexion seule garde le journal.

## Secrets et sauvegardes

Les métadonnées et inventaires sélectionnés sont dans `state.json`. Le jeton est chiffré AES-256-GCM, lié à l’identifiant du compte, avec une clé locale indépendante dans `$FABCORE_DATA/cloud-secret.key` (0600). Le mot de passe n’est jamais écrit ; code et état MFA ne restent qu’en mémoire temporaire. Aucun jeton n’est renvoyé au navigateur ni écrit dans localStorage.

Sauvegarder la clé séparément et la protéger : perdre `cloud-secret.key` rend les anciens jetons inutilisables. Une restauration avec état chiffré mais sans clé n’en génère pas une nouvelle silencieusement. Il faut reconnecter les comptes après avoir traité la restauration. Déconnecter/supprimer retire le jeton de l’état courant ; les anciennes sauvegardes doivent suivre la même politique de rétention des secrets. Le chiffrement local ne protège pas d’un administrateur du serveur ayant accès à la clé et au stockage.

## API FabCore (administrateur)

- GET / POST `/api/cloud-accounts` : catalogue/liste et création.
- POST `/api/cloud-accounts/<id>/login` ou `/verify` : authentification ou code.
- POST `/api/cloud-accounts/<id>/devices` : relire l’inventaire.
- POST `/api/cloud-accounts/<id>/disconnect` ou `/delete` : fermeture/suppression locale.
- GET `/api/cloud-accounts/<id>/logs` ou `/logs-download` : journal filtré/fichier.

Toutes les mutations exigent session admin, origine exacte et JSON. Les challenges ne sont pas réutilisables depuis une autre session. Une déconnexion FabCore pendant l’authentification annule la conservation tardive du jeton. Aucune route de pilotage cloud n’existe ici.

## Validation et suite

97 tests passent, dont neuf tests cloud : isolation multicomptes/régions, chiffrement après redémarrage, absence de secrets, challenge email/TOTP simulé, expiration et propriétaire, erreurs HTTP/corps bornés, verrou et absence de rejeu, rotation/suppression des logs, droits/origine/téléchargement et rendu des données échappées avec aide Google. Ce sont des tests locaux avec réponses simulées, pas des essais des serveurs Bambu.

Le navigateur Chromium du poste de développement ne démarre pas (création de socket interdite). Le rendu et les clics réels restent donc à vérifier après déploiement, sur desktop/mobile et en FR/EN. Aucun déploiement ni login réel effectué par l’IA.

Recette utilisateur : créer un compte Bambu, terminer la vérification, contrôler l’inventaire et télécharger le log ; tester ensuite un second compte sans effet sur le premier. Si refus, examiner le journal filtré pour corriger sur une réponse réelle. Le pilote MQTT, l’import explicite dans le parc, les sites/organisations, les commandes, fichiers et caméra cloud sont des jalons distincts (#79). L’urgence machine #78 reste ouverte et indépendante.

## Correctif vérification email · 19 novembre 2026

Le journal matériel relève `login` HTTP 200 avec `loginType=verifyCode`, puis `sendemail/code` HTTP 200 non JSON, suivi de `cloud-response`. Valentin confirme deux emails avec le même code. Le second appel d’envoi automatique est supprimé ; le champ à six chiffres est ouvert directement après la réponse du login. La validation du code et la lecture des machines restent strictement JSON. Aucun nouvel email n’a été demandé pour diagnostiquer le problème ; lecture seule des logs du LXC 119. Libellé du formulaire : « Adresse email cloud ».

## Diagnostic exploitable · 19 novembre 2026

La connexion et la lecture de l’inventaire sont confirmées par Valentin. `FAIL` est une valeur d’état d’impression renvoyée dans l’inventaire, pas un échec d’authentification. L’interface distingue cet état et l’absence d’import cloud dans le parc. Après mise à jour, utiliser **Relire les machines**, puis **Journal du compte** : cette lecture réutilise le jeton et ne déclenche aucun email. Les anciens journaux ne peuvent pas retrouver des réponses qui n’avaient pas été enregistrées. Voir aussi [les logs par machine](MACHINE-LOGS.md).

## Suivi MQTT cloud · températures et AMS

Branche `feat/cloud-telemetry`, en revue, non déployée. Dans Comptes cloud, cliquer **Activer le suivi cloud** après connexion. Une session MQTT TLS est partagée par toutes les machines inventoriées du compte. Le suivi continue hors de la page et reprend au redémarrage pour les comptes explicitement activés. **Arrêter le suivi cloud**, déconnecter ou supprimer le compte ferme la session. Les comptes sont isolés.

Le jeton est réutilisé sans nouvel email. Pour un jeton opaque, GET `/v1/design-user-service/my/preference` fournit l’UID, utilisé sous la forme `u_<uid>`. Brokers fixés par région : `us.mqtt.bambulab.com:8883` et `cn.mqtt.bambulab.com:8883`, vérification TLS activée. Après abonnement aux topics exacts `device/<série>/report`, seules deux requêtes de lecture sont publiées : `pushing.pushall` et `info.get_version`. Au plus une paire par machine et par cinq minutes sur cette session, même après reconnexion. Aucune commande de fabrication ou G-code. Reconnexion réseau toutes les dix secondes ; un refus d’authentification coupe les tentatives. Les rapports restent en mémoire et sont fusionnés ; après une minute sans rapport ou une coupure, les températures/filaments sont masqués comme périmés. Les modules sont disponibles dans les détails (modèle, série, firmware).

La page affiche buse et plateau, leurs consignes, les modules AMS, humidité réelle, matières, couleurs et emplacements vides. Les pourcentages restants et marques ne sont pas inventés. Le navigateur relit le cache local toutes les cinq secondes uniquement sur cette page ; cela ne déclenche aucun appel au constructeur. Requêtes de lecture, rapports expurgés, modules et erreurs figurent dans le journal du compte.

Essai ponctuel réel du 19 novembre 2026, avant cette intégration : `pushall` et `get_version` ont fourni plateau 20 °C, buse 23–24 °C, consignes à zéro, AMS 2 Pro, humidité 28 %, PETG blanc / PLA jaune / vide / PLA rouge. Le firmware P2S remonté est 01.03.00.00. Aucune donnée d’identité réelle n’est embarquée dans le code/tests. Le processus ponctuel a été confirmé terminé après le dépassement du délai de l’outil distant. La session persistante livrée ici et le rendu navigateur restent à valider après fusion/déploiement. L’import explicite au parc est décrit ci-dessous ; le pilotage cloud reste absent.

Références de lecture : [request_full_status dans l’ancien client](https://github.com/coelacant1/Bambu-Lab-Cloud-API/blob/main/bambulab/mqtt.py), [formats pushall/get_version](https://github.com/Doridian/OpenBambuAPI/blob/main/mqtt.md), [identité MQTT et jetons opaques](https://github.com/greghesp/ha-bambulab/blob/main/custom_components/bambu_lab/pybambu/bambu_cloud.py).

API administrateur : POST `/api/cloud-accounts/<id>/telemetry-start` et `/telemetry-stop`. GET `/api/cloud-accounts` fournit le cache normalisé, sans jeton ni identifiant MQTT. Les routes reprennent les protections session, origine et JSON des comptes cloud.

## Ajout automatique et suppression depuis le compte

Chaque ligne d’inventaire propose **Ajout automatique** si la série n’est pas déjà dans FabCore. Cette action active le suivi et crée une machine `bambu-cloud` reliée au compte : fiche, parc, températures et AMS utilisent le cache partagé, sans code LAN ni nouvelle authentification. La fiche reste en lecture seule : pas de chauffe, fichiers, commandes ni caméra cloud déclarés. Le modèle est celui de l’inventaire. Le bouton de réglages ramène à Comptes cloud.

Si une série est déjà dans le parc, en LAN ou cloud, le bouton devient **Supprimer de FabCore**. Une confirmation « Êtes-vous sûr de vouloir supprimer cette machine de FabCore ? » indique son nom et précise qu’elle reste associée au compte constructeur. La suppression utilise la route existante (nettoyage du cache, connexions et logs machine), sans dissocier le compte Bambu ni effacer son inventaire. Les doublons sont bloqués côté serveur dans les deux sens LAN/cloud, y compris entre comptes. Une machine LAN n’est jamais convertie implicitement en cloud. Un compte ayant encore des machines cloud dans le parc ne peut être supprimé avant retrait de ces fiches.

API admin : POST `/api/cloud-accounts/<id>/import`, corps `{ "serial": "..." }`, contrôle de présence dans l’inventaire du compte authentifié et unicité dans le parc. Les boutons et l’état d’ajout utilisent les identifiants du parc fournis par le serveur. La suppression reprend POST `/api/machines/delete` après confirmation dans l’interface.

## Essai caméra cloud P2S · 19 novembre 2026

Essai ponctuel réel depuis le LXC 119, avec le jeton du compte déjà connecté : POST `/v1/iot-service/api/user/ttcode`, corps `dev_id` de la P2S importée. Réponse JSON **HTTP 403, code numérique 8**, en 266 ms. Champs présents : `code`, `error`, `message` ; aucun `ttcode`, `passwd` ni `authkey` délivré. Aucun secret affiché/conservé, aucun nouvel email, aucune chauffe ou commande de mouvement. Un seul appel, sans retry ni essais sur des endpoints devinés. Le refus intervient avant l’établissement du transport vidéo ; ce test ne prouve pas une panne de la caméra.

L’ancien [client coelacant1](https://github.com/coelacant1/Bambu-Lab-Cloud-API/blob/main/bambulab/client.py) demande ce ticket. Son module `video.py` couvre des connexions vidéo LAN, pas un décodage cloud complet ; ses URLs cloud alternatives sont présentées comme candidates, sans preuve d’acceptation. Le [protocole vidéo documenté](https://github.com/Doridian/OpenBambuAPI/blob/main/cloud-video.md) sépare ticket temporaire et session média TUTK/IOTC, puis décodage vidéo : un ticket seul ne constitue pas un flux utilisable dans un navigateur.

Un [signalement P2S dans OrcaSlicer #14942](https://github.com/OrcaSlicer/OrcaSlicer/issues/14942) décrit le même contraste MQTT fonctionnel / ticket vidéo 403. Il s’agit d’un retour utilisateur, pas d’une confirmation constructeur de la cause. Le [projet open-bamboo-networking](https://github.com/ClusterM/open-bamboo-networking/blob/master/STATUS.md#811-camera) documente désormais une preuve de possession/signature pour le ticket et une négociation `liveview.prepare` chiffrée/signée avant TUTK. Ces composants ne sont pas implémentés dans FabCore. L’hypothèse de travail est donc un refus de l’identité/signature de notre client, sans prétendre que le code 8 permet à lui seul de le démontrer.

Suite à qualifier : mécanisme d’autorisation vidéo accepté pour FabCore, transport média réel (TUTK/BRTC selon firmware), partage de session et relais navigateur. Aucun certificat, clé ou binaire tiers n’est embarqué automatiquement. Une caméra LAN éventuelle serait une connexion locale distincte à configurer explicitement, pas une preuve de fonctionnement vidéo cloud. La capacité caméra du connecteur cloud reste désactivée.

Le filtre du journal masque aussi `ttcode`, pour qu’un futur essai accepté n’expose pas son identifiant vidéo temporaire.
