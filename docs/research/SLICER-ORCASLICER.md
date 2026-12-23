# MVP-13b.1 — Étude d’OrcaSlicer en ligne de commande

État : **étude terminée ; décision prise le 23 décembre 2026 : continuer avec un module facultatif, désactivé par défaut**. Aucun code produit n’est ajouté : cette étude mesure et recommande. Les étapes [MVP-13b.2 à 13b.6](../MVP.md#mvp-13b--slicer-local-community) ne sont pas engagées.

Question posée : OrcaSlicer, appelé en ligne de commande par FabCore, peut-il trancher hors ligne un STL ou un 3MF sur les installations Community prises en charge, avec un processus isolé, des limites de ressources et une annulation, sans bloquer la supervision ?

## Réponse courte

**Oui, techniquement, mais pas dans le minimum actuel de 1 vCPU et 512 Mo.** OrcaSlicer 2.5.4 tranche sans écran ni réseau, refuse les scripts de post-traitement embarqués, s’annule en moins de 0,2 s et ne ralentit pas un serveur voisin de façon mesurable. En revanche, il consomme 240 à 520 Mo de mémoire pour une pièce, plus de 850 Mo pour un plateau chargé, et demande environ 1,2 Go de disque, dont la moitié en bibliothèques graphiques.

**Recommandation : continuer** MVP-13b.2 à 13b.6, avec le tranchage comme **module facultatif, désactivé par défaut**, et des exigences propres : 2 vCPU et 1,5 Go de RAM en plus de FabCore, 1,5 Go de disque. Le détail est dans la [recommandation](#recommandation).

## Méthode

| Élément | Valeur |
| --- | --- |
| Version | OrcaSlicer **2.5.4** (étiquette `v2.5.4` du dépôt OrcaSlicer), Linux x86-64, licence AGPL-3.0 |
| Binaire | Application extraite de l’image `linuxserver/orcaslicer:amd64-v2.5.4-ls60` (`/opt/orcaslicer`, identique au paquet AppImage). Les téléchargements GitHub directs étaient bloqués par le réseau du banc. |
| Hôte | Conteneur Ubuntu 24.04, 4 vCPU x86-64, 16 Go, sans GPU ni serveur graphique |
| Limites | Docker : `--cpus` et `--memory` (= `--memory-swap`, donc sans échange), `--network none` |
| Configurations | 4 vCPU sans limite · 2 vCPU et 1 Go · **1 vCPU et 512 Mo** (minimum actuel de Community) |
| Profils | Profils système du dépôt OrcaSlicer à la même version : Elegoo Centauri Carbon 2 buse 0,4 « 0.20mm Standard » + Elegoo PLA Basic ; Bambu Lab P2S buse 0,4 « 0.20mm Standard » + Bambu PLA Basic |
| Modèles | Modèles fournis avec OrcaSlicer (`resources/handy_models` : 3DBenchy, Stanford Bunny, cube Voron, test KSR, badge 3MF) et deux tores générés de 200 000 et 1 000 000 de triangles (`scripts/slicer-bench/gen-torus.py`) |
| Mesures | Temps réel, temps CPU et mémoire résidente maximale (RSS) du processus (`wait4`), taille des fichiers produits, durée et matière estimées par `--export-statistics` |

Le banc se relance avec [`scripts/slicer-bench/`](../../scripts/slicer-bench/run.sh) : `PROFILES=… MODELS=… OUT=… scripts/slicer-bench/run.sh <étiquette> <vCPU> <mémoire> <cc2|p2s> <modèle>`. Il ne contacte aucune machine.

Commande type, sans écran et sans réseau :

```bash
orca-slicer --datadir <dossier du travail> \
  --load-settings "<machine>.json;<process>.json" --load-filaments "<filament>.json" \
  --slice 0 --arrange 1 --orient 0 --export-statistics \
  [--export-3mf plaque.gcode.3mf] --outputdir <sortie> modele.stl
```

## Résultats mesurés

### Temps, mémoire et fichiers (Centauri Carbon 2, PLA, 0,20 mm)

Une exécution par case, sauf 3DBenchy (trois exécutions, écart inférieur à 0,4 s).

| Modèle | Triangles | Couches | 4 vCPU | 2 vCPU · 1 Go | 1 vCPU · 512 Mo | RSS max | G-code | Estimation |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Cube Voron | 3 414 | 150 | 1,2 s | 1,7 s | 3,2 s | 240 Mo | 2,2 Mo | 27 min · 11 g |
| 3DBenchy | 225 154 | 240 | 2,3–2,6 s | 3,4 s | 6,2–6,5 s | 300–310 Mo | 3,3 Mo | 36 min · 12 g |
| Test KSR | 12 234 | 460 | 2,6 s | 3,8 s | 7,2 s | 330 Mo | 7,0 Mo | 1 h 39 · 34 g |
| Badge (3MF) | 72 586 | 8 | 3,6 s | 5,2 s | 9,6 s | 270 Mo | 1,6 Mo | 30 min · 13 g |
| Tore 200 k | 200 000 | 149 | 4,7 s | 8,1 s | 13,8 s | 445 Mo | 14,2 Mo | 1 h 53 · 52 g |
| Stanford Bunny | 52 716 | 592 | 4,9 s | 8,2 s | 17,0 s | **512–514 Mo** | 19,3 Mo | 2 h 38 · 97 g |
| Tore 1 M | 1 000 000 | 149 | 6,3 s | 9,6 s | 16,0 s | 490 Mo | 14,1 Mo | 1 h 53 · 52 g |
| Tore 1 M × 2 (échelle) | 1 000 000 | 223 | 8,8 s | — | — | 650 Mo | 27,7 Mo | 6 h 18 · 269 g |
| Plateau de 9 Benchy | 2 026 386 | 240 | 17,6 s | — | 51,8 s (1 vCPU · 1 Go) | **840–866 Mo** | 27,6 Mo | 4 h 46 · 101 g |

Constats mesurés :

- Le temps CPU total ne dépend presque pas du nombre de vCPU : 1 vCPU revient à peu près au temps CPU, 4 vCPU divisent le temps réel par 2,5 à 3,5.
- Le coût fixe (lecture des profils, démarrage) est d’environ 1 s à 4 vCPU et 3 s à 1 vCPU.
- La mémoire dépend surtout de la surface et du nombre de couches tranchées, pas seulement du nombre de triangles : le Bunny (53 k triangles, 592 couches) consomme plus que le tore d’un million de triangles. Chaque Benchy ajouté au plateau ajoute environ 70 Mo.
- Le G-code texte pèse de 2 à 28 Mo ; il ne sert à rien de le compresser pour la bibliothèque locale, mais il faut le prévoir dans le quota de stockage.

### Bambu Lab P2S et format `.gcode.3mf`

| Modèle | 1 vCPU | RSS max | G-code | `.gcode.3mf` |
| --- | ---: | ---: | ---: | ---: |
| 3DBenchy (512 Mo) | 8,0 s | 356 Mo | 3,3 Mo | 3,4 Mo |
| Badge 3MF (512 Mo) | 10,9 s | 328 Mo | 1,6 Mo | 1,2 Mo |
| Stanford Bunny (1 Go) | 17,9 s | 518 Mo | 18,9 Mo | 6,8 Mo |

`--export-3mf` produit une archive avec `Metadata/plate_1.gcode`, que le connecteur P2S de FabCore accepte déjà (`connectors/bambu/src/files.ts`). L’archive contient aussi le maillage, d’où une taille proche du G-code pour un modèle très maillé comme 3DBenchy.

### Limite mémoire

| Limite | Stanford Bunny à 1 vCPU | Résultat |
| --- | --- | --- |
| 1 Go | 17,0 s | tranché |
| 512 Mo | 17,0 s | tranché, au ras de la limite (RSS 512 Mo) |
| 384 Mo | 15,4 s | **tué par le noyau** (SIGKILL), aucun fichier produit |
| 256 Mo | 14,2 s | **tué par le noyau** (SIGKILL), aucun fichier produit |

Le dépassement arrive tard, après presque tout le calcul. OrcaSlicer ne se replie pas sur un mode économe : la limite doit être fixée avec une marge, et FabCore doit traduire une fin par SIGKILL en « mémoire insuffisante pour ce modèle ».

### Annulation et fichiers temporaires

| Signal envoyé pendant un tranchage du Bunny | Délai d’arrêt | Code | Fichiers dans la sortie |
| --- | ---: | ---: | --- |
| SIGTERM, OrcaSlicer en PID 1 du conteneur | ignoré (fin normale 10,7 s plus tard) | 0 | G-code complet |
| SIGKILL | 0,18 s | 137 | aucun |
| SIGTERM avec `--init` (OrcaSlicer n’est pas PID 1) | 0,13 s | 143 | aucun |
| SIGINT avec `--init` | 0,11 s | 130 | aucun |

Le G-code n’est écrit qu’en fin de travail : une annulation ne laisse pas de fichier partiel dans le dossier de sortie. OrcaSlicer respecte `TMPDIR` et n’y laisse qu’un dossier vide `orcaslicer_0` ; le dossier `--datadir` reste vide. Un dossier de travail par tranchage, supprimé à la fin, suffit donc au nettoyage.

### Effet sur la supervision

Un serveur HTTP Node.js témoin (interrogé toutes les 100 ms) et le tranchage du plateau de 9 Benchy ont été épinglés sur **le même vCPU**, pendant 15 s par cas.

| Cas | Requêtes | Latence p50 | p95 | max | Retard de la boucle d’événements p95 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Sans tranchage | 148 | 1,3 ms | 2,5 ms | 22 ms | 0,9 ms |
| Tranchage, priorité normale | 148 | 1,1 ms | 5,5 ms | 18 ms | 3,5 ms |
| Tranchage `nice 19` | 148 | 1,1 ms | 3,9 ms | 24 ms | 3,6 ms |
| Tranchage `nice 19` et poids CPU faible | 148 | 1,1 ms | 2,9 ms | 32 ms | 3,6 ms |

Le processeur n’est pas le risque : le noyau partage le vCPU et le serveur reste réactif. Ce témoin n’est pas FabCore lui-même ; un essai avec le vrai serveur, des caméras ouvertes et des machines connectées reste à faire. **Le risque réel est la mémoire** : sans limite propre au tranchage, un plateau chargé (870 Mo) sur un hôte de 1 Go pousserait le noyau à tuer un processus, éventuellement FabCore.

### Erreurs et fichiers refusés

| Cas | Code de sortie | Message (`result.json`) |
| --- | ---: | --- |
| Profil process P2S sur machine CC2 | −17 | « The selected printer is not compatible with the process preset in the 3mf. » |
| Modèle plus grand que le plateau (`--scale 6`) | −50 | « No object is fully inside the print volume… » |
| 3MF contenant seulement du G-code | −6 | « The input model file to the slicer can not be parsed. » |
| STL tronqué | −6 | même message que ci-dessus |
| 3MF déclarant un script `post_process` | −19 | « post_process is not supported under CLI. » |

Points mesurés ou lus dans le code de la version 2.5.4 :

- Un 3MF déjà tranché sans maillage et un fichier abîmé donnent **le même message**. FabCore doit lire lui-même l’archive avant le tranchage pour expliquer qu’il faut le modèle source (MVP-13b.2).
- Le script de post-traitement embarqué est refusé, et l’appel qui l’exécuterait est commenté dans `src/OrcaSlicer.cpp`. FabCore ne doit pas s’en contenter : retirer `post_process` des réglages transmis et interdire le réseau au processus.
- Un 3MF peut aussi apporter son propre G-code de début et de fin. Il ne s’exécute pas sur le serveur mais sur la machine : FabCore doit garder les G-code personnalisés du profil machine choisi (option `--skip-modified-gcodes` à évaluer en 13b.3).
- `result.json` (Linux seulement) et `plate_N.statistics.json` donnent des codes et des estimations lisibles par programme : durée, matière, couches.
- L’option `--repetitions` a échoué (code −2, sans message) ; passer plusieurs fois le même fichier fonctionne.

### Empreinte d’installation

| Élément | Taille |
| --- | ---: |
| Application OrcaSlicer extraite (binaire 171 Mo, bibliothèques fournies 185 Mo, ressources et profils de 146 constructeurs 287 Mo) | 642 Mo |
| Bibliothèques système à ajouter sur Ubuntu 24.04 minimal : GTK 3, WebKitGTK 4.1, Mesa (EGL, OpenGL), libsoup, GStreamer, libsecret, libSM/libICE | 518 Mo, 221 paquets |
| Image Docker `linuxserver/orcaslicer` (bureau distant complet, non adaptée) | 5,5 Go |

Il n’existe pas de version « ligne de commande seule » : le même binaire sert l’interface graphique et exige ces bibliothèques même sans écran. Aucun serveur X ni GPU n’est nécessaire au tranchage.

## Ce qui est supposé, pas mesuré

- **arm64** (Raspberry Pi, mini-PC ARM) : une image arm64 existe chez linuxserver, mais rien n’a été exécuté. Le temps sur un Raspberry Pi 4 ou 5 serait plusieurs fois plus long qu’ici ; à mesurer avant de le promettre.
- **LXC Proxmox réel** de l’utilisateur : les limites Docker approchent un LXC de 1 ou 2 vCPU, mais le processeur, le disque et les autres conteneurs de l’hôte diffèrent.
- **Debian 12/13 minimal** : les dépendances ont été mesurées sur Ubuntu 24.04 ; leur taille sur Debian devrait être proche.
- **Autres machines** (Prusa et `.bgcode`, Klipper, Creality, Flashforge) : profils présents dans OrcaSlicer, non tranchés ici. La correspondance entre une machine FabCore et un profil OrcaSlicer reste à construire.
- **Modèles réels de l’atelier** : la mémoire et le temps varient selon la géométrie ; les cas mesurés couvrent une petite pièce à un plateau chargé.
- **Licence** : OrcaSlicer est sous AGPL-3.0, compatible avec la GPL-3.0 de FabCore. L’appeler comme programme séparé ne change pas la licence de FabCore. Livrer son binaire dans une image FabCore impose d’indiquer où obtenir le code source correspondant (étiquette exacte). Ce n’est pas un avis juridique.

## Recommandation

**Continuer MVP-13b, avec le tranchage comme module facultatif.** Les mesures montrent qu’il fonctionne hors ligne, vite et de façon contrôlable ; ce qui bloque, c’est le poids, pas la faisabilité. Ne pas l’imposer à toutes les installations : Community doit continuer de tourner sur 1 vCPU et 512 Mo sans tranchage.

Conditions proposées pour 13b.2 à 13b.6 :

1. **Installation séparée** : `fabcore slicer install` (script) ou service `slicer` facultatif (Docker Compose), version d’OrcaSlicer épinglée avec son empreinte SHA-256 et son lien source. Désactivé par défaut ; l’écran indique « tranchage local non installé ».
2. **Exigences affichées** : en plus de FabCore, 2 vCPU, 1,5 Go de RAM et 1,5 Go de disque. `fabcore doctor` les vérifie.
3. **Processus isolé** : un tranchage à la fois (file d’attente), sous un compte sans droits, sans réseau, avec `MemoryMax` (1 Go par défaut, réglable), poids CPU bas et `nice 19` (`systemd-run` pour le script, limites du service pour Docker), délai maximal (10 min par défaut) et dossier de travail propre (`TMPDIR`, `--datadir`, sortie) supprimé à la fin.
4. **Annulation** : SIGTERM, puis SIGKILL après 2 s ; OrcaSlicer ne doit jamais être PID 1 sans `init`. Une fin par SIGKILL sans annulation devient « mémoire insuffisante ».
5. **Contrôles avant tranchage** : taille du fichier, lecture de l’archive 3MF (maillage présent, G-code seul expliqué), suppression de `post_process`, nombre de triangles annoncé.
6. **Aucun lancement** : le résultat va dans la bibliothèque ; transfert et lancement restent deux actions séparées, déjà en place.

Alternatives écartées pour l’instant :

- **Reporter** après la bêta : possible si la recette de sortie retire le tranchage local du parcours de référence. Les mesures restent valables pour la version 2.5.4.
- **Abandonner OrcaSlicer** pour PrusaSlicer ou CuraEngine : non mesurés ici. CuraEngine est plus léger (pas de bibliothèques graphiques), mais n’apporte pas les profils P2S et Centauri Carbon 2 qu’OrcaSlicer fournit déjà. À étudier seulement si l’empreinte d’OrcaSlicer est jugée inacceptable.

## Décision

Le 23 décembre 2026, l’utilisateur a choisi **« Continuer en module facultatif »** : MVP-13b.2 à 13b.6 sont engagés, le tranchage reste désactivé par défaut, avec les conditions ci-dessus. L’étude a été fusionnée par la [PR 236](https://github.com/enamaryn/FabCORE/pull/236) ; MVP-13b.2 (lecture des modèles STL et 3MF dans la bibliothèque) suit dans une PR de suivi. Reste à mesurer le banc sur le LXC réel avec `scripts/slicer-bench/run.sh`.
