# QIDI Tech · Plus4

MVP-05.9.2 · Profil LAN expérimental `moonraker-qidi`. Aucun modèle validé physiquement. Vérifier le port de l’API Moonraker dans la configuration de la machine. Le port de l’interface Fluidd ne suffit pas à identifier cette API. Ne pas déduire la compatibilité des autres séries, du chauffage de chambre ou de la QIDI Box.

## Connexion et périmètre

Choisir **QIDI Tech · Plus4 · Moonraker** dans l’ajout manuel. Indiquer l’origine HTTP ou HTTPS privée, par exemple `http://192.168.1.40:7125`, et la clé API si nécessaire. Le port est modifiable. Le scan générique détecte Moonraker sans certifier la marque. Ne pas enregistrer deux fois la même instance.

Le profil réutilise le [connecteur Moonraker](HTTP-LAN.md). La sonde vérifie que Klippy et les statistiques d’impression sont lisibles avant enregistrement. Elle ne modifie aucun réglage et ne prouve pas l’identité physique. États, températures, progression, fichier actif, caméra MJPEG déclarée sur le même hôte, fichiers G-code, lancement confirmé, pause, reprise et annulation dépendent des API disponibles. Aucun terminal, réglage firmware, déplacement ou arrêt d’urgence déclaré pour ce profil.

## Recette par firmware

- Consigner modèle et version dans R16 de la [recette](../MVP-RECETTE.md). Comparer températures, état, fichier et progression avec l’écran. Vérifier le refus des identifiants invalides, la perte de liaison et le retour des mesures.
- Contrôler aperçu et direct si une caméra est déclarée. Sur fichier adapté, vérifier liste, envoi sans lancement, téléchargement puis lancement confirmé. Sous surveillance, vérifier pause, reprise et annulation. Aucun renvoi automatique si le résultat reste inconnu.

Sources · [périmètre du modèle](https://github.com/QIDITECH/QIDI_PLUS4) et [référence technique](https://github.com/QIDITECH/QIDIStudio/issues/55). Ces références ne remplacent pas une recette sur machine.
