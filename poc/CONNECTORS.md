# Ajouter un connecteur FabCore

Pour démarrer : [guide pas à pas](../docs/ADD-CONNECTOR.md), [connecteur d’exemple simulé](../connectors/example/src/index.ts) et [matrice de compatibilité](../docs/COMPATIBILITY.md). Ce fichier reste la référence détaillée du contrat.

Références par fabricant et modèle : [dossier des protocoles](../docs/protocols/README.md), dont la [recherche Bambu Cloud](../docs/protocols/BAMBU-CLOUD.md).

Ajouter une définition dans [le registre](connectors.mjs). Le registre sert les métadonnées publiques au navigateur, puis charge l’adaptateur réseau au premier accès à une machine de ce type.

- `model` et `form` déterminent le nom et le formulaire. Pour une API HTTP locale, réutiliser `httpConnector`.
- `configure(data, existing)` valide l’adresse et les identifiants. Le résultat est enregistré par FabCore.
- `load(options)` renvoie au minimum `read(machine)` et `probe(machine, options)`. Mettre l’import du protocole dans cette fonction.
- `read` renvoie `status`, `issue`, `nozzle`, `bed`, `progress` en pourcentage et `file`. Les valeurs inconnues sont représentées par `null` pour les températures et par une chaîne vide pour le fichier. Le serveur filtre les identifiants privés.
- `probe` renvoie `{ ok, issue }`. Un connecteur qui doit vérifier l’identité avant enregistrement déclare `verify` et peut renvoyer un numéro de série ou une empreinte.
- Déclarer les fonctions réellement disponibles dans les métadonnées. Un connecteur peut fournir `camera`, `command`, `gcode`, `forget` et `close` selon ses besoins. La métadonnée `terminal` active le terminal G-code : `gcode(machine, script)` renvoie `{ outcome: 'executed' | 'accepted', responses }` ou `{ outcome: 'rejected', message }`, et lève une erreur si le résultat est inconnu. La métadonnée `files` active le panneau de fichiers : le connecteur fournit alors `files` avec `list(machine)`, `download(machine, path, signal)`, `upload(machine, name, flux, taille)` et `start(machine, path)`. Pour le suivi en direct, `read` renvoie `filePath` et `filePosition` (en octets) pendant une impression. Les connecteurs avec `live` fournissent leur propre date de mise à jour. Durées (MVP-06.1) : pendant une fabrication, `read` peut ajouter `elapsedSeconds` (écoulé selon la machine) et `remainingSeconds` (restant calculé par la machine), en secondes, construits par `jobDurations` du SDK (valeurs non numériques, négatives ou au-delà de 30 jours ignorées) ; aucun connecteur n’invente une durée que sa machine ne donne pas.

Contrat typé (MIG-02) : chaque définition doit produire un manifeste valide (`connectorManifest` dans `src/application/connectors.ts`) ; `src/application/connectors.test.ts` échoue sinon. Les lectures sont normalisées vers le domaine : statut inconnu → `unknown`, fichier vide ou progression hors ligne → `null`, `issue` sous forme de code. Une commande vaut au mieux `accepted` ; la confirmation vient de la supervision.

Utiliser des tests de réponses simulées et vérifier le parcours d’ajout dans FabCore. [PrusaLink](prusalink.mjs) illustre un adaptateur HTTP avec des capacités explicites.

`files.list` renvoie l’inventaire natif complet des supports lus, fichiers préinstallés ou envoyés sans FabCore compris, avec `{ path, size, modified, storage }`. Une lecture qui échoue lève une erreur (« Lecture des fichiers impossible ») ; elle ne renvoie jamais une liste vide ni d’anciennes copies à la place. `GET /api/machines/{id}/files` garde les 300 fichiers les plus récents et renvoie `limit` et `truncated`. Le visualiseur n’est proposé que pour les familles `fdm` et `laser` et les formats dont FabCore a le lecteur (MVP-09.5) : une nouvelle famille (résine, CNC…) déclare sa `fileFamily`, ses formats et sa méthode de lancement, sans hériter de la visualisation ni du lancement G-code.

