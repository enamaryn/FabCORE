#!/usr/bin/env bash
# Recette jetable. Ne jamais utiliser le projet ni les volumes de l'installation.
set -euo pipefail
cd "$(dirname "$0")/.."
project="fabcore-test-$(openssl rand -hex 8)"
export FABCORE_ORIGIN=https://fabcore.test FABCORE_BIND=127.0.0.1 FABCORE_HTTP_PORT=0
POSTGRES_PASSWORD=$(openssl rand -hex 32)
FABCORE_DB_PASSWORD=$(openssl rand -hex 32)
export POSTGRES_PASSWORD FABCORE_DB_PASSWORD
dc() { docker compose --env-file /dev/null -f compose.yaml -p "$project" "$@"; }
trap 'dc down -v --rmi local' EXIT
dc config -q
dc up --build --wait --wait-timeout 180
base() { printf 'http://%s' "$(dc port fabcore 3000)"; }
request() { curl -fsS --max-time 10 -H 'Host: fabcore.test' -H "Origin: $FABCORE_ORIGIN" "$(base)$1" "${@:2}"; }
request /api/health | grep -q '"storage":"ok"'
request /app | grep -qi '<!doctype html>'
test "$(dc exec -T fabcore id -un)" = node
dc exec -T fabcore sh -ec 'ffmpeg -version >/dev/null; touch /data/persistent'
if dc logs fabcore | grep 'Jeton d’activation' >/dev/null; then exit 1; fi
token=$(dc exec -T fabcore node scripts/admin.mjs setup-token rotate | awk 'NR==1 {print $NF}')
password=$(openssl rand -hex 20)
printf '{"username":"atelier","password":"%s","token":"%s"}' "$password" "$token" |
  request /api/setup -H 'Content-Type: application/json' --data-binary @- | grep -q '"authenticated":true'
dc down
dc up --wait --wait-timeout 180
dc exec -T fabcore test -f /data/persistent
printf '{"username":"atelier","password":"%s"}' "$password" |
  request /api/login -H 'Content-Type: application/json' --data-binary @- | grep -q '"authenticated":true'
echo 'OK · FabCore Compose, activation et persistance après recréation'
