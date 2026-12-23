# Audit de sécurité MVP-12.1

Audit du 22 décembre 2026 sur `main` (après la PR #228). Il couvre les six points de [MVP-12.1](MVP.md#mvp-12--sécurité-accessibilité-et-qualité) : CSRF, SSRF, WebSocket, flux vidéo, secrets et limitation des tentatives. Chaque constat renvoie au test qui le vérifie en CI. Le modèle de déploiement et les garanties sont décrits dans [SECURITY.md](../SECURITY.md).

Les vérifications automatiques passent par le vrai serveur (`createFabCore`) et parcourent toutes les routes publiées dans `docs/api/openapi.json`. Une nouvelle route est donc couverte sans modifier le test.

## Résultat

| Point | Constat | Preuve |
| --- | --- | --- |
| CSRF | Les 60 écritures publiées refusent une origine absente, étrangère ou d’un autre schéma (`403 origin`), même avec une session administrateur valide. Le cookie de session est `HttpOnly` et `SameSite=Strict`. Un corps non JSON est refusé (`415`). | `poc/security-audit.test.mjs`, `poc/write-routes.test.mjs` |
| Rebinding DNS | Un en-tête `Host` différent de l’adresse publique est refusé (`421`) avant toute route : API, pages et caméras. | `poc/security-audit.test.mjs` |
| En-têtes | Pages, API, erreurs et routes inconnues portent une CSP `default-src 'self'` avec `frame-ancestors 'none'`, `nosniff`, `Referrer-Policy: no-referrer` et `Cache-Control: no-store`. | `poc/security-audit.test.mjs` |
| SSRF | Les adresses de machine sont limitées aux réseaux privés IPv4 (10/8, 172.16/12, 192.168/16) et seules les commandes administrateur les enregistrent. Les requêtes vers les machines refusent les redirections (`redirect: 'error'`). Les adresses de caméra annoncées par une machine doivent rester sur le même hôte. Les abonnements push sont limités aux services de notification connus en HTTPS. ntfy, SMTP et Pocket ID sont réglés par l’administrateur ; un secret enregistré n’est conservé que si le serveur ne change pas. | `poc/connectors.test.mjs`, `connectors/moonraker/test/connector.test.ts`, `src/application/web-push.test.ts`, `src/application/services.test.ts` |
| WebSocket | Le serveur n’expose aucun point WebSocket. Le temps réel passe par SSE (`/api/events`), réservé aux sessions. Une demande de mise à niveau n’aboutit pas. Les WebSocket vers les machines (Creality, xTool) sont des connexions sortantes, isolées par machine. | `poc/security-audit.test.mjs`, `poc/events-http.test.mjs` |
| Flux vidéo | Session et droit caméra vérifiés avant d’ouvrir la caméra. Le flux est coupé au retrait du droit, à la désactivation du compte ou à la fin de la session. Au plus 8 caméras relayées et 32 spectateurs. Seul un flux `multipart/x-mixed-replace` à délimiteur valide est relayé, avec `Cross-Origin-Resource-Policy: same-origin`. | `poc/permissions-matrix.test.mjs`, `poc/camera-access.test.mjs` |
| Secrets | Aucune lecture publiée ne renvoie une clé API machine, un secret ntfy ou SMTP, ni un mot de passe. Le journal d’audit ne garde que des champs autorisés. `state.json` est créé en `0600`, les dossiers de données en `0700`. Les journaux machine sont conçus pour masquer les secrets ; la recette R13.1 doit encore le confirmer sur matériel. | `poc/security-audit.test.mjs`, `src/application/audit.test.ts`, recette R13.1 |
| Tentatives | Corrigé dans cet audit (voir ci-dessous). Connexion : 8 essais par minute et par identifiant, plafond commun de 30. Code 2FA : 8 par minute et par compte. Installation, invitations, tests de notification, essais Pocket ID, configuration Klipper, nivellement et arrêt d’urgence ont aussi leur limite. | `poc/write-routes.test.mjs` |

## Corrections

- **Connexion bloquée par les essais d’un autre poste.** La limite de 8 essais par minute était commune à tous les comptes. Des essais répétés sur un identifiant quelconque, sans compte, empêchaient l’administrateur de se connecter. La limite s’applique maintenant par identifiant, avec un plafond commun de 30 essais par minute vérifié avant la lecture du corps. Les compteurs expirés sont purgés et leur nombre est borné.
- **Sessions d’un compte remplaçant celles des autres.** FabCore garde 32 sessions. Au-delà, la plus ancienne était fermée, quel que soit son compte. Un compte qui ouvre des sessions en série remplace désormais d’abord ses propres sessions.

## Limites acceptées

- FabCore n’identifie pas l’adresse du client : derrière un proxy inverse, tous les clients partagent la même adresse. Le plafond commun de connexion peut donc retarder d’une minute la connexion pendant un afflux d’essais. Pour un accès distant, appliquer aussi la limitation du proxy inverse ou du VPN ([REVERSE-PROXY.md](REVERSE-PROXY.md)).
- Un administrateur peut enregistrer n’importe quelle adresse du réseau privé comme machine. C’est nécessaire pour un atelier en LAN ; le rôle administrateur doit rester réservé.
- Les sessions sont gardées en mémoire : un redémarrage du service les ferme (recette R13.2).
- Les secrets sont stockés en clair dans `state.json` ou PostgreSQL, sauf les secrets TOTP et le secret client OIDC, chiffrés. Protéger le dossier de données, la base et leurs sauvegardes.

## Reste à vérifier

- Recette R13.4 sur l’installation réelle derrière le proxy inverse : essais sur un identifiant fictif, puis connexion de l’administrateur.
- MVP-12.2 à 12.4 : non-régression des parcours, responsive et i18n, accessibilité WCAG 2.2 AA.
