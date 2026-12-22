#!/usr/bin/env bash
set -Eeuo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
INSTALLER="$ROOT_DIR/install.sh"
TEST_ROOT="$(mktemp -d "${TMPDIR:-/tmp}/colin-dotfiles-install-test.XXXXXX")"
trap 'rm -rf "$TEST_ROOT"' EXIT

assert_contains() {
  local output="$1" expected="$2"
  if [[ "$output" != *"$expected"* ]]; then
    printf 'Expected output to contain: %s\n\n%s\n' "$expected" "$output" >&2
    exit 1
  fi
}

assert_not_contains() {
  local output="$1" unexpected="$2"
  if [[ "$output" == *"$unexpected"* ]]; then
    printf 'Expected output not to contain: %s\n\n%s\n' "$unexpected" "$output" >&2
    exit 1
  fi
}

assert_file_missing() {
  local path="$1"
  if [[ -e "$path" || -L "$path" ]]; then
    printf 'Expected file not to exist: %s\n' "$path" >&2
    exit 1
  fi
}

assert_files_equal() {
  local expected="$1" actual="$2"
  if ! cmp -s "$expected" "$actual"; then
    printf 'Expected installed file to match source:\n  source: %s\n  installed: %s\n' "$expected" "$actual" >&2
    exit 1
  fi
}

run_install() {
  local home="$1"
  shift
  HOME="$home" XDG_DATA_HOME="$home/.local/share" "$INSTALLER" "$@" 2>&1
}

UNINSTALLER="$ROOT_DIR/uninstall.sh"

run_uninstall() {
  local home="$1"
  shift
  HOME="$home" XDG_DATA_HOME="$home/.local/share" "$UNINSTALLER" "$@" 2>&1
}

home="$TEST_ROOT/dotfiles-home"
mkdir -p "$home"

output="$(run_install "$home" --dotfiles --no-input --dry-run --quiet)"
assert_contains "$output" "Files that would be written (13):"
assert_contains "$output" "Would create: 13"
assert_file_missing "$home/.bashrc.colin"
assert_file_missing "$home/.local/share/colin-dotfiles/manifest"

output="$(run_install "$home" --dotfiles --no-input --quiet)"
assert_contains "$output" "Files written (13):"
assert_contains "$output" "Created: 13"
assert_contains "$output" "Replaced: 0"
assert_file_missing "$home/.paseo/orchestration-preferences.json"

output="$(run_install "$home" --dotfiles --no-input --quiet)"
assert_contains "$output" "Files written (0):"
assert_contains "$output" "Unchanged (same hash and mtime): 13"
assert_contains "$output" "Replaced: 0"

touch -d '2035-01-01 00:00:00 UTC' "$home/.config/starship.toml"
output="$(run_install "$home" --dotfiles --no-input --quiet)"
assert_contains "$output" "Files written (1):"
assert_contains "$output" "$home/.config/starship.toml"
assert_contains "$output" "Unchanged (same hash and mtime): 12"
assert_contains "$output" "Replaced: 1"

touch -d '2035-01-01 00:00:00 UTC' "$home/.config/docker-fzf.bash"
output="$(run_install "$home" --dotfiles --no-input --quiet)"
assert_contains "$output" "Files written (1):"
assert_contains "$output" "$home/.config/docker-fzf.bash"
assert_not_contains "$output" "Installing dotfiles"

printf '\n# local customization\n' >> "$home/.config/starship.toml"
output="$(run_install "$home" --dotfiles --no-input --quiet)"
assert_contains "$output" "Skipping file modified since the last install: $home/.config/starship.toml"
assert_contains "$output" "Files written (0):"
assert_contains "$output" "Unchanged (same hash and mtime): 12"
assert_contains "$output" "Replaced: 0"
assert_contains "$(<"$home/.config/starship.toml")" "# local customization"

