#!/usr/bin/env sh
# Empaqueta los datos de la demo pública: exporta la base de desarrollo a JSON y lo comprime en
# data/halito-demo-data.tar.gz, listo para subir a la release «demo» de GitHub. Cloudflare Pages
# lo descarga al compilar la web (ver docs/despliegue.md).
set -eu

OUT=${1:-data/halito-demo-data.tar.gz}
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT

(cd backend && uv run halito export "$WORK/data")
mkdir -p "$(dirname "$OUT")"
tar -czf "$OUT" -C "$WORK/data" .
echo "Datos de la demo: $OUT ($(du -h "$OUT" | cut -f1))"
