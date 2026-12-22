# Elegoo · Centauri Carbon / Centauri Carbon 2

Relevé : 19 novembre 2026, base FabCore `7d1e6a4`. CC1 et CC2 utilisent des protocoles distincts.

| Fonction | CC1 | CC2 avec/sans CANVAS |
| --- | --- | --- |
| Connexion | SDCP WebSocket `ws://IP:3030/websocket` | MQTT TCP 1883, code LAN, identité HTTP locale |
| Identification | Série/MainboardID SDCP ; réponses étrangères ignorées | Identité réelle puis enregistrement du client MQTT |
| Commandes | Cmd 129 pause, 130 annulation, 131 reprise | Méthode 1021 pause, 1022 annulation, paramètres `{}` |
| Chauffe | Non exposée dans FabCore | 1028, un champ par action : `extruder` OU `heater_bed`, zéro pour couper |
| Éclairage | Non exposé | 1029 `{power: 0|1}`, état relu dans `led.status` ; recette à faire |
| Ventilateurs | Non exposés | 1030, un seul champ `fan` (pièce), `aux_fan` ou `box_fan` (caisson), PWM 0–255 ; `heater_fan` et `controller_fan` en lecture seule ; recette à faire |
| Origine / déplacements | Non exposés | 1026 `{homed_axes: "xyz"}` puis 1027 `{axes: "x"|"y"|"z", distance: mm}` ; recette à faire |
| Terminal G-code | Aucun | Aucune méthode dans l’API LAN d’origine ; onglet Console grisé et expliqué |
| Caméra | MJPEG 3031 | MJPEG 8080 |
| Fichiers | Copies des transferts FabCore réussis | Inventaire 1044 et lancement 1020 déjà observés, téléchargement selon firmware |
| Filaments | Pas de CANVAS validé ici | CANVAS par lecture 2005 ; aucun % d’humidité inventé |

Enregistrement refusé (`elegoo-register`) : juste après la fermeture d'une session au même identifiant (test de connexion, suppression puis ré-ajout), la CC2 peut refuser `api_register` quelques secondes. Constaté en recette le 13 décembre 2026 (ajout réussi après rechargement de la page). FabCore redemande l'enregistrement deux fois, à 2 s d'intervalle, avant de conclure au refus, pour le test comme pour la session suivie.

Caméra « non détectée » sur l'écran de la CC2 (recette du 13 décembre 2026, CC2 CANVAS après une mise à jour OTA, cause non confirmée) : l'imprimante ne voit pas sa propre caméra, FabCore ne peut donc rien relayer. L'interface CC2 renvoie à l'écran de l'imprimante (câble, redémarrage, firmware).

CC2 : racine `elegoo/<serial>` ; enregistrement sur `api_register`, réponse sur `<request_id>/register_response` ; requêtes `<client_id>/api_request`, réponses `<client_id>/api_response`, statuts `api_status`. FabCore utilise un identifiant MQTT stable par série et une session partagée. Un second client portant le même identifiant peut expulser le premier : ne pas dépanner avec un clone concurrent de cette identité.

Commandes CC2 : messages JSON `{ "id": <transaction>, "method": 1021|1022, "params": {} }`. La table active du SDK officiel confirme ces méthodes. La reprise 1023 est commentée dans cette table ; elle n’est pas exposée dans FabCore. Ne pas l’activer sur une simple correspondance documentaire.

## Recette du 14 décembre 2026

Les deux CC2 ont changé de firmware depuis le premier relevé. Sélectionner le connecteur selon le service de la machine.

