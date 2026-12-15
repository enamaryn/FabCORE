# Anycubic · Kobra S1 · Rinkhals

MVP-05.9.1 · Profil LAN expérimental `moonraker-anycubic`. Aucun modèle validé physiquement. Moonraker doit déjà être accessible sur Rinkhals. Le firmware constructeur seul, l’ACE et la résine ne sont pas couverts. Ne pas activer de pont cloud.

## Connexion et périmètre

Choisir **Anycubic · Kobra S1 · Rinkhals · Moonraker** dans l’ajout manuel. Indiquer l’origine HTTP ou HTTPS privée, par exemple `http://192.168.1.40:7125`, et la clé API si nécessaire. Le port est modifiable. Le scan générique détecte Moonraker sans certifier la marque. Ne pas enregistrer deux fois la même instance.

Le profil réutilise le [connecteur Moonraker](HTTP-LAN.md). La sonde vérifie que Klippy et les statistiques d’impression sont lisibles avant enregistrement. Elle ne modifie aucun réglage et ne prouve pas l’identité physique. États, températures, progression, fichier actif, caméra MJPEG déclarée sur le même hôte, fichiers G-code, lancement confirmé, pause, reprise et annulation dépendent des API disponibles. Aucun terminal, réglage firmware, déplacement ou arrêt d’urgence déclaré pour ce profil.

## Recette par firmware

- Consigner modèle et version dans R16 de la [recette](../MVP-RECETTE.md). Comparer températures, état, fichier et progression avec l’écran. Vérifier le refus des identifiants invalides, la perte de liaison et le retour des mesures.
- Contrôler aperçu et direct si une caméra est déclarée. Sur fichier adapté, vérifier liste, envoi sans lancement, téléchargement puis lancement confirmé. Sous surveillance, vérifier pause, reprise et annulation. Aucun renvoi automatique si le résultat reste inconnu.

Sources · [périmètre du modèle](https://github.com/jbatonnet/Rinkhals) et [référence technique](https://github.com/hkiam/kobra-s1-screws-tilt-adjust). Ces références ne remplacent pas une recette sur machine.