# Source removed + dest unmodified → delete dest. Source removed + dest
# rewritten by another installer → leave dest and drop it from the manifest.
manifest="$home/.local/share/colin-dotfiles/manifest"
unmod_orphan="$home/.agents/skills/gone/SKILL.md"
mod_orphan="$home/.agents/skills/clickup/SKILL.md"
mkdir -p "$(dirname "$unmod_orphan")" "$(dirname "$mod_orphan")"
printf 'vanilla wrapper\n' > "$unmod_orphan"
printf 'cup skill v1.43.0\n' > "$mod_orphan"
printf '%s\t%s\t%s\n' "$(sha256sum "$unmod_orphan" | cut -d' ' -f1)" \
  ".claude/skills/gone/SKILL.md" "$unmod_orphan" >> "$manifest"
printf '%s\t%s\t%s\n' "$(printf 'old wrapper\n' | sha256sum | cut -d' ' -f1)" \
  ".claude/skills/clickup/SKILL.md" "$mod_orphan" >> "$manifest"

output="$(run_install "$home" --dotfiles --no-input --quiet)"
assert_file_missing "$unmod_orphan"
assert_contains "$output" "Stopped tracking $mod_orphan"
assert_contains "$output" "1 orphaned file(s) released from tracking (source removed, local copy kept)"
assert_contains "$(<"$mod_orphan")" "cup skill v1.43.0"
if grep -Fq "$unmod_orphan" "$manifest"; then
  printf 'Expected unmodified orphan to be dropped from the manifest: %s\n' "$unmod_orphan" >&2
  exit 1
fi
if grep -Fq "$mod_orphan" "$manifest"; then
  printf 'Expected modified orphan to be dropped from the manifest: %s\n' "$mod_orphan" >&2
  exit 1
fi

output="$(run_install "$home" --dotfiles --no-input --quiet)"
assert_not_contains "$output" "$mod_orphan"
assert_not_contains "$output" "Stopped tracking"
assert_contains "$(<"$mod_orphan")" "cup skill v1.43.0"

# --- Test uninstall dotfiles ---
output="$(run_install "$home" --bashrc --gitconfig --no-input --quiet)"
assert_contains "$(<"$home/.bashrc")" "source ~/.bashrc.colin"
assert_contains "$(<"$home/.gitconfig")" "path = ~/.gitconfig.colin"

output="$(run_uninstall "$home" --dotfiles --bashrc --gitconfig --force --no-input --quiet)"
assert_contains "$output" "Files removed ("
assert_file_missing "$home/.bashrc.colin"
assert_file_missing "$home/.gitconfig.colin"
assert_file_missing "$home/.paseo/orchestration-preferences.json"
assert_file_missing "$home/.bashrc"
assert_file_missing "$home/.gitconfig"
assert_file_missing "$home/.local/share/colin-dotfiles/manifest"

# --- Test that a stale install stamp (commit/date) alone is not a conflict ---
stamp_home="$TEST_ROOT/stamp-home"
mkdir -p "$stamp_home"
run_install "$stamp_home" --dotfiles --no-input --quiet >/dev/null
old_sha="0123456789abcdef0123456789abcdef01234567"
sed -i -E "s/\([0-9a-f]{40}\)/($old_sha)/; s/(Revision committed on ).*/\1Wed, 16 Sep 2026 15:04:13 +0000/" \
  "$stamp_home/.bashrc.colin"
output="$(run_install "$stamp_home" --dotfiles --no-input)"
assert_not_contains "$output" "Skipping"
assert_not_contains "$(<"$stamp_home/.bashrc.colin")" "$old_sha"

echo "# local edit" >> "$stamp_home/.bashrc.colin"
output="$(run_install "$stamp_home" --dotfiles --no-input)"
assert_contains "$output" "Skipping file modified since the last install: $stamp_home/.bashrc.colin"

# --- Test --bins install and uninstall ---
bins_home="$TEST_ROOT/bins-home"
mkdir -p "$bins_home"
output="$(run_install "$bins_home" --bins --no-input)"
assert_files_equal "$ROOT_DIR/bin/snip-upload.ts" "$bins_home/.local/bin/snip-upload"
[[ -x "$bins_home/.local/bin/snip-upload" ]] || { echo "snip-upload is not executable" >&2; exit 1; }
assert_contains "$output" "snip-upload auth"

