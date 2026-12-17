#!/bin/bash
# Renders new or changed diagrams/<name>.<lang>.dot to content/<lang>/img/<name>.png at 192 dpi. Needs Graphviz.
SP="$(cd "$(dirname "$0")/.." && pwd)"
for f in "$SP"/diagrams/*.dot; do
  b=$(basename "$f" .dot); name=${b%.*}; lang=${b##*.}
  out="$SP/content/$lang/img/$name.png"
  if [ ! -f "$out" ] || [ "$f" -nt "$out" ]; then
    dot -Tpng -Gdpi=192 "$f" -o "$out" || echo "FAILED $f"
  fi
done
