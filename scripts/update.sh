#!/usr/bin/env bash
# Changement de version du code (MVP-03.4), appelé par `fabcore update` et `fabcore rollback`.
#   (sans option)  avance vers GitHub main ; FABCORE_UPDATE_BACKUP = sauvegarde prise juste avant.
#   --check        compare la version installée à GitHub main, sans rien modifier.
#   --rollback     revient à la version d'avant la dernière mise à jour et remet sa sauvegarde.
# Après redémarrage, la nouvelle version doit répondre 200 sur /api/health (FABCORE_HEALTH_URL, hôte FABCORE_HEALTH_HOST)
# dans FABCORE_UPDATE_WAIT secondes ; sinon retour automatique au code et aux données d'avant.
set -euo pipefail

cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
service=${FABCORE_SERVICE:-fabcore}
wait_seconds=${FABCORE_UPDATE_WAIT:-90}
current=$(git rev-parse HEAD)
mode=update

case "${1:-}" in
  --check)
    if (( $# != 1 )); then exit 2; fi
    remote=$(git ls-remote --exit-code origin refs/heads/main)
    printf 'Installée : %s\nGitHub main : %s\n' "$current" "${remote%%$'\t'*}"
    exit 0
    ;;
  --rollback) if (( $# == 1 )); then mode=rollback; else exit 2; fi ;;
  '') if (( $# == 0 )); then :; else exit 2; fi ;;
  *) echo 'Usage : fabcore-update [--check]' >&2; exit 2 ;;
esac

git_dir=$(git rev-parse --absolute-git-dir)
# Dernière mise à jour réussie : version précédente, version installée, sauvegarde prise avant.
record="$git_dir/fabcore-last-update"
field() { sed -n "s/^$1=//p" "$record" | head -n 1; }
exec 9>"$git_dir/fabcore-update.lock"
flock -n 9 || { echo 'Une mise à jour est déjà en cours.' >&2; exit 1; }
current=$(git rev-parse HEAD)
branch=$(git branch --show-current)
if [[ -n $(git status --porcelain) || ( -n $branch && $branch != main ) ]]; then
  echo 'Utilisez une installation sans modifications locales, sur main ou en HEAD détachée.' >&2
  exit 1
fi

if [[ $mode == update ]]; then
  archive=${FABCORE_UPDATE_BACKUP:-}
  git fetch origin refs/heads/main
  target=$(git rev-parse FETCH_HEAD)
  if [[ $target == "$current" ]]; then
    echo 'FabCore est déjà à jour.'
    exit 0
  fi
  if [[ -n $branch ]] && ! git merge-base --is-ancestor "$current" "$target"; then
    echo 'La branche locale main ne peut pas avancer directement vers GitHub main.' >&2
    exit 1
  fi
else
  [[ -r $record ]] || { echo 'Aucune mise à jour enregistrée : rien à annuler (fabcore restore pour une sauvegarde).' >&2; exit 1; }
  target=$(field previous)
  archive=$(field backup)
  if [[ $(field target) != "$current" ]]; then
    echo "La version installée n’est plus celle de la dernière mise à jour : retour arrière refusé." >&2
    exit 1
  fi
  git cat-file -e "$target^{commit}" 2>/dev/null || { echo "Version précédente $target introuvable dans le dépôt local." >&2; exit 1; }
  if [[ -n $archive && ! -f $archive ]]; then
    echo "Sauvegarde d’avant la mise à jour introuvable : $archive" >&2
    exit 1
  fi
fi

stage=$(mktemp -d "$git_dir/fabcore-update.XXXXXXXX")
trap 'if [[ ! -e "$stage/previous" ]]; then rm -rf -- "$stage"; fi' EXIT
git show "$target:package.json" > "$stage/package.json"
git show "$target:package-lock.json" > "$stage/package-lock.json"
npm ci --include=dev --prefix "$stage" --no-audit --no-fund
mkdir -p -- "$stage/node_modules"

own_service() {
  [[ $service != none ]] && command -v systemctl >/dev/null &&
    [[ $(systemctl show "$service" -p WorkingDirectory --value 2>/dev/null) == "$PWD" ]]
}
restart=false
if own_service && systemctl is-active --quiet "$service"; then restart=true; fi

# La version démarrée répond-elle ? HTTP si possible, sinon service resté actif quelques secondes.
healthy() {
  local deadline=$((SECONDS + wait_seconds))
  if [[ -z ${FABCORE_HEALTH_URL:-} ]] || ! command -v curl >/dev/null; then
    sleep 5
    systemctl is-active --quiet "$service"
    return
  fi
  local code
  while (( SECONDS < deadline )); do
    if systemctl is-active --quiet "$service"; then
      code=$(curl -sS -o /dev/null -w '%{http_code}' --max-time 5 -H "Host: ${FABCORE_HEALTH_HOST:-127.0.0.1}" "$FABCORE_HEALTH_URL" 2>/dev/null || true)
      [[ $code == 200 ]] && return 0
      # Version sans /api/health (avant MVP-03.5, ex. retour arrière) : l'état de session suffit.
      if [[ $code == 404 ]] && curl -fsS --max-time 5 -H "Host: ${FABCORE_HEALTH_HOST:-127.0.0.1}" "${FABCORE_HEALTH_URL%/api/health}/api/session" >/dev/null 2>&1; then
        return 0
      fi
    fi
    sleep 2
  done
  return 1
}

# Code et dépendances de $target en place ; node_modules actuel gardé dans $stage/previous.
switch_code() {
  if [[ -n $branch ]]; then
    if [[ $mode == update ]]; then git merge --ff-only "$target" || return 1; else git reset --keep "$target" || return 1; fi
  else
    git switch --detach "$target" || return 1
  fi
  if [[ -e node_modules ]]; then mv -T -- node_modules "$stage/previous" || return 1; fi
  mv -T -- "$stage/node_modules" node_modules || return 1
}

# Remet le code et les dépendances de $current.
restore_code() {
  if [[ -e "$stage/previous" || ! -e "$stage/node_modules" ]]; then
    rm -rf -- node_modules
  fi
  if [[ -e "$stage/previous" ]]; then
    mv -T -- "$stage/previous" node_modules
  fi
  git reset --keep "$current"
}

restore_data() { bash scripts/fabcore.sh restore "$archive" --yes; }

if [[ $mode == update ]]; then
  started=false
  # Échec : code d'avant ; si la nouvelle version a démarré (migrations possibles), données d'avant aussi.
  rollback() {
    if "$started"; then systemctl stop "$service" || true; fi
    restore_code
    if "$started"; then
      if [[ -n $archive ]]; then
        echo "Nouvelle version sans réponse : retour aux données d’avant la mise à jour ($archive)." >&2
        restore_data || echo "Restauration impossible : la relancer avec fabcore restore $archive" >&2
      else
        echo 'Aucune sauvegarde (--no-backup) : si la base a été migrée, restaurer une sauvegarde (fabcore backups).' >&2
      fi
    fi
    if "$restart"; then systemctl restart "$service" || true; fi
    echo 'Mise à jour interrompue, version précédente rétablie.' >&2
    exit 1
  }
  switch_code || rollback
  if "$restart"; then
    started=true
    systemctl restart "$service" || rollback
    healthy || rollback
  else
    echo 'Pour relancer FabCore dans le terminal, utilisez bash scripts/install.sh depuis son dossier.'
  fi
  rm -rf -- "$stage/previous"
  umask 077
  printf 'previous=%s\ntarget=%s\nbackup=%s\ndate=%s\n' "$current" "$target" "$archive" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > "$record.tmp"
  mv -T -- "$record.tmp" "$record"
  printf 'FabCore mis à jour : %s\n' "$target"
  echo 'Retour possible à la version précédente : fabcore rollback'
  exit 0
fi

# Retour arrière manuel : service arrêté, code d'avant, sauvegarde d'avant, redémarrage contrôlé.
if "$restart"; then systemctl stop "$service"; fi
undo() {
  restore_code
  if "$restart"; then systemctl start "$service" || true; fi
  echo "Retour arrière annulé : version $current conservée." >&2
  exit 1
}
switch_code || undo
if [[ -n $archive ]]; then
  restore_data || undo
else
  echo 'Aucune sauvegarde associée (mise à jour avec --no-backup) : seul le code revient en arrière.' >&2
fi
rm -rf -- "$stage/previous" "$record"
if "$restart"; then
  systemctl start "$service"
  if ! healthy; then
    echo "Version $target remise en place mais sans réponse HTTP : journalctl -u $service -n 100" >&2
    exit 1
  fi
else
  echo 'Pour relancer FabCore dans le terminal, utilisez bash scripts/install.sh depuis son dossier.'
fi
printf 'Version précédente rétablie : %s\n' "$target"
