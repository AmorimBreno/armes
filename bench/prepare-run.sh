#!/usr/bin/env bash
# Cria uma pasta isolada para uma execução: bench/prepare-run.sh <basic|medium> <destino>
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
task="$1"; dest="$2"
rm -rf "$dest"; mkdir -p "$dest"
cp -r "$here/tasks/$task/template/." "$dest/"
cp "$here/tasks/$task/TASK.md" "$dest/TASK.md"
