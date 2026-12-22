# Sécurité

## Signaler une vulnérabilité

Ne pas ouvrir d’issue publique avec des détails exploitables. Utiliser le signalement privé de GitHub : onglet **Security**, puis **Report a vulnerability**. S’il n’est pas proposé, ouvrir une issue courte sans détail technique pour demander un canal privé.

Indiquer la version ou le commit, le mode d’installation, les étapes de reproduction et l’impact. Ne joindre ni secret, ni `state.json`, ni journal contenant des adresses ou identifiants réels.

## Versions suivies

FabCore est en phase MVP. Seule la branche `main` reçoit des corrections. La release « POC v0 » est une référence figée, sans correctif.

## Modèle de déploiement

FabCore est prévu pour un serveur du réseau local de l’atelier, par exemple un conteneur LXC. Il n’est pas conçu pour être exposé directement à Internet. Pour un accès distant, utiliser un VPN ou un proxy inverse HTTPS avec authentification.

Le serveur détient des secrets qui permettent de piloter des machines : codes d’accès LAN, clés API, secrets TOTP chiffrés et secret client OIDC. Protéger le répertoire de données (`FABCORE_DATA`, dont `state.json`, `oidc.key` et `totp.key`), la base PostgreSQL et leurs sauvegardes comme des secrets.

## Garanties attendues

- Les secrets restent côté serveur. Ils ne sont renvoyés ni au navigateur ni écrits dans le journal.
- Les écritures et commandes machine sont vérifiées côté serveur : l’administrateur gère tout, l’opérateur pilote seulement les machines et types de commande qui lui sont attribués, l’observateur est en lecture seule.
- Chaque écriture exige l’origine publique exacte de FabCore (protection CSRF) et un hôte connu. Les tentatives de connexion sont limitées par identifiant.
- Les adresses de machine sont limitées aux réseaux privés ; les redirections HTTP vers une autre origine sont refusées.
- Aucune commande machine n’est rejouée automatiquement après une perte de réponse ou une reconnexion.
- L’arrêt d’urgence logiciel dépend du réseau et du firmware : il ne remplace pas un dispositif d’arrêt matériel.

Un écart à l’une de ces garanties est une vulnérabilité à signaler.

Le dernier audit, ses preuves et ses limites acceptées sont dans [docs/SECURITY-AUDIT.md](docs/SECURITY-AUDIT.md).