| Machine | Connexion observée | Résultat depuis le LXC |
| --- | --- | --- |
| CC2 Canva | Elegoo officiel, LAN actif, OTA `02.02.00.03`, protocole `1.0.0` | Identité HTTP conforme à la fiche, état prêt dans les journaux FabCore. Deux ouvertures de `/video` sur 8080 refusées avant toute réponse HTTP (`ECONNREFUSED`). Voir [#170](https://github.com/enamaryn/FabCORE/issues/170). |
| CC2 | OpenCentauri, Moonraker, Klipper `Release - 26.11.0` | État prêt, températures disponibles, configuration lisible, inventaire vide. Une webcam déclarée, réponse MJPEG 200 et trame JPEG reçue. |

La caméra de la Canva est indisponible indépendamment de la supervision. Le refus ne permet pas de conclure à une panne matérielle ni à un lien avec le timelapse. Suite : la caméra restait muette aussi sous COSMOS, une panne matérielle a été constatée puis réparée (22 décembre 2026). Refaire l’aperçu et le direct en recette R12.14. Aucune modification de paramètre, seconde connexion MQTT ou commande de fabrication pendant ces vérifications.

## Association CANVAS expérimentale

Pour un lancement individuel depuis la CC2 officielle, **Fichiers → Lancer → Choisir les bobines CANVAS**. Le serveur requiert le droit de lancement et utilise la session MQTT existante.

1. `GET /api/machines/{id}/file?canvas=1&path=…` lit l’entrée native 1044 et interroge 2005 avec un identifiant distinct du suivi périodique. Les indices d’outils `color_map[].t` viennent du fichier. Ils peuvent être non contigus et diffèrent des numéros de bobines.
2. Choisir un emplacement occupé et distinct par outil, de même type de matériau. La couleur est indicative. Seul un module connecté d’identifiant 0 avec des emplacements 0 à 3 est pris en charge. L’écran numérote les emplacements de 1 à 4.
3. `POST /api/machines/{id}/print` avec `filamentMode=canvas`, `revision`, `slots`, `path` et confirmation relit les deux réponses. La révision couvre identité machine, nom, taille, date, outils et choix proposés, sans hachage du contenu. En cas de changement, données incomplètes ou choix invalide, aucun lancement de secours. L’état et les droits sont revérifiés avant 1020.
4. FabCore construit une entrée `{t, canvas_id, tray_id}` par outil, selon le [SDK Elegoo](https://github.com/elegooofficial/elegoo-link/blob/main/src/lan/adapters/elegoo_fdm_cc2/elegoo_fdm_cc2_message_adapter.cpp). Comme l’indiquent les [mesures communautaires](https://github.com/danielcherubini/elegoo-homeassistant/blob/main/docs/CC2_PROTOCOL.md#printing-with-canvas), un accusé positif ne prouve pas quelle bobine est utilisée. Vérifier physiquement les bobines. Sans association explicite, y compris en lot, la machine choisit la source.

Essais de lancement sur doubles de transport uniquement. La reprise CC2 1023 reste commentée dans la table du SDK revue le 14 décembre. La reprise SDCP 131 de la CC1 et la reprise Moonraker d’OpenCentauri sont indépendantes.

## Retour matériel du 22 novembre 2026

**Confirmé par Valentin : Pause et Stop CC2 fonctionnent parfaitement lors de ses essais.** L’absence d’ajout en double d’une machine déjà connectée est également confirmée. Version exacte du firmware et phases exactes d’exécution non relevées ; ce retour ne valide pas par extension la reprise, l’urgence 1007, ni chaque état de préparation. L’incident antérieur reste décrit ci-dessous pour traçabilité, sans annuler ce nouveau résultat positif.

## Validation et incident Pause/Stop

Valentin confirme ajout/suppression/redécouverte CC2, hors ligne après extinction, chauffe buse et plateau puis coupure des deux. Firmware exact non relevé. Chauffe : plafonds logiciels 260/100 °C ; cible relue après ACK, sans commande répétée. Déplacements CC2 non exposés. Éclairage et ventilateurs : pilotables depuis le 23 novembre 2026 (voir plus bas), recette matérielle à faire.

Incident réel : pendant préparation/nivellement (status 2, sub_status 2901), le Stop normal n’a pas été confirmé. Lors de l’intervention, 1022 n’a pas eu de réponse corrélée ; cela ne prouve pas un refus constructeur. Les tentatives avec un identifiant MQTT concurrent ont perturbé la session et limitent l’interprétation. Avec une nouvelle session enregistrée, méthode 1007 : réponse `error_code=0`, exception 803 et état 14 reçus. Les cibles de chauffe après urgence n’ont pas été relues avec succès : ne pas affirmer leur valeur.

Implémenté pour #78 : 2501 reste en fabrication (pause en cours), 2502/2505 = pause effective, 2503 reste en fabrication (annulation en cours), 2504 = annulation terminée. État 14 conservé en erreur explicite `elegoo-emergency-stop` ; `nativeStatus`, `nativeSubStatus` et `exceptionCodes` (dont 803) restent visibles. Le Stop normal garde son contrat booléen et le délai RPC de six secondes. Ni l’ACK seul ni un délai expiré ne prouvent le résultat physique.

L’action d’urgence CC2 reste explicitement indisponible dans FabCore : firmware exact et paramètres complets de la requête non relevés, aucune primitive d’urgence exposée dans le SDK officiel consulté. La correction de l’état 14 ne suffit pas à qualifier une commande. Voir [matrice et recette](EMERGENCY-STOP.md).

1007 constitue une piste d’urgence CC2 corroborée par cette intervention et le client elegoo-web ; ne pas la transposer à CC1. Elle ne doit pas remplacer automatiquement 1022. Aucune garantie matérielle générale déduite d’un seul essai. La couche MQTT propriétaire n’est pas entièrement décrite par les sources du firmware publiées.

## Stockage interne CC2 · correctif proposé le 22 novembre

Le premier pilote utilisait `retainedOnly` : uniquement les copies transférées par FabCore. Il masquait donc les démos et fichiers envoyés par le slicer. Ce n’est pas une restriction démontrée du firmware : les sources et captures récentes décrivent une liste native exploitable.

### Commandes et routes intégrées

| Fonction | Requête | Réponse / contrôle |
| --- | --- | --- |
| Inventaire interne | MQTT `1044`, `params={"storage_media":"local","path":"/"}` | `result.error_code=0`, `result.file_list[]` avec `filename`, `size`, `create_time`, `type` ; réponse entière conservée au lieu d’un booléen |
| Télécharger / visualiser | HTTP `GET /download?file_name=<nom>&X-Token=<code LAN>` | Origine IPv4 privée fixe, aucun suivi de redirection ; refus HTTP ou page HTML/JSON signalé comme indisponible. Le code LAN n’est jamais affiché dans les logs |
| Envoyer | HTTP `PUT /upload`, tranches de 1 Mio, `X-Token`, `X-File-Name`, `X-File-MD5`, `Content-Range` | Chemin existant de FabCore conservé ; collision vérifiée sur toute la liste reçue, puis nom et taille relus après envoi. Aucun lancement à l’envoi |
| Lancer un fichier existant | MQTT `1020`, `storage_media="local"`, `filename=<nom natif>`, `config={delay_video:false,printer_check:true,print_layout:"A",bedlevel_force:false,slot_map:[]}` par défaut, association CANVAS individuelle facultative | Nom vérifié dans l’inventaire ; confirmation et bobine externe obligatoires dans ce jalon, pas de choix CANVAS implicite ; attente d’un état printing côté serveur |
| Pause / Stop | MQTT `1021` / `1022`, `params={}` | Résultats matériels positifs confirmés le 22 novembre ; session enregistrée conservée, pas de renvoi automatique |
| Chauffe / coupure | MQTT `1028`, un seul champ `extruder` OU `heater_bed` | Zéro pour couper ; validation de consigne par la télémétrie, déjà confirmée par Valentin |
| Éclairage | MQTT `1029`, `params={"power":0|1}` | Accusé `error_code: 0` insuffisant : `led.status` relu dans le rapport (jusqu’à 5 s), sinon résultat inconnu sans renvoi. **Recette matérielle à faire** |
| Ventilateurs | MQTT `1030`, un seul champ `fan`, `aux_fan` ou `box_fan`, valeur PWM 0–255 (pourcentage × 255 / 100) | Vitesse relue dans `fans.<canal>.speed` (0–255, tolérance d’un point de pourcentage), sinon inconnu sans renvoi ; confirmation requise pendant une fabrication. **Recette matérielle à faire** |

Le listing réutilise la session MQTT et les transactions corrélées du moniteur ; pas de second identifiant concurrent. Taille maximale des enveloppes bornée à 512 Kio ; affichage limité aux 300 entrées les plus récentes après filtrage. Aucun balayage spéculatif de numéros de méthodes. `1044` sans pagination est rapporté comme renvoyant tous les fichiers sur un firmware testé par la source ; cette implémentation n’invente pas de pagination distante non vérifiée.

`file_list` n’est pas une liste de copies FabCore. La réponse native est autoritaire : si elle échoue, FabCore signale une indisponibilité au lieu de montrer un faux stockage vide ou des fichiers supprimés. Une liste vide explicite reste vide. Les copies historiques sur disque ne sont pas supprimées par la migration, mais ne servent plus à prétendre qu’un fichier existe encore. Les fichiers ASCII G-code simples du stockage **local** sont couverts ; SD/USB et leurs valeurs `storage_media` ne sont pas généralisés sans recette. Étude MVP-09.4 (22 décembre 2026) : 1044 sur `local` est l’inventaire natif de la mémoire interne, préinstallés et fichiers envoyés hors FabCore compris. Aucune valeur `storage_media` pour la clé USB n’est confirmée par une source vérifiable : FabCore déclare la clé USB « non lue » (`unreadStorages`) au lieu d’essayer des valeurs à l’aveugle. Prochaine étape : relever sur la CC2, avec une clé branchée, la valeur que l’écran ou l’application du fabricant utilise, puis l’ajouter avec un test. Les créations nulles et tailles invalides restent inconnues.

La méthode 1046 et ses métadonnées sont documentées dans les sources, sans être requises pour ce correctif. Aucune suppression 1047, récupération distante 1057 ni reprise 1023 ajoutée. `1057` n’est pas un téléchargement du fichier vers FabCore.

### Preuves, firmware et prochaine recette

Sources primaires de développement : [elegoo-homeassistant, CC2_PROTOCOL.md](https://github.com/danielcherubini/elegoo-homeassistant/blob/main/docs/CC2_PROTOCOL.md), sections File List et Downloading a file ; [captures handslice](https://github.com/MrHaku81/handslice/blob/main/docs/networking-cc2.md) ; [transfert HTTP officiel](https://github.com/elegooofficial/elegoo-link/blob/main/src/lan/adapters/elegoo_fdm_cc2/elegoo_fdm_cc2_http_transfer.cpp). La liste est rapportée sur 02.01.00.00 et le téléchargement par nom nu sur 02.01.01.07. Ce sont des observations de ces projets, **pas une preuve sur le firmware personnel de Valentin**.

Correctif validé par tests simulés : réponse 1044 conservée, session unique, mauvais identifiant ignoré, refus explicite, chemins traversants rejetés, liste native mise à jour, téléchargement confiné et lancement d’un fichier non envoyé via FabCore. Aucun ordre de fabrication ni nouvel enregistrement MQTT matériel déclenché pour cette modification.

Après fusion/mise à jour : ouvrir Fichiers → Actualiser ; comparer avec l’écran, sélectionner une démo interne jamais envoyée par FabCore, essayer téléchargement/visualiseur si le firmware le permet, puis lancer un fichier adapté en confirmant la bobine externe. Si refus, conserver le code natif et le firmware exact. Ne pas annoncer les fonctions validées avant ce retour.

Code : [elegoo.mjs](../../poc/elegoo.mjs), [elegoo-files.mjs](../../poc/elegoo-files.mjs), [connectors.mjs](../../poc/connectors.mjs).

## Sources et portée

- [SDK Elegoo CC2](https://github.com/elegooofficial/elegoo-link/blob/main/src/lan/adapters/elegoo_fdm_cc2/elegoo_fdm_cc2_message_adapter.cpp), blob consulté `d543b8716d1bae84d07269f951b0ffbcdfa69fc6` : mapping actif et paramètres.
- [Firmware officiel CC2](https://github.com/elegooofficial/CentauriCarbon2), `elegoo/extras/pause_resume.cpp` : étapes internes PAUSE/CANCEL_PRINT, pas preuve complète de leur routage MQTT.
- [pycentauri](https://github.com/bjan/pycentauri/blob/main/docs/PROTOCOL.md) : essais 01.03.02.51 ; Pause/Stop CC2 explicitement non testés dans ce relevé, malgré leur présence au tableau.
- [elegoo-web](https://github.com/runnane/elegoo-web/blob/main/src/ui/controls.ts) : 1021, 1022 et urgence 1007 ; certains autres documents du dépôt sont incohérents, privilégier le code et recouper.
- [Documentation CC2 Home Assistant](https://github.com/danielcherubini/elegoo-homeassistant/blob/main/docs/CC2_PROTOCOL.md).
- [Firmware communautaire, changelog](https://github.com/Neme77/centauri-carbon-2-community/blob/develop/CHANGELOG.md) : urgence pendant commandes longues. Il s’agit d’un autre chemin d’exécution ; ce n’est pas la preuve de la cause du défaut 1022 sur le firmware stock.

## Implémentation TypeScript · migration CC2 du 22 novembre 2026

Proposée sur `mig/02-2-cc2`, non déployée : logique MQTT/identité/lecture ponctuelle et sessions dans `connectors/elegoo/src/monitor.ts` ; inventaire natif, téléchargement et lancement dans `files.ts`. Adaptateurs de compatibilité `poc/elegoo.mjs` et `poc/elegoo-files.mjs`, sans duplication du protocole. Chauffe/CANVAS et transfert segmenté restent des helpers communs injectés. CC1 et P2S non migrées par ce changement. Les commandes, paramètres, sources et acquis matériels ci-dessus restent la référence ; aucune nouvelle commande ou capacité firmware n’est déduite du typage.

154 tests automatisés passent, dont tests du module typé (identité, sessions isolées, corrélation 1044, refus et fermeture de RPC en attente) et recette simulée existante des fichiers internes/chauffes. Aucun ordre physique ni déploiement pendant le développement. Après mise à jour demandée : vérifier une session par CC2, températures/CANVAS, lecture des fichiers et téléchargement, puis Pause/Stop sur un essai supervisé.

## Migration CC1 et transfert commun · MIG-02.2.2

Proposée en revue le 22 novembre 2026, sans déploiement : `connectors/elegoo/src/cc1.ts` contient les requêtes SDCP et la découverte UDP M99999 ; `upload.ts` contient l’unique staging et transfert segmenté CC1/CC2. Les adaptateurs `poc/elegoo-cc1.mjs` et `poc/elegoo-files.mjs` conservent leurs exports. Ce déplacement termine la branche CC1 laissée en JavaScript par #103 ; les paramètres ci-dessus et les sources existantes restent inchangés.

| Échange CC1 | Valeur conservée | Résultat |
| --- | --- | --- |
| Découverte | UDP 3000, `M99999`, 2 s, réponse ≤ 8 Kio provenant de l’IP ciblée | Numéro MainboardID validé ; aucune identité inventée |
| Statut | WebSocket `/websocket`, Cmd 0, 4 s, trame ≤ 64 Kio | Topic lié au numéro de série ; fermeture et annulation de lecture |
| Pause / annulation / reprise | Cmd 129 / 130 / 131, 6 s | Topic + RequestID + Cmd ; Ack 0 accepté, autre entier refusé, absence/mauvais ACK inconnus sans renvoi |
| Transfert | POST HTTP 3030 `/uploadFile/upload`, tranches 1 Mio, 30 s par tranche | Multipart `Check`, `S-File-MD5`, `Offset`, `Uuid`, `TotalSize`, `File` ; `code="000000"` exigé |
| Lancement séparé | Cmd 128, `Filename`, `StartLayer=0`, `Calibration_switch=1`, `PrintPlatformType=0`, `Tlp_Switch=0`, `slot_map=[]` | Aucun démarrage lors de l’upload ; inventaire natif CC1 non ajouté |

Le staging commun reste borné à 512 Mio, vérifie taille et MD5 et supprime le temporaire même après erreur réseau ; CC2 garde son PUT avec jeton et Content-Range. Tests : `connectors/elegoo/test/cc1.test.ts`, tests POC SDCP/fichiers et inventaire CC2 inchangés. Recette CC1 après déploiement demandé : connexion/lecture, envoi sans démarrage puis lancement/pause/reprise/annulation sur essai supervisé ; aucune nouvelle validation physique revendiquée ici.

## Éclairage et ventilateurs CC2 · ajout du 23 novembre 2026

Jusqu’ici la session ne conservait que `machine_status`, `extruder`, `heater_bed` et `print_status` : `led` et `fans` du rapport 1002/6000 étaient ignorés, d’où « Équipement absent ou non communiqué ». La vitesse des ventilateurs est en **PWM 0–255** (et non en pourcentage), avec `rpm` éventuel ; cinq canaux : `fan` (pièce), `aux_fan`, `box_fan` (caisson), `heater_fan` (tête) et `controller_fan` (électronique). Les mises à jour partielles par canal sont fusionnées.

Commandes ajoutées, au repos (status 1) ou en fabrication (status 2) uniquement, comme la chauffe : `1029 {"power": 0|1}` et `1030 {"<canal>": 0-255}` pour `fan`, `aux_fan`, `box_fan`. Un seul champ par commande, QoS 0 sans rétention, aucun renvoi ; succès seulement quand l’état relu correspond. **Deux secondes minimum** entre deux contrôles d’une CC2 : au-delà de trois requêtes rapprochées, le broker cesse de répondre pendant environ cinq secondes.

Sources : notes de protocole [pycentauri](https://github.com/bjan/pycentauri) (méthodes vérifiées sur matériel et captures OrcaSlicer, limite de débit), [elegoo-web](https://github.com/runnane/elegoo-web) (`1029 {power}`, `1030` en 0–255) et adaptateur CC2 du SDK officiel [elegoo-link](https://github.com/ELEGOO-3D/elegoo-link) (correspondance `model→fan`, `aux→aux_fan`, `chamber→box_fan`, lecture `led.status`, `fans.*.speed/rpm`). Dans ce SDK, 1029 et 1030 sont commentées dans la table active, comme 1028 avant sa validation : **à confirmer sur les deux CC2 et à noter avec la version exacte du firmware** (pycentauri signale des méthodes muettes sur 01.03.02.51).

## Origine, déplacements et terminal CC2 · ajout du 23 novembre 2026

- **Mise à l’origine** : `1026 {"homed_axes": "xyz"}` (le firmware met toujours les trois axes à l’origine). Au repos uniquement (status 1), confirmation demandée par l’interface. Réponse attendue jusqu’à 50 s (le firmware répond en fin de mouvement), puis succès seulement si `tool_head.homed_axes` (ou `toolhead` selon le firmware) contient `x`, `y` et `z`.
- **Déplacements** : `1027 {"axes": "x"|"y"|"z", "distance": ±0.1|1|10}`, format du SDK officiel et d’elegoo-web. pycentauri documente `{"axis","step"}` et obtient `1003` : probablement un mauvais format, non retenu. Au repos, axes à l’origine, un déplacement à la fois ; réponse attendue jusqu’à 25 s ; succès seulement si `gcode_move.<axe>` (ou l’ancien `gcode_move_inf`) relu vaut la cible à 0,05 mm près, sinon inconnu sans renvoi. Limites : 0 à 256 mm, jamais au-delà d’une position déjà relue (la tête se gare à Y ≈ 264 hors volume) ; le firmware garde ses propres butées.
- **Terminal G-code** : impossible avec le firmware d’origine. Le SDK officiel énumère toutes les méthodes LAN (impression, origine, déplacement, température, vitesse, ventilateurs, fichiers, CANVAS) sans aucune méthode G-code ; pycentauri et elegoo-web non plus. L’accès G-code passe par SSH et un firmware communautaire, exclus par le contrat des connecteurs. L’onglet Console reste visible, grisé, avec cette explication.
- **Mode de vitesse** : `1031 {"mode": 0-3}` (0 silencieux, 1 équilibré, 2 sport, 3 ludicrous), relu dans `gcode_move.speed_mode`. En impression uniquement (status 2) : au repos la méthode répond `1010`. Confirmation de l’opérateur, succès seulement si le mode relu correspond, sinon inconnu sans renvoi. Le firmware remet « équilibré » au début de chaque changement de filament CANVAS (pycentauri) : FabCore ne réapplique jamais le mode automatiquement. **Recette matérielle à faire**.
- Non exposée à ce jour : reprise `1023` (commentée dans le SDK, jamais éprouvée en pause).

## Contrôles CC1 par SDCP · ajout du 23 novembre 2026

Cmd `403`, une seule clé par commande, formes exactes publiées par pycentauri (une forme inattendue peut faire planter le démon `app`) : `{"TempTargetNozzle": n}`, `{"TempTargetHotbed": n}`, `{"LightStatus": {"SecondLight": 0|1}}`, `{"TargetFanSpeed": {"ModelFan"|"AuxiliaryFan"|"BoxFan": 0-100}}`. Autorisé quand `PrintInfo.Status` vaut 0, 6, 8, 9 ou 13 ; plafonds 260 °C buse, 100 °C plateau. Succès seulement quand l’état relu (`TempTargetNozzle`, `LightStatus`, `CurrentFanSpeed`) correspond : une relecture par seconde, six au plus, chacune sur une connexion SDCP ; deux secondes minimum entre deux contrôles. Origine et déplacements (Cmd 401/402) non retenus. **Recette matérielle à faire**.

## Diagnostic caméra après mise à jour firmware

La caméra CC2 reste un flux HTTP MJPEG local sur le port 8080, chemin `/video`. Le contrôle du type MIME accepte les paramètres supplémentaires d’un en-tête MJPEG valide (par exemple `charset=utf-8` avant ou après `boundary`) et transmet un en-tête normalisé au relais. La frontière doit toujours être présente, bornée et validée ; une page HTML/JSON ou une redirection n’est pas relayée comme vidéo. Aucun endpoint de remplacement ni code LAN ajouté à la caméra sans preuve constructeur.

Les refus de la réponse caméra sont maintenant distingués dans le journal machine :

| Détails | Interprétation |
| --- | --- |
| `phase=opening`, `causeCode=ECONNREFUSED` ou `ETIMEDOUT` | Échec de connexion, sans réponse HTTP qualifiée |
| `phase=http-response`, `status=401/403/404/503`, `outcome=camera-http-status` | Réponse HTTP reçue mais refusée ; aucun suivi de redirection |
| `phase=http-response`, `status=200`, `outcome=camera-content-type` | En-tête absent, incompatible ou frontière invalide |
| `phase=reading`, `causeCode=ECONNRESET` | Connexion interrompue pendant la lecture du flux |

`beforeFirstFrame` distingue l’échec avant toute image d’une interruption après réception. Les corps de réponse, les en-têtes bruts, les URL de redirection et les messages d’exception ne sont pas ajoutés aux journaux. Les identifiants de requête restent conservés.

Recette en lecture seule : relever la version FabCore installée et le firmware exact de chaque CC2, ouvrir un aperçu caméra, puis consulter l’événement `interrupted` corrélé dans le journal machine. Comparer les phases et codes entre les deux machines. Pour les fichiers, utiliser les événements `files.download` existants (`phase=fetch` avec cause réseau ou `phase=http-response` avec statut HTTP). Aucun changement d’adresse, de token ou de firmware n’est justifié par le seul message générique « flux interrompu ».

Ce correctif couvre un rejet reproductible d’en-têtes MJPEG valides et complète le diagnostic. Il ne prouve pas que le firmware de la CC2 CANVAS en panne produit cet en-tête ; la validation sur matériel et les logs serveur actuels restent nécessaires.
