# Recette de la candidate MVP

Cette fiche rassemble les preuves attendues pour clôturer [MIG‑06 et MIG‑08](MIGRATION-MVP.md). Pour chaque essai, relever le commit, le profil de stockage, le résultat et l’écart éventuel. Pour une machine réelle, relever aussi le modèle, le firmware et le mode de connexion. Marquer chaque essai « réussi », « échoué » ou « à faire ».

## Navigateur et rôles

| Parcours | Critère de réussite |
| --- | --- |
| Première installation | Un échec de stockage permet de reprendre. Une fois l’administrateur créé, un deuxième appel à `/api/setup` renvoie `409 installed`. |
| Assistant d’installation | Parcourir les huit étapes. Vérifier un jeton refusé, puis un jeton expiré. Après activation, enregistrer et tester ntfy et SMTP, scanner le réseau, nommer deux machines identiques, puis contrôler l’écran Vérification. Interrompre avec « Terminer plus tard », se reconnecter et vérifier la reprise à la même étape. En mode OIDC, vérifier la reprise après la connexion Pocket ID. |
| Reprise | Recharger après le contrôle du jeton. L’identifiant et le mode sont restaurés dans l’onglet. Les secrets sont à ressaisir. |
| Accès par compte | Tester les [trois modes](../poc/README.md#première-installation-et-connexion-par-compte). Vérifier que le formulaire secondaire et un POST direct sans second facteur échouent pour les identifiants protégés. Contrôler le refus de rejeu TOTP et la sortie du mode secours. |
| QR code 2FA | Depuis un compte local, annuler un premier QR puis en scanner un nouveau. Refuser un code erroné, confirmer le bon code, vérifier la fermeture des autres sessions, redémarrer et se reconnecter avec un nouveau code. Tester aussi le refus du mot de passe seul. |
| Codes de récupération 2FA | Noter les dix codes affichés à l’activation. Se connecter avec un code, vérifier son refus au second usage et le compteur à 9. Changer de téléphone avec un code, vérifier que les anciens codes sont refusés. Régénérer, puis redémarrer et vérifier un nouveau code. |
| Changement de téléphone | Essayer un mot de passe erroné et un code absent. Annuler le remplacement et vérifier que l’ancien facteur reste actif. Confirmer sur le nouveau téléphone et vérifier que lui seul fonctionne. |
| Désactivation | Vérifier le refus d’un code déjà utilisé, puis confirmer avec un nouveau code. Se reconnecter sans code. Vérifier que les comptes protégés par une règle serveur ne peuvent pas la retirer. |
| Services | Vérifier une vraie connexion OIDC avec groupe administrateur et avec groupe refusé. Tester SMTP et ntfy sur des destinataires de test autorisés. |
| Admin et observateur | L’observateur peut lire le parc, la fiche et les données autorisées. Les écritures réservées à l’admin sont refusées côté API. |
| Navigation | Vérifier parc → fiche → fichiers → visualiseur → retour, au clavier et sur écran étroit. Vérifier les thèmes et les langues FR/EN. |
| Caméra | L’aperçu et le direct se ferment à la sortie de la fiche. Une interruption CC2 est rattachée au `requestId` et indique la phase, le code sûr et si la première image a été vue. |
| Fichiers | Le fichier téléchargé correspond à celui sélectionné après tri ou recherche. Le transfert et le lancement restent deux actions séparées. |
| SSE | Couper la connexion pendant la consultation, puis la rétablir. Le dernier état est relu et une écriture en cours n’est pas renvoyée. |

La [matrice de parité MIG‑06](MIG-06-PARITY.md) détaille les variantes et la couverture existante.

## Installation et retour arrière sur copie isolée

1. Relever le commit de départ et le profil de stockage avec `fabcore status`. Pour PostgreSQL, exécuter `fabcore database check` sur la copie.
2. Prendre une archive avec `fabcore backup`, puis contrôler cette archive avec `fabcore restore <archive> --check`. Conserver le chemin de l’archive et le commit correspondant.
3. Pour une migration depuis JSON, exécuter `fabcore import` en simulation, puis utiliser la procédure PostgreSQL documentée sur la copie. Comparer machines, comptes, rôles et relations avant/après. Refaire une connexion admin et observateur.
4. Démarrer la candidate sur la copie et vérifier les parcours du tableau. Pour répéter le retour arrière, restaurer sur cette copie et redémarrer la version correspondant à l’archive. Vérifier les mêmes comptes, machines et accès, puis consigner le résultat.
5. Pour la candidate, joindre les résultats de la CI, de la recette navigateur et du retour arrière. Relever le nombre de connexions et le délai de resynchronisation observés sur un parc simulé.

`restore --check` vérifie l’archive. La preuve du retour arrière est le redémarrage de la version précédente sur copie avec les données restaurées. Voir le [guide d’exploitation](../poc/README.md).

## Matériel supervisé

Lors d’une recette autorisée, vérifier d’abord en lecture seule l’identité, la télémétrie, la caméra et les fichiers sur CC2 et P2S. Sur les deux CC2, relever l’issue du téléchargement. Sur Canva, vérifier l’aperçu et le direct. En cas d’échec, consigner le statut HTTP et le `requestId` du journal machine. Pour le téléchargement, relever la phase et le code technique ou le statut amont. Pour la caméra, relever la phase et l’indicateur de première image.

Les commandes de fabrication se vérifient ensuite sous supervision et selon les capacités annoncées du modèle. La recette simulée permet de qualifier les parcours logiciels. La validation matérielle est consignée séparément par modèle, firmware et mode.
