# Installer FabCore

Ce guide accompagne une première installation de **FabCore Community**, puis sa mise à jour et ses sauvegardes. Il vise un membre d’atelier à l’aise avec un terminal Linux, sans être développeur. *[English version](../en/installation.md).*

## Avant de commencer

FabCore s’installe sur un serveur **du réseau local de l’atelier** : un mini-PC, un serveur personnel ou un conteneur LXC Proxmox. Il communique avec les machines **uniquement en réseau local**. Aucun compte cloud de constructeur n’est demandé ni utilisé.

| Besoin | Minimum conseillé |
| --- | --- |
| Système | Debian ou Ubuntu récent, ou tout hôte avec Docker Compose v2 |
| Ressources | 1 vCPU, 512 Mo de RAM et 1 Go libre pour un petit parc ; davantage avec plusieurs caméras ouvertes |
| Réseau | Le serveur joint les machines (adresses IPv4 privées) et leurs ports locaux |
| Navigateur | Chrome, Edge, Firefox ou Safari récents, sur ordinateur, tablette ou téléphone |

Une instance correspond à **un atelier**. Préparez aussi, selon vos machines, les codes d’accès LAN ou les clés API, et activez si nécessaire le **mode LAN** ou le **mode Développeur** de la machine. La [matrice de compatibilité](../../COMPATIBILITY.md) indique ce qui a été vérifié sur matériel.

## Choisir un mode d’installation

- **Script Debian ou Ubuntu** : le plus simple, recommandé pour un LXC Proxmox. Il installe Node.js 24 et FFmpeg, et fournit la commande d’administration `fabcore`.
- **Docker Compose** : FabCore et PostgreSQL 16 dans deux conteneurs, derrière un reverse proxy HTTPS.

## Installation par script (Debian, Ubuntu, LXC)

1. Dans un LXC Debian minimal, installez d’abord `curl` en root :

   ```bash
   apt-get update && apt-get install -y curl
   ```

2. Placez-vous dans le dossier qui contiendra `FabCORE/`, puis lancez :

   ```bash
   installer=$(curl -fsSL https://raw.githubusercontent.com/enamaryn/FabCORE/main/scripts/install.sh) && bash -c "$installer"
   ```

   Le script télécharge le projet, installe les dépendances manquantes avec `sudo` si besoin, puis démarre FabCore dans le terminal.

3. **Notez le jeton d’activation** affiché dans le terminal. Il sert une seule fois, pendant 15 minutes. S’il expire : `fabcore setup-token rotate` en affiche un nouveau.

4. Ouvrez l’interface :
   - sur le serveur lui-même : <http://127.0.0.1:3000> ;
   - depuis un autre poste, pour un essai : un tunnel SSH, `ssh -N -L 3000:127.0.0.1:3000 utilisateur@ADRESSE_DU_SERVEUR`, puis <http://127.0.0.1:3000> ;
   - pour un usage durable : publiez FabCore en **HTTPS** derrière un reverse proxy (Zoraxy, Caddy ou Nginx), en suivant le [guide reverse proxy](../../REVERSE-PROXY.md). HTTPS est nécessaire pour Pocket ID et les notifications push.