output="$(run_install "$bins_home" --all --no-bins --no-input --dry-run --quiet)"
assert_not_contains "$output" ".local/bin/snip-upload"

if run_install "$bins_home" --bins --no-bins --no-input >/dev/null; then
  echo "--bins with --no-bins should fail" >&2
  exit 1
fi

output="$(run_uninstall "$bins_home" --bins --no-input --quiet)"
assert_file_missing "$bins_home/.local/bin/snip-upload"

agents_home="$TEST_ROOT/agents-home"
mkdir -p "$agents_home/.claude"
cp -p "$ROOT_DIR/.claude/settings.json" "$agents_home/.claude/settings.json"
cp -p "$ROOT_DIR/.claude/settings.json" "$agents_home/.claude/settings.json.bak"
backup_ctime="$(stat -c '%z' "$agents_home/.claude/settings.json.bak")"
output="$(run_install "$agents_home" --agents --no-input --dry-run --quiet)"
assert_contains "$output" "Files that would be written ("
assert_contains "$output" "$agents_home/.opencode/agents/megamind.md"
assert_file_missing "$agents_home/.opencode"
assert_file_missing "$agents_home/.local/share/colin-dotfiles/manifest"

output="$(run_install "$agents_home" --agents --no-input --quiet)"
assert_files_equal "$ROOT_DIR/plugins/megamind/agents/megamind.md" \
  "$agents_home/.claude/agents/megamind.md"
assert_files_equal "$ROOT_DIR/.opencode/agents/megamind.md" \
  "$agents_home/.opencode/agents/megamind.md"
assert_files_equal "$ROOT_DIR/plugins/colin-shipping/skills/many-brain-one-task/defaults.md" \
  "$agents_home/.claude/skills/many-brain-one-task/defaults.md"
assert_files_equal "$ROOT_DIR/plugins/colin-shipping/skills/many-brain-one-task/code-review.md" \
  "$agents_home/.claude/skills/many-brain-one-task/code-review.md"
assert_files_equal "$ROOT_DIR/plugins/colin-shipping/skills/many-brain-one-task/code-review.md" \
  "$agents_home/.agents/skills/many-brain-one-task/code-review.md"
assert_files_equal "$ROOT_DIR/plugins/megamind/skills/megamind/SKILL.md" \
  "$agents_home/.agents/skills/megamind/SKILL.md"
assert_files_equal "$ROOT_DIR/plugins/colin-shipping/skills/colin-review/SKILL.md" \
  "$agents_home/.agents/skills/colin-review/SKILL.md"
assert_files_equal "$ROOT_DIR/plugins/colin-shipping/skills/colin-review/SKILL.md" \
  "$agents_home/.claude/skills/colin-review/SKILL.md"
assert_file_missing "$agents_home/.claude/commands"
assert_file_missing "$agents_home/.opencode/commands"
assert_file_missing "$agents_home/.opencode/agents/colin-mbot-opus.md"
assert_file_missing "$agents_home/.claude/agents/colin-mbot-opus.md"
assert_files_equal "$ROOT_DIR/.opencode/agents/colin-mbot-read-only.md" \
  "$agents_home/.opencode/agents/colin-mbot-read-only.md"
assert_contains "$(<"$agents_home/.agents/skills/colin-review/agents/openai.yaml")" \
  "allow_implicit_invocation: false"
assert_file_missing "$agents_home/.agents/skills/gh-cli/agents/openai.yaml"
for workflow in full-send full-stop modernize catch-up; do
  for mirror in .claude/skills .agents/skills; do
    for asset in SKILL.md agents/openai.yaml LICENSE; do
      assert_files_equal "$ROOT_DIR/plugins/colin-shipping/skills/$workflow/$asset" \
        "$agents_home/$mirror/$workflow/$asset"
    done
  done
