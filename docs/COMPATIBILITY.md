# Matrice de compatibilité FabCore

Relevé initial du **13 décembre 2026**, complété le 14 décembre pour Klipper/Moonraker, la P2S, les CC2 et OctoPrint. Ce tableau distingue ce qui a été **vu fonctionner sur une machine réelle** de ce qui est **implémenté et couvert par des tests simulés**. Un test automatique ne prouve pas un effet physique. Les versions de firmware des essais n’ont pas toutes été relevées : une validation ne s’étend ni à un autre modèle ni à un autre firmware.

Sources : [bilan du POC](POC-BILAN.md), [journal POC](POC.md), [guides protocoles](protocols/README.md), [matrice d’urgence](protocols/EMERGENCY-STOP.md) et [couverture LAN](../poc/CONNECTORS.md#couverture-lan-des-imprimantes-3d--audit-du-23-novembre-2026). Capacités déclarées : `GET /api/connectors` ou `connectorCatalog` dans [le registre](../poc/connectors.mjs).

## Niveaux de preuve

| Repère | Signification |
| --- | --- |
| **Matériel** | Confirmé sur une machine réelle par le propriétaire, avec la date ou la source indiquée. |
| **Partiel** | Une partie seulement a été vue sur machine réelle ; le reste de la ligne est indiqué. |
| **Virtuel** | Service réel associé à une imprimante simulée ou à une source vidéo synthétique. |
| **Code** | Implémenté et testé avec des réponses simulées ; aucun essai physique enregistré. |
| — | Non disponible : la capacité n’est pas déclarée par le connecteur. |

Après la migration TypeScript (MIG-02), les acquis matériels du POC restent à reconfirmer pendant la [recette MIG-08](MVP-RECETTE.md). Reporter chaque résultat dans son relevé R16, puis mettre à jour ce tableau.

## Par connecteur

| Connecteur (id) | Transport | Supervision | Caméra | Fichiers / lancement | Commandes | Contrôles manuels | Terminal |
| --- | --- | --- | --- | --- | --- | --- | --- |
| [Anycubic · Kobra S1 · Rinkhals](protocols/ANYCUBIC-LAN.md) (`moonraker-anycubic`) | Moonraker | **Code** | **Code** · MJPEG | **Code** | **Code** | — | — |
| Bambu Lab P2S (`bambu`) | MQTT/TLS LAN, FTPS | **Matériel** : températures, AMS, impression de 9 h (18 nov. 2026) | **Matériel** | **Partiel** : [inventaire et lecture 3MF](protocols/BAMBU-LAN.md#recette-p2s-du-14-décembre-2026) sur P2S. Transfert simple signalé au POC. Lots et lancement AMS à tester | **Matériel** : Pause, reprise, Stop | **Matériel** : pilotage confirmé (mode développeur) | **Code** : `gcode_line`, issue « acceptée » |
| Bambu Lab Cloud (`bambu-cloud`) — **retiré le 14 déc. 2026**, LAN uniquement | HTTPS + MQTT cloud | **Matériel** (historique) : authentification, inventaire, températures, AMS en lecture | **Code**, expérimental ([hybride LAN](protocols/BAMBU-CLOUD-CAMERA.md)) | **Code** | **Code** | **Code** | **Code** |
| Elegoo Centauri Carbon 2 (`elegoo`) | MQTT LAN, HTTP | **Matériel** : CANVAS en lecture, [CC2 officielle](protocols/ELEGOO-LAN.md#recette-du-14-décembre-2026) | **Partiel** : déjà observée, port 8080 refusé sur la Canva le 14 décembre | **Partiel** : inventaire interne et lancement observés, sélection CANVAS simulée | **Matériel** : Pause, Stop ; pas de reprise | **Partiel** : chauffe et coupure buse/plateau confirmées ; éclairage, ventilateurs, déplacements en **Code** | — |
| Elegoo Centauri Carbon (`elegoo-cc1`) | SDCP WebSocket | **Code** | **Code** | **Code** : copies des envois FabCore | **Code** : Pause, reprise, Stop | **Code** | — |
| [Flashforge · Adventurer 5M / 5M Pro](protocols/FLASHFORGE-LAN.md) (`flashforge`) | HTTP 8898 | **Code** | **Code** · MJPEG | — | **Code** | — | — |
| Klipper / Moonraker (`klipper`) | HTTP local | **Partiel** : températures au POC, [deux instances en arrêt](#recette-klipper-du-14-décembre-2026) | **Code** | **Partiel** : lecture et téléchargement confirmés ; envoi et lancement en **Code** | **Code** : Pause, reprise, Stop ; urgence logicielle | **Code** | **Code** |
| OctoPrint (`octoprint`) | HTTP local, clé API | **Virtuel** · [recette virtuelle](protocols/HTTP-LAN.md#octoprint-203--recette-virtuelle-du-14-décembre-2026), états et températures | **Virtuel** · aperçu et direct MJPEG | **Virtuel** · envoi, lecture et lancement | **Virtuel** · pause, reprise, annulation | **Code** | **Virtuel** · M105 mis en file |
| [Creality OS](protocols/CREALITY-LAN.md) (`creality`) | WebSocket LAN 9999 sans clé | **Code** · états et températures | **Code** · MJPEG 8080 | — | **Code** · pause, reprise et annulation | — | — |
| [QIDI Tech · Plus4](protocols/QIDI-LAN.md) (`moonraker-qidi`) | Moonraker | **Code** | **Code** · MJPEG | **Code** | **Code** | — | — |
| PrusaLink (`prusalink`) | HTTP local, API v1 avec clé | **Code** | — | **Code** · G-code texte et binaire, [essais simulés](protocols/HTTP-LAN.md#prusalink--essais-simulés-du-15-décembre-2026) | **Code** · pause, reprise et annulation par identifiant | — | — |
| [Sovol · SV08](protocols/SOVOL-LAN.md) (`moonraker-sovol`) | Moonraker | **Code** | **Code** · MJPEG | **Code** | **Code** | — | — |
| xTool M2 (`xtool-m2`) | WS-V2 TLS LAN | **Matériel** : appairage et session (18 nov. 2026) | **Matériel** : trois vues (17-18 nov. 2026) | Aperçu G-code local ; transfert natif non implémenté | **Code** : lancer le projet préparé, pause, reprise, Stop | — | — |
| Longer Ray5 Wi-Fi (`longer-ray5`) | GRBL TCP ou ESP3D | **Partiel** : lecture d’état observée | — | **Code** · carte SD, démarrage sur la machine uniquement | **Code** : Pause, reprise, Stop | **Partiel** : homing confirmé ; autres contrôles en **Code** | **Code** · TCP, au repos, sans laser ni réglages |

L’arrêt d’urgence logiciel n’existe que pour Klipper (`POST /printer/emergency_stop`), en **Code**. Les autres connecteurs l’affichent comme indisponible : [raisons par modèle](protocols/EMERGENCY-STOP.md).

## Recette Klipper du 14 décembre 2026

Essais en lecture seule depuis le LXC FabCore, sur les origines configurées. Le connecteur de la branche MVP-05.3 a été exécuté séparément du service. Aucun redémarrage, envoi de fichier, G-code ou changement de réglage.

| Machine | Résultat observé |
| --- | --- |
| Ender 3 V2, port 7125 | Klipper `v0.14.0-0-gc9559fa0`. Trois fichiers G-code listés. Lecture de `printer.cfg` réussie. |
| Tevo Tarantula, port 7126 | Même version Klipper. Un fichier G-code listé. Lecture de `printer.cfg` réussie. |
| CC2 Canva, premier relevé | Ancienne connexion OpenCentauri injoignable. Repassée depuis sur le firmware officiel, voir [le nouveau relevé](protocols/ELEGOO-LAN.md#recette-du-14-décembre-2026). |
| CC2 sous OpenCentauri, second relevé | Klipper `Release - 26.11.0`, état prêt, températures de buse et plateau, lecture de configuration et caméra MJPEG confirmées. Inventaire vide, pilotage non testé. |

Sur chacune des deux instances Ender et Tevo, un téléchargement en mémoire correspond à la taille annoncée. Moonraker indique `?` pour sa version et ne déclare aucune webcam. Klipper signale une perte de communication avec le microcontrôleur. L’état `webhooks.shutdown` prime sur `print_stats.standby`. FabCore affiche `moonraker-shutdown` et aucune température périmée.

Le profil reste **partiel**. Refaire [R11 et R12](MVP-RECETTE.md#r11--état-en-direct-par-machine-en-lecture-seule) après rétablissement des machines, relever les versions et confirmer les effets physiques sous supervision. Un succès sur simulateur ne suffit pas à renseigner `validatedFirmware`.

## Hors périmètre

Aucun connecteur générique n’est validé pour la résine, les autres CNC ou lasers, ni pour d’autres modèles Bambu, Elegoo ou xTool. La détection d’un service sur le réseau ne donne aucune capacité. Pour ajouter une famille, suivre le [guide « ajouter un connecteur »](ADD-CONNECTOR.md).

## Mettre à jour cette matrice

1. Relever la date, le modèle, la version exacte du firmware (ou « non relevée »), le mode de connexion (LAN ou Développeur), l’action, la réponse native et l’état réellement observé.
2. Passer une cellule à **Matériel** seulement après un essai supervisé sur la machine réelle. Citer la source : relevé R16, PR ou guide protocole.
3. Une évolution de protocole ou de firmware ramène les commandes concernées à **Code** jusqu’à un nouvel essai.
