# MVP-14 · Préparation de la bêta Community

État au 23 décembre 2026. Ce document dit ce qui est vérifié automatiquement, ce qui a été corrigé en préparant la bêta, et la liste courte des essais qui restent à faire sur l’installation réelle. Ces essais décident de la sortie. Le détail de chaque essai (action, attendu, conduite en cas d’échec) reste dans la [recette](MVP-RECETTE.md).

## Parcours de référence rejoué sur simulateurs

`e2e/beta.e2e.mjs` rejoue en une seule fois, dans Chromium et en français, le [parcours de référence de la V3](../MASTER_PROMPT.md#8-parcours-de-référence-du-mvp). Il tourne avec `npm run test:e2e` et dans le job CI `e2e`. Les machines, la caméra, ntfy et OrcaSlicer sont simulés : aucun matériel, aucun réseau extérieur, aucun secret réel.

| Étape du parcours | Ce qui est vérifié |
| --- | --- |
| Installation et reprise | Assistant interrompu à l’étape 3 puis repris : le jeton est redemandé, l’identifiant est gardé, le mot de passe jamais. Premier compte : installation verrouillée (409), y compris après restauration. |
| Notifications | ntfy externe enregistré, un seul message de test envoyé. |
| Découverte | Deux Klipper identiques trouvés par le scan, ajoutés et nommés « Voron gauche » et « Voron droite ». |
| Droits | Un opérateur limité à une machine ne voit pas l’autre, et l’API refuse ses commandes sur celle-ci. |
| Projet, tranchage, planning | Projet créé dans le Kanban, STL déposé puis tranché en local, G-code rangé dans la bibliothèque, travail planifié. Aucun envoi, aucun lancement. |
| Caméra | Le flux déclaré par Moonraker s’affiche dans le mur des caméras, aperçu puis direct. |
| Transfert et lancement | Envoi depuis la bibliothèque vers une seule machine, sans lancement. Le lancement reste bloqué tant que le plateau n’est pas confirmé, puis part une seule fois. |
| Incident | Une machine débranchée passe « hors ligne » sans toucher l’autre. L’alerte automatique part par ntfy, distincte du message de test. Une commande vers elle est refusée sans rien envoyer. Retour en ligne signalé. |
| Historique | Le lancement confirmé apparaît dans les événements. |
| Restauration | Service arrêté, `fabcore backup`, `restore --check`, données effacées, `restore --yes`, redémarrage : comptes, deux machines, projet, bibliothèque et historique retrouvés. |

Les autres parcours navigateur (`e2e/parcours.e2e.mjs`), l’affichage FR/EN et l’accessibilité restent verts. La sauvegarde et la restauration sur PostgreSQL sont couvertes par `scripts/fabcore-cli.test.mjs` et `src/persistence/postgres.test.ts`, lancés en CI avec PostgreSQL 16.

## Corrigé en préparant la bêta

- **Commande vers une machine injoignable.** Pause, reprise, arrêt, contrôles et lancement répondaient « erreur interne » (500) quand la machine ne répondait plus avant l’envoi. Rien n’était envoyé, mais le message ne le disait pas. Ils répondent maintenant « l’état de la machine ne permet plus cette commande » (409), et le terminal « machine hors ligne ». Test : `poc/machine-writes.test.mjs`.
- **Caméra Klipper en simulation.** Le flux Moonraker ignorait la caméra simulée du banc et passait toujours par le réseau. Il suit désormais la même règle que les caméras Elegoo. Aucun changement en production.

## Tes essais, dans l’ordre

Chaque séance se fait sur la **copie** de l’installation, production arrêtée, en suivant les [règles de la recette](MVP-RECETTE.md#règles-de-la-recette). Une machine absente de l’atelier est notée « non applicable ». Les essais marqués *(facultatif)* ne bloquent pas la sortie.

1. **Sans toucher aux machines (environ 1 h).** R1.3 (clés dans l’archive), R6.2 (ajout manuel), R4.7 (téléphone), R4.9 (thème sur deux appareils), R4.8 (clavier et lecteur d’écran), R13.1 (journaux sans secret), R13.4 (limite de connexion derrière Zoraxy). Puis la recette MVP-02.20 : les quatre scénarios de revue du [design](../design/README.md#scénarios-de-revue).
2. **Comptes et alertes.** R8.3, R8.3 bis, R8.4 et R8.5 avec le vrai Pocket ID. R9.5 à R9.9 : écran Alertes, préférences, push sur le téléphone, surveillance de ntfy, langue. R7.8 *(facultatif)*.
3. **Machines en lecture seule.** R11.3 (débrancher une machine : les autres continuent), R9.4 (alerte hors ligne puis retour, sur le téléphone), R12.13 (durées), R12.14 (caméras de la P2S et de la Canvas), R12.16 (fichiers copiés sans FabCore).
4. **Commandes supervisées, une machine après l’autre.** P2S : R12.5 puis R12.2 et R12.3. CC2 avec Canvas : R12.6. Klipper : R12.4. Ray5 : R12.15. Pendant ces impressions : R9.3 (alerte de fin), R9.10, R12.10 (historique), R12.11 (bibliothèque), R12.12 (visualiseur, si une Prusa est disponible). R12.7 à R12.9 seulement pour le matériel présent.
5. **Slicer réel.** R12.17 : installation d’OrcaSlicer, tranchage, puis un lancement à deux matières sur l’AMS de la P2S et sur le Canvas de la CC2 *(facultatif si le module n’est pas retenu)*.
6. **Retour arrière et bascule.** R14.2, puis R15.1 à R15.4 seulement si les séances 1 à 4 sont réussies. Terminer par le relevé R16.1.

Les résultats se reportent dans le [relevé final](MVP-RECETTE.md#r16--consigner-le-résultat). Un écart bloquant devient une issue ou une PR de correction avant la bascule.

## Reste à décider

- **Limite de 10 machines en auto-hébergement (MVP-11.1).** Elle touche Community. À trancher avant la sortie : l’appliquer dès la bêta ou la laisser pour l’offre Pro.
- **MVP-10 (agent local) et MVP-11 (offre Pro).** Proposés après la bêta.
- **MVP-14.3.** Bilan et cadrage du développement complet, une fois la recette faite.
