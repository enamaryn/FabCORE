# MVP-02 · Revue de l’interface face à la maquette

Revue du 23 décembre 2026 : chaque case de [MVP-02](MVP.md#mvp-02--interface-complète-de-la-maquette-uxui) comparée au [prototype](../design/prototype.html) et au code de `main` (commit `e8b56e5`). Une case est cochée quand l’écran existe, qu’il est relié aux données réelles et qu’un test le couvre. Les décisions produit prises après la maquette l’emportent : connexions LAN seules, un seul atelier, envoi d’un fichier vers une seule machine, gestion des comptes réservée à l’administrateur.

Contrôles transverses déjà en place pour tous les écrans : affichage FR/EN sans débordement sur desktop, tablette et mobile (`e2e/affichage.e2e.mjs`, MVP-12.3), WCAG 2.2 AA en thèmes sombre et clair et focus clavier visible (`e2e/accessibilite.e2e.mjs`, MVP-12.4), parcours navigateur (`e2e/parcours.e2e.mjs`, MVP-12.2).

| Case | État | Preuve dans le code | Écart restant |
| --- | --- | --- | --- |
| 02.1 Navigation | Fait | `Shell.tsx` : barre latérale complète ; barre mobile Atelier, Machines, Alertes, Plus ; `MorePage.tsx` : Caméras, Bibliothèque, Projets, Production, Historique, et l’administration pour l’administrateur | Avant cette revue, la barre mobile affichait six liens et aucune page « Plus » · `web/test/components.test.mjs`, `e2e/affichage.e2e.mjs` |
| 02.4 Vue d’ensemble | Fait | `FleetPage.tsx` (`overview`) : quatre indicateurs, machines ; « Activité récente » : cinq derniers événements de l’historique serveur (`ActivityList.tsx`, `App.tsx` → `Workshop`), relus à chaque changement d’état et toutes les 30 s | Avant cette revue, l’activité ne montrait que les changements vus depuis l’ouverture de la page · `web/test/components.test.mjs`, `e2e/parcours.e2e.mjs` |
| 02.5 Parc | Fait | `FleetPage.tsx` : cartes, liste (`MachineList`), filtre par état, « Aucune machine pour cet état » avec retour à tout le parc, parc vide, chargement et erreur avec « Réessayer » (`App.tsx` → `Workshop`) | — · `web/test/components.test.mjs`, `e2e/parcours.e2e.mjs` |
| 02.6 Fiche machine | Fait | `MachineDetail.tsx` : sept états (`StatusBadge`), commandes masquées à l’observateur, confirmation d’annulation, d’arrêt d’urgence et des commandes sensibles (`PrintConfirmation`, `controls/shared.tsx`) | — · tests `web/test/cockpit.test.mjs`, `web/test/controls.test.mjs` |
| 02.7 Ajout et découverte | Fait | « Ajouter une machine » depuis le parc → `AddMachinePage.tsx` : scan du réseau local ou saisie manuelle. Réservé à l’administrateur | — · `web/test/machine-admin.test.mjs`, `poc/machine-writes.test.mjs` |
| 02.8 Caméras | Fait | `CamerasPage.tsx` : mur, plein écran, caméra indisponible et reconnexion (MVP-07) | — · `web/test/cameras.test.mjs` |
| 02.9 Fabrications | Fait | En cours : parc et fiche ; en file : `ProductionPage.tsx` (réserve et planning) ; terminées : `HistoryPage.tsx`, vue Fabrications | La maquette regroupait les trois listes sur un écran ; FabCore les sépare entre Production (prévu) et Historique (réalisé), conformément à la distinction prévu/réalisé |
| 02.10 Bibliothèque | Fait | `LibraryPage.tsx`, `SendDialog.tsx` : liste, bibliothèque vide, ajout, envoi vers une seule machine admissible (MVP-09.2) | Écran en cours d’évolution par le slicer local (MVP-13b.4) · `web/test/library.test.ts`, `poc/library-http.test.mjs` |
| 02.11 Alertes | Fait | `AlertsPage.tsx` : non lues, « Tout marquer comme lu », préférences par compte (MVP-08.2) | — · `web/test/alerts.test.ts`, `poc/alerts-http.test.mjs` |
| 02.12 Historique | Fait | `HistoryPage.tsx` : filtres, historique vide, lien vers la machine (MVP-09.1) | — · `web/test/history.test.ts` |
| 02.13 Utilisateurs | Fait | `AccessPage.tsx` : liste, création, invitation, désactivation (MVP-04) ; autre rôle : message « Écran réservé à l’administrateur » (`AdminOnly`) | La maquette montrait la liste en lecture seule aux autres rôles. Pour ne pas exposer les comptes et adresses, l’écran reste réservé à l’administrateur |
| 02.14 Rôles et permissions | Fait | `AccessPage.tsx` : rôles, machines, groupes, types de commande et caméras par compte (MVP-04.1, 04.2, 07.3) | — · `poc/permissions-matrix.test.mjs`, `src/application/access.test.ts` |
| 02.15 Paramètres | Fait | Menu Compte : langue et thème (sombre, clair, système) ; services : `OidcPanel.tsx`, `NotificationsPage.tsx` (ntfy, SMTP) | Préférence enregistrée dans le navigateur, pas encore par compte (case MVP-01.7) |
| 02.16 Catalogue de connecteurs | Écart | `GET /api/connectors` alimente le choix du type dans `MachineForm.tsx` | Aucun écran de catalogue : familles, modèles validés, capacités et connexion LAN à consulter avant d’ajouter une machine |
| 02.17 Fiches par famille | Écart | Fiche laser : commandes GRBL et vocabulaire adaptés (`MotionControls.tsx`, `QuickControls.tsx`) ; températures « non applicable » | Les cartes et la liste du parc affichent buse et plateau pour une machine laser. Résine et CNC : aucun connecteur validé ([compatibilité](COMPATIBILITY.md)), à présenter comme non disponibles dans le catalogue, sans fiche fictive |
| 02.18 États transverses | Fait | Vides, chargement, erreurs et « Réessayer », déconnexion (`e2e/parcours.e2e.mjs`), installation incomplète (`SetupInstall`, `SetupContinue`), droits insuffisants (`AdminOnly` sur les écrans d’administration, l’ajout de machine et l’assistant) | Avant cette revue, un écran d’administration ouvert sans droit affichait la vue d’ensemble sans explication |
| 02.19 Écrans du POC | Fait | Diagnostics (`DiagnosticsPage.tsx`), AMS et CANVAS (`MaterialsPanel.tsx`), graphique des températures (`TemperatureChart.tsx`), fichiers de la machine (`FilesPanel.tsx`), visualiseur en direct (`ViewerPage.tsx`, suivi), terminal (`ConsolePanel.tsx`), appairage xTool (`MachineForm.tsx`), vues caméra M2 (`CameraPanel.tsx`) | — |
| 02.20 Recette | À faire | — | Recette des quatre scénarios sur données réelles, par l’utilisateur |

## Développements prévus

1. ~~Navigation mobile Atelier, Machines, Alertes, Plus, avec une page « Plus » ; message « réservé à l’administrateur » sur les écrans d’administration (02.1, 02.13, 02.18).~~ Fait.
2. ~~Filtre par état du parc et activité récente lue dans l’historique serveur (02.4, 02.5).~~ Fait.
3. Écran Catalogue de connecteurs et vocabulaire par famille dans le parc (02.16, 02.17).
