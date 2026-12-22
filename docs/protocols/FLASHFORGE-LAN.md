# Flashforge · Adventurer 5M / 5M Pro

MVP-05.9.4 · Profil LAN expérimental `flashforge`. Aucun modèle validé physiquement. Vérifier la disponibilité de l’API HTTP sur le firmware installé. Les générations TCP seules, AD5X et Creator ne sont pas qualifiées par cette recette.

## Connexion et périmètre

Choisir Flashforge dans l’ajout manuel. Saisir l’IPv4 privée, le numéro de série et le code local. Réserver le port HTTP 8898 à un réseau de confiance. La sonde POST `/detail` transmet `serialNumber` et `checkCode` dans le corps. Elle vérifie le code de réponse et l’état. Le code local reste côté serveur.

Lire `rightTemp`, `platTemp`, `printFileName` et le ratio `printProgress` entre 0 et 1. Les états intermédiaires ne confirment pas une commande. POST `/control` envoie `jobCtl_cmd` avec `pause`, `continue` ou `cancel`. Un retour 0 indique la réception. FabCore relit l’état avant confirmation et ne répète pas la commande. Utiliser uniquement le flux MJPEG déclaré sur le même hôte, sans transmettre les identifiants. Aucun basculement TCP, fichier, démarrage ou contrôle manuel. Inventaire des fichiers (MVP-09.4) : déclaré indisponible. Les bibliothèques communautaires citent une liste de fichiers sur l’API 8898 ; sa forme n’est pas vérifiée ici et doit être relevée sur une machine avant tout code.

## Recette par firmware

- Consigner modèle et version dans R16 de la [recette](../MVP-RECETTE.md). Comparer températures, état, fichier et progression avec l’écran. Vérifier le refus des identifiants invalides, la perte de liaison et le retour des mesures.
- Contrôler aperçu et direct si une caméra est déclarée. Démarrer un test depuis la machine. Sous surveillance, vérifier pause, reprise et annulation. Aucun renvoi automatique si le résultat reste inconnu.

Sources · [périmètre du modèle](https://github.com/Parallel-7/flashforge-api-docs/wiki/Adventurer-5M-Series) et [référence technique](https://github.com/Parallel-7/flashforge-api-docs/wiki/HTTP-REST-API). Ces références ne remplacent pas une recette sur machine.
