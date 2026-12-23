#!/usr/bin/env bash
# Banc d'essai OrcaSlicer en ligne de commande (étude MVP-13b.1).
# Voir docs/research/SLICER-ORCASLICER.md. Aucun accès réseau, aucune machine contactée.
#
# Usage : run.sh <étiquette> <vCPU|max> <mémoire|max> <p2s|cc2> <modèle> [options OrcaSlicer…]
# Variables : ORCA_IMAGE (image contenant /opt/orcaslicer), PROFILES (resources/profiles du
# dépôt OrcaSlicer à la même version), MODELS (dossier des modèles), OUT (dossier des résultats).
set -euo pipefail
label=$1 cpus=$2 mem=$3 printer=$4 model=$5
shift 5
here=$(cd "$(dirname "$0")" && pwd)
image=${ORCA_IMAGE:-linuxserver/orcaslicer:amd64-v2.5.4-ls60}
profiles=${PROFILES:?chemin de resources/profiles}
models=${MODELS:?dossier des modèles}
out="${OUT:?dossier des résultats}/$label"
mkdir -p "$out"
case $printer in
  p2s)
    settings="/profiles/BBL/machine/Bambu Lab P2S 0.4 nozzle.json;/profiles/BBL/process/0.20mm Standard @BBL P2S.json"
    filament="/profiles/BBL/filament/Bambu PLA Basic @BBL P2S.json" ;;
  cc2)
    settings="/profiles/Elegoo/machine/ECC2/Elegoo Centauri Carbon 2 0.4 nozzle.json;/profiles/Elegoo/process/ECC2/0.20mm Standard @Elegoo CC2 0.4 nozzle.json"
    filament="/profiles/Elegoo/filament/ECC2/Elegoo PLA Basic @ECC2.json" ;;
  *) echo "imprimante inconnue : $printer" >&2; exit 2 ;;
esac
limits=()
[ "$cpus" != max ] && limits+=(--cpus="$cpus")
[ "$mem" != max ] && limits+=(--memory="$mem" --memory-swap="$mem")
status=0
docker run --rm --network none "${limits[@]}" \
  -v "$profiles:/profiles:ro" -v "$models:/models:ro" -v "$out:/out" -v "$here/measure.py:/measure.py:ro" \
  --entrypoint /lsiopy/bin/python3 "$image" /measure.py "$label" \
  /opt/orcaslicer/AppRun --datadir /tmp/dd --load-settings "$settings" --load-filaments "$filament" \
  --slice 0 --arrange 1 --orient 0 --outputdir /out --export-statistics "$@" "/models/$model" \
  >"$out/log.txt" 2>&1 || status=$?
grep '^MEASURE ' "$out/log.txt" | tail -1 | cut -c9- || true
exit "$status"