`files.download` fournit le contenu pour la prévisualisation. Lorsqu’un connecteur transforme un conteneur (extraction du G-code d’un 3MF), il doit aussi fournir `downloadOriginal(machine, path, signal)` pour restituer ses octets originaux au téléchargement et au transfert. Sans cette méthode, le contenu de `download` est utilisé tel quel. Un transfert appelle uniquement `upload` ; le lancement reste une action séparée et confirmée via `start`. Le chemin retourné par `upload` est la cible réelle du lancement, pas nécessairement le nom envoyé.

### Fichiers et commandes de production

`commandActions` énumère les commandes réellement implémentées (`pause`, `resume`, `stop`, `emergencyStop` si prouvé et, pour un projet déjà préparé sur la M2, `start`). La route serveur vérifie cette liste, les droits administrateur, l’état de la machine et la confirmation d’un arrêt ou lancement. `stop` annule la fabrication ; ce n’est pas un arrêt d’urgence matériel. Une réponse perdue reste non confirmée, sans rejeu automatique.

`emergencyStop(machine)` est une méthode distincte de `command` qui renvoie `{ outcome: 'accepted' | 'rejected' | 'unknown', nativeCode? }`. Seul Moonraker la fournit actuellement. La route suit ensuite le retour natif `webhooks.state=shutdown` pour `confirmed` (logiciel uniquement), sans inférer une coupure de chauffe. Verrou et clé de débit séparés des opérations ordinaires : un Stop ou transfert bloqué n’empêche pas l’urgence, et sa fin ne libère pas leur verrou. Pendant une urgence, les nouvelles écritures ordinaires sont refusées. Aucun rejeu, aucun G-code de repli, aucune escalade de Stop. Les autres connecteurs affichent leur indisponibilité. Matrice et limites : [urgence](../docs/protocols/EMERGENCY-STOP.md).

Les commandes Bambu et CC2 utilisent la session MQTT existante, avec identifiants de transaction et sans mise en file hors connexion. La CC2 n’expose pas de reprise : elegoo-link laisse la correspondance 1023 commentée, sans implémentation utilisable. Ne pas la déclarer fonctionnelle sur cette seule base.

