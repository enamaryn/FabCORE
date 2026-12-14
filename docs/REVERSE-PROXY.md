# FabCore en HTTPS derrière un reverse proxy

MVP-03.6. Ce guide publie FabCore sur une adresse HTTPS, par exemple `https://fabcore.example.fr`, derrière Zoraxy, Caddy ou Nginx. Le proxy termine TLS et transmet en HTTP vers FabCore sur le réseau local. Pour un simple essai, le [tunnel SSH](../poc/README.md#4-ouvrir-linterface) suffit et ne demande aucun de ces réglages.

```text
navigateur ──HTTPS──> reverse proxy (certificat) ──HTTP──> FabCore 192.168.1.20:3000
```

## Régler FabCore

Dans le service systemd (`systemctl edit fabcore`, section `[Service]`) ou dans le fichier `FABCORE_CONFIG` :

```ini
Environment=FABCORE_ORIGIN=https://fabcore.example.fr
Environment=FABCORE_HOST=192.168.1.20
Environment=FABCORE_PORT=3000
```

- `FABCORE_ORIGIN` est l’adresse exacte tapée dans le navigateur : schéma, nom et port s’il n’est pas 443, sans chemin ni `/` final. FabCore en déduit l’hôte accepté, les cookies `Secure` et l’URL de retour OIDC (`https://fabcore.example.fr/api/oidc/callback`, à déclarer dans [Pocket ID](../poc/README.md#connexion-oidc-avec-pocket-id)).
- `FABCORE_HOST` est l’adresse d’écoute joignable par le proxy (`0.0.0.0` pour toutes les interfaces). Hors boucle locale, FabCore refuse de démarrer sans origine HTTPS.
- Redémarrer : `systemctl restart fabcore`, puis `fabcore doctor`.

Le port 3000 ne doit être joignable que par le proxy : pare-feu du LXC ou de Proxmox, par exemple `nft add rule inet filter input ip saddr != <IP du proxy> tcp dport 3000 drop` (adapter à la table existante). Le trafic entre le proxy et FabCore n’est pas chiffré : le garder sur un réseau de confiance.

## Ce que le proxy doit respecter

| Exigence | Pourquoi | Symptôme si absent |
| --- | --- | --- |
| Transmettre l’en-tête `Host` tel quel (`fabcore.example.fr`) | FabCore refuse tout autre hôte, contre le rebinding DNS | `421` sur toutes les pages, `fabcore doctor` : « le reverse proxy remplace l’en-tête Host » |
| Transmettre l’en-tête `Origin` du navigateur | Les écritures vérifient l’origine | `403 origin` sur les connexions, envois et commandes |
| Accepter des corps de 512 Mo | Envoi de fichiers G-code, 3MF ou laser | `413` à l’envoi d’un gros fichier |
| Ne pas mettre en tampon `/api/events` et laisser la connexion ouverte (maintien toutes les 15 s) | Temps réel SSE | Mises à jour par paquets, ou coupures et reconnexions toutes les minutes |
| Laisser durer les flux caméra (`/api/machines/{id}/camera`, flux MJPEG sans longueur) | Caméra en direct | Image figée ou coupée après le délai du proxy |
| Pas de cache sur `/api` | Données de session et de machines | Écrans périmés ; FabCore envoie déjà `Cache-Control: no-store` |

FabCore n’utilise ni WebSocket ni les en-têtes `X-Forwarded-*`, et ne relève pas l’adresse IP des clients. Les protections d’accès du proxy (authentification devant FabCore, filtrage par IP, limitation de débit) restent possibles. Elles ne doivent bloquer ni `/api/oidc/callback` ni `/api/health`, et une limitation de débit doit laisser passer le temps réel et les caméras.

## Zoraxy

Réglages vérifiés dans le code de Zoraxy 3.3.6 ([tobychui/zoraxy](https://github.com/tobychui/zoraxy)). Les intitulés sont ceux de l’interface anglaise.

1. **HTTP Proxy → New Proxy Rule** : *Matching Keyword / Domain* `fabcore.example.fr`, *Target IP Address or Domain Name with port* `192.168.1.20:3000`, *Proxy Target require TLS Connection* décoché.
2. **TLS / SSL certificates** : obtenir le certificat du domaine par ACME, puis activer HTTPS sur le port 443. La redirection HTTP vers HTTPS se règle dans les options globales.
3. **En-tête Host** : Zoraxy transmet l’hôte demandé par défaut. Dans **Custom Headers** de la règle, laisser **Overwrite Host Header** vide.
4. **Taille des envois** : Zoraxy n’impose pas de limite au corps des requêtes. Aucun réglage n’est nécessaire.
5. **Temps réel et caméras** : Zoraxy envoie aussitôt les réponses `text/event-stream` et celles sans longueur annoncée (flux MJPEG). Ne pas cocher **Disable Chunked Transfer Encoding**. Garder le délai d’écriture global à 0, valeur par défaut de l’option de lancement `-writetimeout`. Une valeur non nulle coupe le SSE et les caméras au bout de ce délai.
6. **Supervision** : cocher **Monitor Uptime**, puis dans *Advanced Settings* saisir *Health-check URI* `/api/health`, méthode `GET` ou `HEAD`. Zoraxy interroge directement `192.168.1.20:3000`. `/api/health` répond même avec cet hôte, alors que `/` répondrait `421` et ferait apparaître FabCore hors ligne. Un `503` signale un stockage inaccessible (`fabcore logs --errors`).
7. **Access / Exploits Prevention** : **Block Common Exploits** peut rester actif, car il examine l’adresse et l’agent utilisateur, pas le contenu des envois. *Authentication Provider* : **None**, car FabCore gère ses comptes, son 2FA et Pocket ID. *Require Rate Limit* : laisser décoché ou prévoir large.

Si un Nginx tourne aussi dans le LXC entre Zoraxy et FabCore, chaque étage doit respecter le tableau : voir ci-dessous pour Nginx.

## Caddy

Caddy conserve `Host` et `Origin`, n’a pas de limite de corps par défaut et envoie le SSE sans tampon.

```caddyfile
fabcore.example.fr {
	reverse_proxy 192.168.1.20:3000
}
```

## Nginx

À intégrer au bloc `server` existant, sans recréer le site à l’aveugle. Vérifier avec `nginx -t`, puis `systemctl reload nginx`.

```nginx
client_max_body_size 512m;

location / {
	proxy_pass http://192.168.1.20:3000;
	proxy_http_version 1.1;
	proxy_set_header Host $host;
	proxy_read_timeout 1h;   # SSE et caméras ; FabCore désactive le tampon par X-Accel-Buffering: no
	proxy_send_timeout 1h;
	proxy_request_buffering off;
}
```

Avec `proxy_set_header Host $proxy_host` ou sans directive `Host`, Nginx envoie l’adresse de FabCore : réponse `421`.

## Vérifier

1. `fabcore doctor` sur le serveur. La ligne « Accès public » interroge `https://fabcore.example.fr/api/session` à travers le proxy. Elle vérifie le certificat et la transmission de l’hôte, et signale un `421`. Si le serveur ne résout pas le nom public, la ligne le dit. Faire alors le point 2 depuis un poste.
2. Depuis un poste : `curl -sS https://fabcore.example.fr/api/health` doit répondre `"status":"ok"`, et `curl -sSI https://fabcore.example.fr/app` donner un `200`.
3. Navigateur : connexion locale, et Pocket ID si configuré. Une machine en impression doit se mettre à jour sans recharger la page (SSE). Envoyer un fichier de plus de 10 Mo, ouvrir une caméra plus de 2 minutes, puis se déconnecter.

## Dépannage

| Réponse | Cause probable | Correction |
| --- | --- | --- |
| `421` | `Host` réécrit par le proxy, ou `FABCORE_ORIGIN` différent de l’adresse tapée | Transmettre `Host` tel quel ; aligner `FABCORE_ORIGIN` (port compris) |
| `403 origin` | `Origin` supprimé ou réécrit, ou page ouverte par une autre adresse | Ne pas toucher `Origin` ; utiliser l’adresse de `FABCORE_ORIGIN` |
| `413` | Limite de corps d’un des proxys | `client_max_body_size 512m` (Nginx), ou réglage équivalent sur chaque étage |
| `502` / `504` | FabCore arrêté, mauvaise adresse ou port filtré | `fabcore doctor`, `fabcore logs --errors`, `curl http://192.168.1.20:3000/api/health` depuis le proxy |
| Temps réel par paquets | Tampon du proxy sur `/api/events` | Désactiver le tampon pour ce chemin |
| Caméra ou temps réel coupés après un délai fixe | Délai d’écriture ou de lecture du proxy | `proxy_read_timeout 1h` (Nginx), `-writetimeout 0` (Zoraxy) |
| Retour Pocket ID refusé | URL de retour différente de `FABCORE_ORIGIN` | Déclarer `https://fabcore.example.fr/api/oidc/callback` dans Pocket ID |
