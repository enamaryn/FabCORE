# Simulateurs de connecteurs · MVP-05.11

Depuis une copie de développement avec Node.js 24 et les dépendances installées, lancer une simulation sans serveur FabCore, compte, base de données ni matériel.

```sh
npm run simulate
npm run simulate -- elegoo lost-response
npm run simulate -- longer-ray5 disconnect
npm run --silent simulate -- all fault --json
npm run simulate -- --help
node --test scripts/simulators/bench.test.mjs
```

Le premier argument sélectionne un profil ou `all` (par défaut). Le second choisit le scénario. L’option finale `--json` produit un tableau exploitable par un script. Utiliser `--silent` avec npm pour ne recevoir que le JSON. Les horodatages de rejeu sont fictifs et reproductibles.

| Scénario | Événements observés |
| --- | --- |
| `cycle` (par défaut) | Repos, démarrage local, pause, reprise locale, fin |
| `disconnect` | Impression, coupure, progression inconnue, retour avec une mesure fraîche, fin |
| `fault` | Défaut pendant le travail puis rétablissement local |
| `lost-response` | La pause est appliquée une seule fois. La commande reste d’issue `unknown` et la lecture suivante constate la pause |

## Profils disponibles

| Famille | Identifiant | Échange simulé en mémoire |
| --- | --- | --- |
| Bambu Lab P2S | `bambu` | Rapport MQTT |
| Elegoo CC2 | `elegoo` | Identification HTTP, enregistrement et statut MQTT |
| Elegoo CC1 | `elegoo-cc1` | Statut SDCP WebSocket |
| Creality | `creality` | Rapport WebSocket |
| Prusa | `prusalink` | Statut et travail HTTP |
| Anycubic Kobra S1 sous Rinkhals | `moonraker-anycubic` | Moonraker HTTP |
| QIDI Tech Plus4 | `moonraker-qidi` | Moonraker HTTP |
| Sovol SV08 | `moonraker-sovol` | Moonraker HTTP |
| Flashforge Adventurer 5M | `flashforge` | Réponse HTTP de `/detail` |
| Longer Ray5 | `longer-ray5` | Rapport GRBL sur TCP |
| xTool M2 | `xtool-m2` | Identité et mode WebSocket |
| Klipper | `klipper` | Moonraker HTTP |
| OctoPrint | `octoprint` | Travail et températures HTTP |

Les lectures utilisent les décodeurs des connecteurs et le registre typé de FabCore. Les quatre profils Moonraker partagent le même protocole. Les réponses de fin OctoPrint et Ray5 ramènent la machine au repos. Le rapport xTool choisi indique uniquement le mode, sans fichier ni progression mesurée. La reprise de CC2 est un événement local, car le manifeste ne déclare pas de commande de reprise.

## Écrire un test

```js
import { createSimulator } from './scripts/simulators/bench.mjs';

const sim = createSimulator('prusalink');
try {
  sim.set('printing', 42);
  sim.loseNextResponse();
  const result = await sim.command('pause', crypto.randomUUID());
  console.log(result.outcome, (await sim.read()).status, sim.received());
} finally {
  sim.close();
}
```

Chaque instance possède son état. Utiliser `set` pour imposer un état local, `disconnect` et `reconnect` pour la liaison. Chaque lecture reconstruit un échange isolé. Le registre contrôle les capacités. Le banc simule les effets de pause, reprise et arrêt en mémoire et refuse les autres commandes. Il ne dispose d’aucune cible configurable. Aucun lancement de fichier ni ordre physique.

Pour ajouter un profil, compléter `scripts/simulators/reports.mjs` avec les réponses natives et injecter tous les transports. La suite compare les identifiants au catalogue réel et surveille les tentatives de connexion réseau.

## Limites de validation

Les échanges utilisent des données synthétiques. Le banc ne reproduit ni les sessions persistantes, ni la sécurité du transport, ni l’encodage des commandes constructeur, les transferts ou les caméras. Conserver les tests spécialisés des connecteurs pour ces fonctions. La simulation ne modifie aucun statut dans la [matrice de compatibilité](COMPATIBILITY.md). La [recette sur matériel](MVP-RECETTE.md) reste distincte.