done
assert_files_equal "$ROOT_DIR/plugins/colin-shipping/skills/full-send/references/monitoring.md" \
  "$agents_home/.agents/skills/full-send/references/monitoring.md"
assert_file_missing "$agents_home/.gemini"
assert_contains "$output" "Unchanged (same hash and mtime): 2"

# Retire only unchanged, tracked copies even when their plugin source still exists.
manifest="$agents_home/.local/share/colin-dotfiles/manifest"
old_root="$agents_home/.config/opencode/agents"
mkdir -p "$agents_home/.claude/commands" "$old_root/nested"
for stale in "$old_root/nested/old.md" "$old_root/edited.md" "$agents_home/.claude/commands/colin-review.md"; do
  printf 'original\n' > "$stale"
  printf '%s\t%s\t%s\n' "$(sha256sum "$stale" | cut -d' ' -f1)" \
    "plugins/colin-shipping/skills/colin-review/SKILL.md" "$stale" >> "$manifest"
done
printf 'personal edit\n' >> "$old_root/edited.md"
printf 'mine\n' > "$old_root/personal.md"
ln -s "$old_root" "$agents_home/.config/opencode/command"
printf '%s\t%s\t%s\n' "$(sha256sum "$old_root/personal.md" | cut -d' ' -f1)" \
  "removed-source" "$agents_home/.config/opencode/command/personal.md" >> "$manifest"
output="$(run_install "$agents_home" --agents --no-input --dry-run --quiet)"
assert_contains "$(<"$old_root/nested/old.md")" "original"

output="$(run_install "$agents_home" --agents --no-input --quiet)"
assert_not_contains "$output" "$agents_home/.agents/skills/megamind/SKILL.md"
assert_not_contains "$output" "$agents_home/.claude/settings.json"
assert_not_contains "$output" "$agents_home/.claude/settings.local.json"
assert_files_equal "$ROOT_DIR/plugins/megamind/skills/megamind/SKILL.md" \
  "$agents_home/.agents/skills/megamind/SKILL.md"
assert_file_missing "$old_root/nested"
assert_contains "$(<"$old_root/personal.md")" "mine"
assert_contains "$(<"$old_root/edited.md")" "personal edit"
assert_not_contains "$(<"$manifest")" "$old_root/"
assert_file_missing "$agents_home/.claude/commands"
assert_file_missing "$agents_home/.opencode/commands"
if [[ "$(stat -c '%z' "$agents_home/.claude/settings.json.bak")" != "$backup_ctime" ]]; then
  printf 'Expected current settings backup not to be rewritten\n' >&2
  exit 1
fi

# Model-less read-only MBOT agent replaces per-model OpenCode colin-mbot-*.md files.
mbot_home="$TEST_ROOT/mbot-home"
mkdir -p "$mbot_home/.opencode/agents" "$mbot_home/.local/share/colin-dotfiles"
stale_opus="$mbot_home/.opencode/agents/colin-mbot-opus.md"
printf 'stale opus\n' > "$stale_opus"
printf '%s\t%s\t%s\n' "$(sha256sum "$stale_opus" | cut -d' ' -f1)" \
  ".opencode/agents/colin-mbot-opus.md" "$stale_opus" \
  > "$mbot_home/.local/share/colin-dotfiles/manifest"
output="$(run_install "$mbot_home" --agents --no-input --quiet)"
assert_file_missing "$stale_opus"
assert_files_equal "$ROOT_DIR/.opencode/agents/colin-mbot-read-only.md" \
  "$mbot_home/.opencode/agents/colin-mbot-read-only.md"

# Existing Claude opus is refreshed even without --with-opus (presence implies opt-in).
opus_home="$TEST_ROOT/opus-home"
mkdir -p "$opus_home/.claude/agents" "$opus_home/.local/share/colin-dotfiles"
stale_claude_opus="$opus_home/.claude/agents/colin-mbot-opus.md"
printf 'stale opus\n' > "$stale_claude_opus"
printf '%s\t%s\t%s\n' "$(sha256sum "$stale_claude_opus" | cut -d' ' -f1)" \
  ".claude/agents/colin-mbot-opus.md" "$stale_claude_opus" \
  > "$opus_home/.local/share/colin-dotfiles/manifest"
