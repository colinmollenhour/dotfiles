#!/usr/bin/env bash
# Integration test. Requires the LikeC4 compiler described in the whiteboard skill.
set -euo pipefail
skill="$(cd "$(dirname "$0")/../plugins/whiteboard/skills/whiteboard" && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
cp "$skill"/examples/dispatch.{html,c4} "$tmp/"
echo 'invalid model' > "$tmp/neighbor.c4"
build() {
  "$skill/scripts/whiteboard" publish dispatch --dir "$tmp" --out "$tmp/index.html" "$@"
}
build
grep -q 'likec4-view view-id="booking"' "$tmp/index.html"
grep -q 'Shipment ledger' "$tmp/index.html"
grep -q 'new DecompressionStream' "$tmp/index.html"
grep -q 'likec4-viewer-1.61.1.js.gz' "$tmp/index.html"
test "$(wc -c < "$tmp/index.html")" -lt 100000
python3 - "$tmp/index.html" <<'PYMODEL'
import json, pathlib, re, sys
html = pathlib.Path(sys.argv[1]).read_text()
model = json.loads(re.search(r'id="likec4-model">(.*?)</script>', html, re.S)[1])
assert model['_stage'] == 'layouted'
assert set(model['views']) == {'index', 'inside', 'booking'}
PYMODEL
build --standalone
grep -q 'Shipment ledger' "$tmp/index.html"
if grep -Eq '/_wb/events|(src|href)="/_wb/|cdn.jsdelivr.net/fontsource|colin-static.t3.tigrisfiles.io' "$tmp/index.html"; then
  echo 'Unexpected runtime dependency in the standalone demo' >&2
  exit 1
fi
cp "$tmp/index.html" "$tmp/good"
cp "$tmp/neighbor.c4" "$tmp/dispatch.c4"
if build > "$tmp/errors" 2>&1; then
  echo 'Invalid model was published' >&2
  exit 1
fi
grep -Ei -q "invalid|Command failed: .*likec4 validate" "$tmp/errors"
cmp "$tmp/good" "$tmp/index.html"