La CC2 interroge son inventaire interne. Pour la CC1, les fichiers accessibles ici sont les copies des fichiers transférés avec succès par FabCore, conservées dans le dossier de données et isolées par identité machine. Le SDK CC1 ne fournit pas de liste locale complète utilisable : `retainedOnly` l’indique au navigateur. Les copies ne prouvent pas que le stockage de la machine n’a pas été modifié par un autre logiciel. Bambu utilise FTPS implicite et PrusaLink son API v1. Un `projects` Bambu accepte les `.3mf` tranchés à un seul plateau ; le visualiseur extrait le G-code sans extraire de chemins sur disque (CRC et tailles vérifiés, 128 Mo décompressés maximum). Les archives non tranchées, multi-plateaux ou BGCODE ne sont pas prises en charge. La CC2 permet une [association CANVAS individuelle](../docs/protocols/ELEGOO-LAN.md#association-canvas-expérimentale). Sans association, la CC2 choisit la source. Vérifier physiquement la bobine, notamment en lot. Un lancement individuel de 3MF P2S peut utiliser une [association AMS manuelle](../docs/protocols/BAMBU-LAN.md#association-ams-expérimentale). Aucun choix automatique AMS/CANVAS.

La M2 dispose d’un visualiseur G-code local et de commandes sur le projet déjà préparé dans la machine. Le transfert natif M2 (projet `xf`, configuration et tâche) reste non implémenté : ne pas réutiliser le transfert G-code générique d’un autre modèle xTool. Pour JS002, les commandes de fabrication vont à `POST /v1/project/device/control` avec `params.action=START|PAUSE|RESUME|CANCEL`. `/v1/processing/state?action=stop` concerne le cadrage, pas l’annulation d’une fabrication.

## Contrat interne v1

MVP-05.2 versionne le manifeste interne indépendamment des paquets npm. Le serveur valide les déclarations au démarrage, sans charger les clients réseau. Le catalogue administrateur conserve ses cinq champs publics. Une capacité décrit une fonction implémentée. Sa disponibilité dépend ensuite du modèle, des droits, de l’état et de la configuration de la machine.

| Champ | Garantie |
| --- | --- |
| `profile` | Constructeur, protocole, mode d’authentification sans identifiant ni secret, limites et niveau de preuve. Le modèle reste dans `model`. |
| `profile.discovery` | `lan` si le scan possède un détecteur, `manual` pour l’ajout manuel seul (PrusaLink et Creality OS). Une détection ne valide ni l’identité ni les capacités. |
| `state` et `events` | Lecture par `read`, sonde par `probe`. Le serveur publie `machine.telemetry` sur changement via [la supervision](../src/application/fleet-events.ts). Aucune obligation de flux natif du fabricant. |
| `capabilities.camera` | Présence de la méthode de flux. Une caméra déclarée peut être injoignable indépendamment de l’impression. |
| `capabilities.files` | Liste, téléchargement et transfert. `retainedOnly` limite la liste aux copies conservées. Les projets exigent aussi le téléchargement de l’original. |
| `capabilities.storages` et `unreadStorages` | Inventaire MVP-09.4. `storages` : supports dont `files.list` lit le contenu (`internal`, `sd`, `usb`, `cache`, `machine` si le support exact est inconnu), ou `['fabcore']` seul avec `retainedOnly`. `unreadStorages` : supports présents sur la machine mais non lus, affichés comme tels. Sans `files`, `storages` est vide et `unreadStorages` vaut `['machine']` : l’interface affiche « Inventaire indisponible ». Chaque entrée de `files.list` porte `storage`, choisi parmi `storages` ; `fabcore` est réservé aux copies gardées par FabCore. Le manifeste est refusé si ces règles ne sont pas tenues. |
| `profile.fileStart` | Lancement explicite par `files.start` pour un fichier. Impossible sans fichiers. Un transfert seul ne lance rien. |
| `capabilities.commandActions` | Liste fermée des actions autorisées. `start` vise un projet déjà préparé (M2). `pause`, `resume`, `stop` (annulation) et `emergencyStop` sont indépendantes. La CC2 exclut `resume`. |
| `capabilities.controls` et `terminal` | Contrôles manuels par `control.read` et `control.execute`, terminal par `gcode`. |

Le profil distingue `experimental` (simulation ou preuve insuffisante), `partial` (certaines fonctions observées), `validated` (recette matérielle documentée) et `unsupported`. Une déclaration `validated` avec `validatedFirmware` vide est rejetée. Reporter chaque preuve dans la [matrice](../docs/COMPATIBILITY.md) avant de renseigner la version. Les acquis du POC ne suffisent pas à valider un firmware du MVP.

### Contrôles communs

Le test `assertConnectorMethods` charge chaque adaptateur enregistré sans appeler de machine, compare ses méthodes aux déclarations, puis contrôle la réutilisation et la fermeture du registre. Les essais de transport et de comportement restent propres aux bancs de simulation et à la recette matérielle.

Le manifeste et le cycle de vie typés sont définis dans [le domaine](../src/domain/connector.ts). Le manifeste fixe les capacités, les actions disponibles et la cadence de lecture. L’adaptateur de registre valide ce manifeste, normalise la télémétrie et distingue une commande acceptée, refusée ou d’issue inconnue. Les ports injectés du [workspace privé](../packages/connector-sdk/src/index.ts) découplent le transport du stockage. Leur version actuelle suit les versions de FabCore. Toute modification de contrat doit mettre à jour ensemble ses types, les adaptateurs, les tests et, si elle touche une route publique, OpenAPI.

Pour un nouveau modèle, partir d’un adaptateur de même transport. La [suite de conformité](../src/application/connector-conformance.ts) (`connectorConformance`) vérifie automatiquement les cas suivants à partir de la définition et d’un banc simulé ; [son application au connecteur d’exemple](../src/application/connector-conformance.test.ts) sert de modèle. Ajouter les scénarios spécifiques au protocole sous `connectors/<fabricant>/test/`.

| Cas | Résultat attendu |
| --- | --- |
| Capacités et lecture | Le manifeste valide reflète les actions disponibles. Les données manquantes restent inconnues et les diagnostics se limitent aux codes et métadonnées autorisés. |
| Identité et cycle de vie | Deux machines restent isolées. Modifier ou oublier une machine invalide son ancienne session. Fermer le registre empêche une réouverture tardive. |
| Commande | Une action non déclarée est refusée avant le transport. Une réponse perdue produit une issue inconnue et aucun rejeu. |
| Fichiers et caméra, si disponibles | Le contenu et les noms restent confinés à la machine. L’annulation libère les flux et les secrets restent hors du journal. |

Avec les dépendances installées, exécuter `node --test src/application/connector-conformance*.test.ts src/application/connectors.test.ts src/domain/contracts.test.ts` ainsi que les tests du fabricant. Reporter ensuite les résultats par modèle et firmware dans la [fiche de recette MVP](../docs/MVP-RECETTE.md), en distinguant les preuves simulées des essais physiques.

## Règles de protocole

Règles tirées des essais sur le matériel :

- Avant une intégration incertaine, consulter la documentation du constructeur et les projets de référence ci-dessous.
- Community se connecte aux machines exclusivement en LAN, avec le mode Développeur si requis. Aucun compte ni jeton cloud constructeur.
- Pour Pro, aucun développement cloud constructeur sans [partenariat et validation explicite de l’API tierce](../docs/PRODUCT.md#community-et-professionnel) par le fabricant concerné. Sans accord, rester en LAN.
- Maintenir une session persistante lorsque le protocole le prévoit. Éviter les authentifications répétées, la multiplication des clients MQTT et les reconnexions qui provoquent des bips.
- Gérer reconnexions et délais sans jamais rejouer automatiquement une commande de fabrication.
- Utiliser l’identité et le numéro de série réellement renvoyés par la machine. Les afficher en lecture seule dans le formulaire, ou indiquer une valeur indisponible quand le protocole ne la fournit pas.
- Distinguer une réponse de découverte, une connexion authentifiée et une supervision opérationnelle.
- Après un test de connexion réussi, permettre l’ajout sans provoquer de conflit de session.
- Une machine déjà ajoutée reste détectable avec la mention correspondante. Une machine supprimée doit pouvoir être redécouverte.
- Prévoir l’appairage matériel lorsqu’il est requis, et conserver les jetons uniquement côté serveur.

Références :

- Elegoo : [elegooofficial/elegoo-link](https://github.com/elegooofficial/elegoo-link)
- Bambu Lab : [Doridian/OpenBambuAPI](https://github.com/Doridian/OpenBambuAPI)
- xTool : [thecodingdad/ha-xtool](https://github.com/thecodingdad/ha-xtool) et sa [description du protocole](https://github.com/thecodingdad/ha-xtool/blob/main/docs/PROTOCOL.md)

## Contrôles manuels

La métadonnée `controls` active le panneau. Le registre charge `control.read(machine)` et `control.execute(machine, command, snapshot)` depuis `manual-controls.mjs`. Les listes `lights`, `heaters`, `fans` et `motion` décrivent les équipements disponibles ; `writable` distingue les retours seuls. `validateControl` autorise uniquement les actions et valeurs présentes/bornées dans le dernier état relu côté serveur. `execute` renvoie `executed`, `accepted`, `confirmed` ou `rejected` ; une perte de réponse reste inconnue. Les commandes ne doivent pas créer une nouvelle session MQTT, être mises en file hors ligne ou être rejouées. Bambu utilise `system` pour `ledctrl`, `print` pour le G-code, avec corrélation par canal et séquence. Une chauffe Bambu ne renvoie `confirmed` qu’après lecture de la consigne demandée (cinq secondes maximum, lecture du cache de supervision, aucun rejeu). Sinon `heater-unconfirmed` distingue un accusé sans consigne confirmée. Les températures compactes des firmwares récents sont prises en compte : valeur courante sur les 16 bits bas, consigne sur les 16 bits hauts. Référence : [ha-bambulab, températures et commandes](https://github.com/greghesp/ha-bambulab/blob/main/custom_components/bambu_lab/pybambu/models.py).

### Humidité des modules filament

Chaque module normalisé peut fournir `humidity` : pourcentage réel numérique entre 0 et 100, ou `null`/absent. Le rendu de la fiche est commun aux marques. Bambu lit exclusivement `ams.ams[].humidity_raw` ; le champ `humidity` du protocole est un indice 1–5, pas un pourcentage. Référence : [ha-bambulab, modèles AMS](https://github.com/greghesp/ha-bambulab/blob/main/custom_components/bambu_lab/pybambu/models.py). Pas de conversion d’indice ou de moyenne artificielle entre modules/zones.

### Chauffe, éclairage et ventilateurs CC2

`elegoo` désigne la CC2. Le registre transmet `request` du moniteur à `createManualControls`, qui envoie `1028` avec uniquement `{extruder: value}` ou `{heater_bed: value}`. Les chauffages sont réglables pour les états natifs 1 (idle) et 2 (printing, incluant pause), avec plafonds 260/100 °C. Éclairage (`1029 {power}`) et ventilateurs pièce, auxiliaire et caisson (`1030`, un seul champ, PWM 0–255) suivent les mêmes états et la même règle : succès seulement quand le rapport relu correspond, sinon `command-unconfirmed` sans renvoi ; ventilateurs tête et électronique en lecture seule. Origine `1026 {homed_axes:"xyz"}` au repos et déplacements `1027 {axes, distance}` après origine, bornés et confirmés par la position relue (délais RPC 50 s et 25 s). Deux secondes minimum entre deux contrôles CC2. Aucun terminal : pas de méthode G-code dans l’API LAN d’origine. La méthode est documentée dans [pycentauri](https://github.com/bjan/pycentauri/blob/main/docs/PROTOCOL.md#centauri-carbon-2-cc2-protocol-notes) et utilisée par [elegoo-web](https://github.com/runnane/elegoo-web/blob/main/src/ui/controls.ts), en complément du constructeur de paramètres de `elegoo-link` ; elle n’est pas déduite du seul mapping commenté.

`error_code: 0` est un accusé, pas une mesure : l’exécuteur exige aussi la cible remontée par la supervision (jusqu’à cinq secondes). Refus et résultat inconnu restent distincts ; aucun rejeu. `controlState` ne renvoie pas les anciennes consignes après fermeture ou après 30 secondes sans rapport. L’intégration ne nécessite ni firmware communautaire ni console SSH. Recette sur le firmware matériel installé requise avant de déclarer cette chauffe validée.

## Longer Ray5 Wi-Fi

[Recherche et recette](../docs/protocols/LONGER-RAY5-LAN.md). Les contrôles TCP partagent le moniteur ; le registre conserve un `control` natif au lieu de le remplacer par le contrôleur HTTP générique. ACK séquentiels, résultats inconnus sans rejeu, état frais pour Pause/Reprise/Reset. Lecture `$$` limitée aux champs utiles ; aucune modification de configuration. Console G-code (MVP-06.4, TCP seulement) : `gcode` envoie une ligne GRBL au repos ou en alarme, rend les lignes reçues avant `ok` (`executed`) ou `error:N` (`rejected`) ; refuse sans rien envoyer M3/M4, `$n=`, `$N…=`, `$RST`, `$I=` et les caractères temps réel `? ! ~` ; perte après envoi = résultat inconnu, sans rejeu. Démarrage de fichier uniquement sur la machine. Les contrôles restent réservés à l’administrateur avec présence opérateur explicite pour l’impulsion. Le mode ESP3D reste sans contrôle manuel tant que ses acquittements ne sont pas qualifiés.

`fileFamily` distingue laser/FDM et est vérifié pour les transferts côté serveur et navigateur. Ray5 utilise ses chemins `.gc/.nc` confinés, `/upload` SD et `/SD` pour les originaux ; pas `/files` (flash) ni ESP221 (lignes reformattées). Les lectures du connecteur peuvent être asynchrones après instrumentation : l’adaptateur fichiers attend leur résultat. Un upload compare les octets relus, ne lance jamais le fichier et ne remplace pas intentionnellement un nom existant.

## Mise à jour CC2 / P2S du 22 novembre 2026

CC2 : inventaire interne MQTT 1044 sur la session existante, résultat natif conservé ; `retainedOnly` retiré pour cette famille seulement. HTTP `/download` confiné au nom local et au serveur configuré ; lancement 1020 vérifié contre la liste native. Les anciennes copies sur disque restent présentes mais ne constituent pas un inventaire. CC1 reste en copies FabCore. Voir [les paramètres et les sources](../docs/protocols/ELEGOO-LAN.md).

P2S : le motif constructeur `mqtt message verify failed` devient `bambu-authorization`, distinct des refus génériques et des résultats inconnus, pour commande, chauffe et lancement. Aucun rejeu ni changement automatique de mode. [Diagnostic et prérequis développeur](../docs/protocols/BAMBU-LAN.md).

## Migration CC2 TypeScript · MIG-02.2.1

Session et sondes : `connectors/elegoo/src/monitor.ts` ; fichiers natifs : `connectors/elegoo/src/files.ts`. `poc/elegoo.mjs` ne porte plus le protocole : il injecte les projections communes et réexporte les fonctions existantes. `poc/elegoo-files.mjs` compose le transfert segmenté partagé et conserve la branche CC1. Pas de deuxième client ni d’implémentation CC2 parallèle. Les ports internes initiaux du SDK n’importent aucune couche du cœur ; helpers encore partagés injectés par composition.

Topics, identifiant déterministe, méthodes 1002/2005/1044/1020/1021/1022/1028, limites de tailles, délais, jeton HTTP, absence de reprise et absence de rejeu inchangés. Le serveur POC utilise les adaptateurs ; la migration des routes vers le nouveau registre relève de MIG-03. Le SDK public et les manifestes autonomes ne sont pas déclarés terminés. Référence protocole et limites : [Elegoo LAN](../docs/protocols/ELEGOO-LAN.md).

## Migration P2S LAN TypeScript · MIG-02.2.1

Session MQTT/TLS, corrélation des accusés et sondes : `connectors/bambu/src/monitor.ts` ; fichiers FTPS implicites (racine et `cache/`), téléchargement, envoi et lancement `gcode_file`/`project_file` : `connectors/bambu/src/files.ts`. `poc/bambu.mjs` et `poc/bambu-files.mjs` injectent le certificat `poc/certs/bambu-p2s.pem` (partagé avec la caméra et la découverte), la projection des contrôles et des AMS, puis réexportent les fonctions existantes. Topics, identifiants, QoS 0 sans rétention, délais (8 s rapport, 6 s accusé, 60 s fraîcheur, 14 s sonde), refus `bambu-authorization`, absence de mapping AMS et absence de rejeu inchangés. Caméra, découverte et pilote cloud Bambu ne sont pas migrés ici.

## Migration Moonraker TypeScript · MIG-02.2.2

`connectors/moonraker/src/index.ts` est l’unique implémentation de la lecture, des commandes, des fichiers et du terminal. `poc/moonraker.mjs` injecte le décodage JSON borné, la validation d’origine et les helpers de chemin/multipart ; il conserve ses exports utilitaires pour les appelants existants. Le module typé n’importe ni le POC ni le cœur, seulement les ports/types SDK et ses types locaux. Le serveur, la découverte et le registre gardent leurs contrats existants.

Adresses par origine complète (IP + port), clés API, endpoints, délais et `redirect:error` conservés. Envoi multipart vers `gcodes` sans lancement ; lancement explicite avec chemin retourné. Erreur HTTP 4xx de commande = refus ; 5xx, réponse perdue ou résultat inattendu = inconnu, sans rejeu. Terminal : succès `/printer/gcode/script` = exécuté ; une erreur de lecture ultérieure du journal ne rejoue pas le script. Contrôles partagés, SDK public et manifestes autonomes ne sont pas migrés par ce déplacement. [Commandes, sources et recette](../docs/protocols/HTTP-LAN.md).

## Migration OctoPrint et PrusaLink TypeScript · MIG-02.2.2

`connectors/octoprint/src/index.ts` et `connectors/prusalink/src/index.ts` sont les uniques implémentations de la lecture, des commandes, des fichiers et, pour OctoPrint, du terminal. `poc/octoprint.mjs` et `poc/prusalink.mjs` injectent le décodage JSON borné, la validation d'origine et les helpers de chemin/multipart, et conservent leurs exports. Endpoints, délais, `redirect:error`, intervalle 5 s, tolérances de sonde du registre et absence de rejeu inchangés ; aucune capacité ajoutée. Terminal OctoPrint : `accepted` (mise en file), jamais `executed`.

## Migration CC1, xTool M2 et Ray5 · MIG-02.2.2

Les points d’entrée POC restent compatibles mais composent les protocoles typés :

| Famille | Implémentation canonique | Limites conservées |
| --- | --- | --- |
| CC1 | `connectors/elegoo/src/cc1.ts` ; transfert partagé CC1/CC2 dans `upload.ts` | Lecture SDCP ponctuelle ; copies FabCore seulement ; ACK corrélé, aucun rejeu |
| xTool M2 | `connectors/xtool/src/monitor.ts`, `camera.ts`, `media.ts`, `discovery.ts` | Session/appairage et canaux authentifiés conservés ; transfert natif de projet non implémenté |
| Longer Ray5 | `connectors/longer/src/monitor.ts`, `files.ts` | Même session TCP pour les contrôles ; ESP3D sans contrôles manuels ; originaux SD relus pour vérifier l’envoi |

Les projections partagées, validation IPv4, transport WebSocket et observation d’images sont injectés par composition ; les modules typés n’importent ni le POC ni le cœur. Le pilote Bambu Cloud, migré à cette étape, a été retiré le 14 décembre 2026. Une migration de types ne vaut pas recette matérielle et ne clôt pas les vérifications transversales MIG-02.2.3.

## Cycle de vie des sessions · MIG-02.2.3

- **Une session par machine**, indexée par identifiant ; `forget(id)` ne ferme que celle-ci. Aucune commande ni rapport ne traverse d'une machine à l'autre.
- **Fermeture** : `close()` rejette les commandes en attente en `command-unconfirmed`, ferme les clients et interdit toute réouverture ; un appel tardif (`read`, `command`, `send`, `probe`) répond hors ligne ou échoue sans créer de connexion.
- **Reconnexion** : l'état repart de `connecting` sans valeur de la session précédente ; une commande en attente n'est jamais republiée ; aucune commande sans rapport frais.
- **Supervision** : le serveur lit par `registry.read(kind, machine)`, qui refuse une machine supprimée ou remplacée pendant le chargement du connecteur (`machine-removed`) pour ne jamais rouvrir une session avec une configuration périmée.

Tout nouveau connecteur à session persistante doit fournir les mêmes tests (voir `connectors/bambu/test/lifecycle.test.ts`).

## Couverture LAN des imprimantes 3D · audit du 23 novembre 2026

L’onglet Console est toujours affiché ; grisé avec la raison quand la connexion ne permet pas le G-code. « Recette à faire » : implémenté et testé hors matériel, à valider sur la machine.

| Connecteur | Caméra | Commandes | Fichiers | Chauffe | Éclairage / ventilateurs | Origine / déplacements | Terminal |
| --- | --- | --- | --- | --- | --- | --- | --- |
| [Anycubic · Kobra S1 · Rinkhals](../docs/protocols/ANYCUBIC-LAN.md) | MJPEG même hôte | Pause, reprise, annulation | G-code Moonraker | Non | Non | Non | Non |
| Klipper (Moonraker) | Oui : flux MJPEG déclaré dans `/server/webcams/list`, même hôte | Pause, reprise, arrêt | Natifs | Oui | Oui (LED, `fan`, `fan_generic`) | Oui | Oui, réponses relues |
| OctoPrint | Oui · caméra par défaut de `/api/settings` ou `webcam.streamUrl`, MJPEG sur le même hôte | Pause, reprise, arrêt | Locaux | Oui | Ventilateur possible par M106, à ajouter | Oui (limites par le firmware) | Oui, mise en file seulement |
| [Creality OS](../docs/protocols/CREALITY-LAN.md) | MJPEG même hôte, port 8080 | Pause, reprise et annulation confirmées par état | Non | Non | Non | Non | Non |
| [QIDI Tech · Plus4](../docs/protocols/QIDI-LAN.md) | MJPEG même hôte | Pause, reprise, annulation | G-code Moonraker | Non | Non | Non | Non |
| PrusaLink | Non : l’API locale ne sert que des instantanés (PrusaLink sur Raspberry Pi) ; les caméras des imprimantes Buddy publient vers Prusa Connect | Pause, reprise, arrêt par identifiant | Natifs, texte et binaire Prusa | Non exposée par l’API | Non exposés par l’API | Non exposés par l’API | Non : pas d’envoi G-code |
| [Flashforge · Adventurer 5M / 5M Pro](../docs/protocols/FLASHFORGE-LAN.md) | MJPEG même hôte | Pause, reprise, annulation | Non | Non | Non | Non | Non |
| Bambu Lab P2S (LAN) | Oui | Pause, reprise, arrêt | FTPS | Oui | Oui | Oui par `gcode_line` (mode développeur) : origine G28 depuis FabCore exigée avant tout déplacement, issue « acceptée » (aucune position relue) | Oui par `gcode_line`, issue « acceptée », sans réponse renvoyée ; oublie l’origine FabCore |
| Elegoo CC2 | Oui | Pause, arrêt (reprise 1023 non éprouvée) | Natifs | Oui | Oui (pièce, auxiliaire, caisson) ; mode de vitesse 1031 en impression | Oui (recette à faire) | Non : aucune méthode G-code |
| [Sovol · SV08](../docs/protocols/SOVOL-LAN.md) | MJPEG même hôte | Pause, reprise, annulation | G-code Moonraker | Non | Non | Non | Non |
| Elegoo CC1 (SDCP) | Oui | Pause, reprise, arrêt | Copies FabCore | Oui par Cmd 403 (recette à faire) | Oui par Cmd 403, formes pycentauri (recette à faire) | Cmd 401/402 : sondage risqué (plantage du démon `app`), non retenu | Non : pas de G-code SDCP |
| Longer Ray5 (GRBL) | Non | Pause, reprise, arrêt | Carte SD | Non | Non | Oui en TCP (liste fermée) | Oui en TCP : une ligne GRBL au repos, réponses relues ; laser, réglages et temps réel refusés |