output="$(run_install "$opus_home" --agents --no-input --quiet)"
assert_files_equal "$ROOT_DIR/.claude/agents/colin-mbot-opus.md" "$stale_claude_opus"

output="$(run_install "$opus_home" --with-opus --agents --no-input --quiet)"
assert_files_equal "$ROOT_DIR/.claude/agents/colin-mbot-opus.md" "$stale_claude_opus"

# --no-skills supports a clean marketplace install without duplicate skill mirrors.
no_skills_home="$TEST_ROOT/no-skills-home"
mkdir -p "$no_skills_home/.config/opencode/skills/third-party" "$no_skills_home/.gemini/antigravity-cli"
printf 'skills CLI owns this file\n' > "$no_skills_home/.config/opencode/skills/third-party/SKILL.md"
output="$(run_install "$no_skills_home" --agents --no-skills --no-input --quiet)"
assert_contains "$(<"$no_skills_home/.config/opencode/skills/third-party/SKILL.md")" "skills CLI owns this file"
assert_file_missing "$no_skills_home/.claude/skills"
assert_file_missing "$no_skills_home/.agents/skills/whiteboard"
assert_file_missing "$no_skills_home/.gemini/antigravity-cli/skills"
assert_file_missing "$no_skills_home/.local/bin/whiteboard"
assert_file_missing "$no_skills_home/.local/bin/git-cleanup-scan"
assert_files_equal "$ROOT_DIR/plugins/megamind/agents/megamind.md" \
  "$no_skills_home/.grok/agents/megamind.md"
assert_files_equal "$ROOT_DIR/.opencode/agents/megamind.md" \
  "$no_skills_home/.opencode/agents/megamind.md"

# When ~/.gemini/antigravity-cli is present, skills are also mirrored into ~/.gemini/antigravity-cli/skills.
agy_home="$TEST_ROOT/agy-home"
mkdir -p "$agy_home/.gemini/antigravity-cli"
output="$(run_install "$agy_home" --agents --no-input --quiet)"
assert_files_equal "$ROOT_DIR/plugins/colin-shipping/skills/colin-review/SKILL.md" \
  "$agy_home/.gemini/antigravity-cli/skills/colin-review/SKILL.md"
assert_files_equal "$ROOT_DIR/plugins/megamind/skills/megamind/SKILL.md" \
  "$agy_home/.gemini/antigravity-cli/skills/megamind/SKILL.md"
output="$(run_uninstall "$agy_home" --agents --no-input --quiet)"
assert_file_missing "$agy_home/.gemini/antigravity-cli/skills"
[[ -d "$agy_home/.gemini/antigravity-cli" ]] || { echo "Expected ~/.gemini/antigravity-cli to remain" >&2; exit 1; }

# An old manifest must survive a dotfiles-only update before skills are refreshed.
migration_home="$TEST_ROOT/migration-home"
legacy_skill="$migration_home/.agents/skills/gh-cli/SKILL.md"
legacy_agent="$migration_home/.claude/agents/megamind.md"
legacy_manifest="$migration_home/.local/share/colin-dotfiles/manifest"
mkdir -p "$(dirname "$legacy_skill")" "$(dirname "$legacy_agent")" "$(dirname "$legacy_manifest")"
printf 'old skill content\n' > "$legacy_skill"
printf 'old agent content\n' > "$legacy_agent"
printf '%s\t%s\t%s\n' "$(sha256sum "$legacy_skill" | cut -d' ' -f1)" \
  ".claude/skills/gh-cli/SKILL.md" "$legacy_skill" > "$legacy_manifest"
printf '%s\t%s\t%s\n' "$(sha256sum "$legacy_agent" | cut -d' ' -f1)" \
  ".claude/agents/megamind.md" "$legacy_agent" >> "$legacy_manifest"
