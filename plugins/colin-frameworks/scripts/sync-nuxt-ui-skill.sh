#!/usr/bin/env bash
# Rebuild skills/nuxt-ui from the official skill in github.com/nuxt/ui, then
# reapply the local frontmatter, appendix and local/ references from vendor/nuxt-ui.
#
# Usage: sync-nuxt-ui-skill.sh [branch-or-tag]   (default: v4, upstream's default branch)
set -Eeuo pipefail

REF="${1:-v4}"
PLUGIN_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DEST="$PLUGIN_DIR/skills/nuxt-ui"
VENDOR="$PLUGIN_DIR/vendor/nuxt-ui"
TMP="$(mktemp -d "${TMPDIR:-/tmp}/nuxt-ui-skill.XXXXXX")"
trap 'rm -rf "$TMP"' EXIT

git clone --quiet --depth 1 --branch "$REF" https://github.com/nuxt/ui.git "$TMP/ui"
SHA="$(git -C "$TMP/ui" rev-parse HEAD)"
SRC="$TMP/ui/skills/nuxt-ui"
[[ -f "$SRC/SKILL.md" ]] || { echo "No skills/nuxt-ui/SKILL.md at $REF" >&2; exit 1; }

rm -rf "$DEST"
mkdir -p "$DEST"
cp -R "$SRC/." "$DEST/"
cp "$TMP/ui/LICENSE.md" "$DEST/LICENSE"
cp -R "$VENDOR/local" "$DEST/local"

{
  cat "$VENDOR/frontmatter.md"
  # Upstream body without its own frontmatter.
  awk 'n >= 2 { print; next } /^---[[:space:]]*$/ { n++ }' "$SRC/SKILL.md"
  cat "$VENDOR/SKILL-append.md"
  printf '\nUpstream: [nuxt/ui `skills/nuxt-ui`](https://github.com/nuxt/ui/tree/%s/skills/nuxt-ui) at `%s`. License: [LICENSE](LICENSE).\n' "$SHA" "$SHA"
} > "$DEST/SKILL.md"

# Flag local entries that upstream has started covering, so the local list can be trimmed.
covered=()
while IFS= read -r api; do
  grep -rqF -- "$api" "$SRC" && covered+=("$api")
done < <(awk '/^## Not yet in the upstream skill index/ { on = 1; next } /^## / { on = 0 }
  on && /^\| `/ { split($0, c, "`"); print c[2] }' "$VENDOR/local/recent-additions.md" | sed 's/().*//')
if ((${#covered[@]})); then
  echo "Upstream now mentions: ${covered[*]}. Move them out of the first table in vendor/nuxt-ui/local/recent-additions.md." >&2
fi

echo "Synced nuxt-ui skill from nuxt/ui $REF ($SHA)."
