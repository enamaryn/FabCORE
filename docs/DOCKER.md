# FabCore Community avec Docker Compose

Cible secondaire pour une **installation neuve**. Le LXC Debian reste la cible principale. Cette pile ne reprend pas automatiquement une installation existante. Ne jamais démarrer deux instances sur la même base ou sur les mêmes machines.

## Première installation

Prévoir Docker Engine avec Compose v2 récent (`up --wait`), Git, OpenSSL, un accès aux registres pour construire l’image et un [reverse proxy HTTPS](REVERSE-PROXY.md). Depuis la racine d’un clone, remplacer le domaine par celui du proxy. Créer le fichier une seule fois.

```bash
(
  set -eC
  umask 077
  {
    echo 'FABCORE_ORIGIN=https://fabcore.exemple.fr'
    echo "POSTGRES_PASSWORD=$(openssl rand -hex 32)"
    echo "FABCORE_DB_PASSWORD=$(openssl rand -hex 32)"
  } > .env
)
docker compose config -q
docker compose up -d --build --wait
docker compose ps
docker compose exec fabcore node scripts/admin.mjs setup-token rotate
```

Ouvrir l’origine HTTPS, saisir le jeton à usage unique sous 15 minutes et suivre l’assistant. Relancer la dernière commande si le jeton expire. Il est masqué dans les journaux. Conserver `.env` hors de Git et des tickets. La sortie complète de `docker compose config` contient les secrets. Modifier les mots de passe dans le fichier ne les change pas dans une base déjà initialisée.

Le proxy local cible `http://127.0.0.1:3000` et transmet le nom public dans Host. Pour Zoraxy sur un autre LXC, ajouter dans `.env` la ligne `FABCORE_BIND=192.168.1.20` en remplaçant l’adresse par celle de l’hôte Docker, limiter l’accès au proxy sur le réseau et viser cette adresse depuis Zoraxy. Le port se règle avec `FABCORE_HTTP_PORT`. Contrôler `/api/health` via HTTPS et tester les événements et caméras via le proxy. Le réseau bridge peut limiter la découverte par diffusion. Ajouter les machines par IP LAN si nécessaire.

## Exploitation et retour arrière

- `docker compose logs --tail 100 fabcore` et `docker compose ps` pour le diagnostic. PostgreSQL 16 reste interne. FabCore utilise un rôle dédié et attend que la base réponde.
- `docker compose down` conserve les volumes nommés `postgres` et `data`. Garder le même nom de projet et de répertoire. **Ne jamais ajouter `-v` sur l’installation**.
- Avant une mise à jour, hors fabrication, noter le commit avec `git rev-parse HEAD`, arrêter la pile avec `docker compose down`, puis sauvegarder ensemble les deux volumes à froid et `.env` sur un stockage protégé. Vérifier la restauration sur un hôte isolé des machines. Les fichiers contiennent des secrets.
- Passer au commit choisi, relancer `docker compose up -d --build --wait`, vérifier santé, connexion et parc. En cas d’échec, arrêter la pile, revenir au commit précédent, restaurer les deux volumes et la configuration de la même sauvegarde avant de relancer. Le script de mise à jour systemd et son retour automatique concernent le LXC.
- Pour rejouer la recette automatisée, lancer `bash scripts/test-compose.sh` sur un hôte de test. Elle crée puis retire son propre projet et ses volumes, sans utiliser le fichier `.env` local. Elle ne valide ni le proxy réel ni le matériel.