output="$(run_install "$migration_home" --dotfiles --no-input --dry-run --quiet)"
assert_contains "$(<"$legacy_manifest")" ".claude/skills/gh-cli/SKILL.md"
output="$(run_install "$migration_home" --dotfiles --no-input --quiet)"
assert_contains "$(<"$legacy_skill")" "old skill content"
assert_contains "$(<"$legacy_agent")" "old agent content"
assert_contains "$(<"$legacy_manifest")" "plugins/colin-shipping/skills/gh-cli/SKILL.md"
assert_contains "$(<"$legacy_manifest")" "plugins/megamind/agents/megamind.md"
output="$(run_install "$migration_home" --agents --no-skills --no-input --quiet)"
assert_contains "$(<"$legacy_skill")" "old skill content"
output="$(run_install "$migration_home" --agents --no-input --quiet)"
assert_files_equal "$ROOT_DIR/plugins/colin-shipping/skills/gh-cli/SKILL.md" "$legacy_skill"
assert_files_equal "$ROOT_DIR/plugins/megamind/agents/megamind.md" "$legacy_agent"
assert_files_equal "$ROOT_DIR/plugins/whiteboard/skills/whiteboard/assets/board.css" \
  "$migration_home/.agents/skills/whiteboard/assets/board.css"
assert_files_equal "$ROOT_DIR/plugins/whiteboard/skills/whiteboard/package.json" \
  "$migration_home/.agents/skills/whiteboard/package.json"

# --- Test uninstall agents ---
output="$(run_uninstall "$agents_home" --agents --no-input --quiet)"
assert_file_missing "$agents_home/.opencode/agents/megamind.md"
assert_file_missing "$agents_home/.local/bin/git-cleanup-scan"
assert_file_missing "$agents_home/.agents"
assert_file_missing "$agents_home/.local/share/colin-dotfiles/manifest"

# --- Test uninstall --all and modified files ---
all_home="$TEST_ROOT/all-home"
mkdir -p "$all_home"
output="$(run_install "$all_home" --all --no-input --quiet)"

output="$(run_uninstall "$all_home" --all --dry-run --no-input --quiet)"
assert_contains "$output" "Files that would be removed ("

printf '\n# modified\n' >> "$all_home/.tmux.conf"
output="$(run_uninstall "$all_home" --all --no-input --quiet)"
assert_contains "$output" "Skipping file modified since installation: $all_home/.tmux.conf"
if [[ ! -f "$all_home/.tmux.conf" ]]; then
  printf 'Expected modified file to be skipped without --force\n' >&2
  exit 1
fi

output="$(run_uninstall "$all_home" --all --force --no-input --quiet)"
assert_file_missing "$all_home/.tmux.conf"
assert_file_missing "$all_home/.bashrc.colin"
assert_file_missing "$all_home/.opencode"
assert_file_missing "$all_home/.local/share/colin-dotfiles/manifest"

# cship is suggested when statusLine is unset. The installer never writes it.
status_home="$TEST_ROOT/status-home"
mkdir -p "$status_home/.claude"
printf '%s\n' '{ "permissions": { "allow": [] } }' > "$status_home/.claude/settings.json"
output="$(run_install "$status_home" --agents --no-skills --no-input)"
assert_contains "$output" "curl -fsSL https://cship.dev/install.sh | bash"
assert_not_contains "$output" "simple-statusline"
if grep -q '"statusLine"' "$status_home/.claude/settings.json"; then
  printf 'Installer wrote statusLine into %s\n' "$status_home/.claude/settings.json" >&2
  exit 1
fi

cat > "$status_home/.claude/settings.json" <<'EOF'
{
  "permissions": { "allow": [] },
  "statusLine": { "type": "command", "command": "my-status" }
}
EOF
output="$(run_install "$status_home" --agents --no-skills --no-input)"
assert_not_contains "$output" "No statusline configured"
assert_contains "$(<"$status_home/.claude/settings.json")" "my-status"

printf 'install.sh and uninstall.sh regression tests passed\n'
