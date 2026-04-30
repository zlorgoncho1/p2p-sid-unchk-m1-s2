#!/usr/bin/env sh
set -eu
# Génère les PNG PlantUML dans docs/generated/ (usage interne / maintenance).
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
mkdir -p "$ROOT/docs/generated"
rm -rf "$ROOT/docs/uml/docs"
docker run --rm -v "$ROOT:/work" -w /work/docs/uml plantuml/plantuml:latest \
  -tpng -o ../generated ./*.puml
echo "PNG générés dans docs/generated/"