Pour faire tourner FabCore en service permanent, avec un compte dédié et systemd, voir le [guide d’exploitation](../../../poc/README.md#installer-sur-un-serveur-ou-un-lxc-proxmox).

## Installation avec Docker Compose

Prévoyez Git, OpenSSL, Docker Engine avec Compose v2 et un reverse proxy HTTPS. Remplacez `https://fabcore.exemple.fr` par votre adresse.

```bash
git clone https://github.com/enamaryn/FabCORE.git
cd FabCORE
(
  set -eC
  umask 077
  {
    echo 'FABCORE_ORIGIN=https://fabcore.exemple.fr'
    echo "POSTGRES_PASSWORD=$(openssl rand -hex 32)"
    echo "FABCORE_DB_PASSWORD=$(openssl rand -hex 32)"
  } > .env
)
docker compose up -d --build --wait
docker compose exec fabcore node scripts/admin.mjs setup-token rotate
```

Le fichier `.env` contient des secrets : gardez-le confidentiel et sauvegardez-le. Faites pointer le proxy vers `http://127.0.0.1:3000` en conservant le nom d’hôte public. Détails, volumes et mises à jour : [guide Docker Compose](../../DOCKER.md).

## Assistant de première installation

Ouvrez FabCore : l’assistant compte huit étapes.

1. **Activation** : collez le jeton du terminal.
2. **Administrateur** : créez le compte administrateur local, avec un mot de passe d’au moins 12 caractères. Conservez-le en lieu sûr : c’est aussi le compte de secours.
3. **Connexion** : choisissez le mode de connexion de l’atelier.
   - *Local* : comptes FabCore avec mot de passe, et 2FA pour les comptes qui l’activent.
   - *Hybride* : Pocket ID (OIDC) proposé en premier, comptes locaux toujours possibles.
   - *Pocket ID uniquement* : aucune connexion par mot de passe seul. Préparez d’abord Pocket ID et HTTPS.
4. **Notifications** et 5. **SMTP** : facultatifs, réglables plus tard. Chaque essai envoie un vrai message.
6. **Découverte** : recherche des machines sur un réseau local du serveur.
7. **Machines** : nommez et testez chaque machine trouvée, ou ajoutez-en une à la main.
8. **Vérification** : FabCore relit la configuration enregistrée.

**Terminer plus tard** garde l’étape en cours. L’assistant reste accessible dans **Compte et paramètres → Assistant d’installation**.

Sécurisez ensuite votre compte : **Compte et paramètres → Sécurité · 2FA** active la double authentification par QR code et affiche dix codes de récupération à noter hors du téléphone.

## Ajouter une machine

Dans **Machines → Ajouter une machine** :

- **Détecter sur le réseau** analyse un sous-réseau local (254 adresses au plus) et préremplit le type et l’adresse ;
- **Saisie manuelle** convient à une machine hors de ce sous-réseau ou sur un port personnalisé.

Renseignez le code d’accès LAN ou la clé API si la machine en demande, puis **Tester la connexion** et **Ajouter**. Le test ne lance rien sur la machine. Les réglages propres à chaque famille (ports, mode LAN, firmware) sont décrits dans le [guide d’exploitation](../../../poc/README.md) et les [guides de protocole](../../protocols/README.md).

![Ajouter une machine : détection sur le réseau local ou saisie manuelle par type](../images/fr/ajout-machine.webp)

## Mettre à jour

L’installation par script fournit la commande `fabcore` (`fabcore help` liste tout).

```bash
fabcore update --check   # voir s’il y a une nouvelle version, sans rien changer
fabcore update           # sauvegarde, mise à jour, redémarrage et contrôle
```

Si la nouvelle version ne répond pas dans les 90 secondes, FabCore revient seul à la version précédente avec ses données. Après une mise à jour réussie, `fabcore rollback` permet un retour arrière manuel. L’interface signale aussi une nouvelle version disponible.

Avec Docker Compose, suivez la section mise à jour du [guide Docker](../../DOCKER.md).

## Sauvegarder et restaurer

| Commande | Rôle |
| --- | --- |
| `fabcore backup` | Archive horodatée des données, des clés et de la base PostgreSQL éventuelle |
| `fabcore backups` | Liste des sauvegardes (les 10 dernières sont gardées) |
| `fabcore restore <archive>` | Remet une sauvegarde après confirmation, en sauvegardant d’abord l’état actuel |

Les sauvegardes sont dans `.fabcore-backups` du dossier FabCore. **Copiez-les aussi hors du serveur.** Elles contiennent des secrets (codes d’accès des machines, clés de chiffrement) : protégez-les comme un mot de passe.

## Passer à PostgreSQL (facultatif)

Par défaut, FabCore enregistre ses données dans un fichier `state.json`. Pour un parc plus important : `fabcore database setup` installe PostgreSQL local, importe les données et bascule le service. Pour une base existante, voir le [guide d’exploitation](../../../poc/README.md#passer-de-statejson-à-postgresql-mig-04).

## Installer le slicer local (facultatif)

Le slicer local permet de préparer un modèle STL ou 3MF pour une imprimante directement dans la Bibliothèque, sans Internet ni autre logiciel. Il repose sur OrcaSlicer 2.5.4 (licence AGPL-3.0) et demande en plus environ 2 vCPU, 1,5 Go de RAM et 1,5 Go de disque ([étude](../../research/SLICER-ORCASLICER.md)). Il n’est pas installé par défaut.

Sur une installation par script (Debian 12 ou 13, Ubuntu 24.04, processeur x86_64 ou aarch64) :

```bash
sudo fabcore slicer install
```

La commande installe les bibliothèques graphiques nécessaires (GTK, WebKitGTK, Mesa ; aucun écran n’est utilisé), télécharge l’AppImage officielle d’OrcaSlicer et vérifie son empreinte SHA-256 publiée par GitHub, puis récupère les profils d’imprimantes de la même version. Elle fait ensuite un tranchage d’essai d’un cube de 20 mm et n’active le module que s’il réussit. FabCore redémarre quelques secondes. Le bouton **Préparer pour une machine** apparaît alors dans la Bibliothèque.

- Sans accès Internet sur le serveur : téléchargez sur un autre poste `OrcaSlicer_Linux_AppImage_Ubuntu2404_V2.5.4.AppImage` (ou la version `aarch64`) depuis la [page de la version](https://github.com/OrcaSlicer/OrcaSlicer/releases/tag/v2.5.4) et l’archive des sources `v2.5.4.tar.gz`, copiez-les dans un dossier puis lancez `sudo fabcore slicer install --from <dossier>`. Comparez l’empreinte affichée avec celle de la page de la version.
- `fabcore slicer check` refait un tranchage d’essai ; `fabcore doctor` indique si le slicer est installé.
- `sudo fabcore slicer remove` désactive et supprime le slicer ; les fichiers déjà tranchés restent dans la Bibliothèque.
- Limites réglables dans `/etc/fabcore/slicer.env` : `FABCORE_SLICER_MEMORY_MB` (1024 par défaut) et `FABCORE_SLICER_TIMEOUT_S` (600 par défaut).
- Avec Docker Compose, le slicer local n’est pas encore proposé.

## En cas de problème

| Situation | Que faire |
| --- | --- |
| Jeton d’activation expiré | `fabcore setup-token rotate` |
| Mot de passe administrateur oublié | `fabcore account reset-password <identifiant>` sur le serveur |
| Téléphone 2FA et codes de récupération perdus | `fabcore account reset-2fa <identifiant>` |
| FabCore ne répond plus | `fabcore doctor` (diagnostic en lecture seule), puis `fabcore logs --errors` |
| Une machine reste « Hors ligne » | Vérifier qu’elle est allumée, que le serveur la joint sur le réseau local et que son mode LAN est actif ; consulter **Logs de la machine** sur sa fiche |
| Erreur 413 à l’envoi d’un fichier | Le reverse proxy limite la taille : autoriser 512 Mo ([guide reverse proxy](../../REVERSE-PROXY.md)) |

Pour demander de l’aide, ouvrez une [issue](https://github.com/enamaryn/FabCORE/issues/new/choose) avec la sortie de `fabcore doctor`, **sans aucun secret**. Une faille de sécurité se signale en privé : voir [SECURITY.md](../../../SECURITY.md).
