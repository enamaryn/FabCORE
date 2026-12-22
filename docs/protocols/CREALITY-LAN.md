# Creality LAN · MVP-05.8

## Choisir selon le firmware

| Interface disponible | Choix dans FabCore | État au 15 décembre 2026 |
| --- | --- | --- |
| Creality OS avec rapports WebSocket sur TCP 9999 | Creality OS · LAN | Expérimental, simulateur uniquement |
| Moonraker déjà exposé en LAN | Klipper / Moonraker | Reprendre R12.4 pour chaque modèle |
| Serveur OctoPrint local | OctoPrint | Reprendre R12.7 |
| Ender série seule, sans passerelle | Aucun accès LAN direct | Ne pas ajouter par simple nom de modèle |

Les K1, K1C, K1 Max, K2, K2 Plus et Ender sont des cibles de recette distinctes. Sur Ender, vérifier en particulier la variante V3, V3 KE ou V3 Plus. La K2 de base reste à qualifier indépendamment de la Plus. Aucun modèle ni firmware validé physiquement. Ne pas enregistrer deux interfaces de la même machine pour la piloter.

## Protocole expérimental

Ajouter manuellement une IPv4 privée. Le service local utilise `ws://<IPv4>:9999/` sans authentification ni chiffrement. Le réserver à un réseau de confiance isolé. Le test vérifie un rapport compatible avec état et température. Il ne prouve ni le modèle ni l’identité physique.

- Fusionner les rapports JSON partiels de la session courante. `state` 0 au repos, 1 impression, 2 fin, 3 erreur, 4 annulation, 5 pause. Ne pas déduire une pause stable des codes 6 à 8. `deviceState` seul ne décrit pas le travail.
- Mesures en degrés via `nozzleTemp` et `bedTemp` ou `bedTemp0`. Progression via `printProgress` ou `dProgress` et fichier via `printFileName`.
- Une action explicite envoie une seule trame `set` avec `pause: 1`, `pause: 0` ou `stop: 1`. Une trame ultérieure doit confirmer le nouvel état. Une perte de connexion laisse le résultat inconnu. Aucun rejeu. Stop annule le travail et ne constitue pas un arrêt d’urgence.
- MJPEG facultatif sur le même hôte à `http://<IPv4>:8080/?action=stream`. WebRTC, CFS, fichiers natifs, lancement, terminal, chauffe et déplacements restent hors des capacités déclarées. Ne pas déduire leur disponibilité de la famille de machines.
- Inventaire des fichiers (MVP-09.4) : déclaré indisponible (`unreadStorages: ['machine']`). Des clients communautaires lisent une liste de fichiers sur le WebSocket 9999, mais ni la requête ni la réponse ne sont confirmées par une source vérifiable ou une recette. Relever d’abord l’échange sur une machine, puis ajouter la lecture avec un test ; aucune requête d’essai envoyée à l’aveugle.

Sources communautaires consultées pour les faits de protocole · [synthèse du client Creality Print](https://github.com/ChestnutLabs/printer-protocol-orchard/blob/main/protocols/creality.md), [supervision K1](https://github.com/Floriantoine/creality-flightdeck/blob/main/tools/k1_monitor.py). Vérifier sur chaque firmware avant validation.
