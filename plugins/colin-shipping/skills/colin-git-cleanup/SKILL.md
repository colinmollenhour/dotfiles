---
name: colin-git-cleanup
slash: true
disable-model-invocation: true
description: Clean up local git branches and stale worktrees (squash-aware; prefers worktrunk when available)
allowed-tools: Bash(git *), Bash(wt *), Bash(glab *), Bash(paseo *), Bash(git-cleanup-scan *), Bash(*git-cleanup-scan*), Bash(command -v:*), mcp_question
---

# Clean local branches and worktrees

Start with the bundled `git-cleanup-scan` and apply the protection and confirmation rules below. Use worktrunk when available for squash-aware cleanup. See [manual inventory and integration evidence](references/inventory.md) when the scanner is missing, an integration verdict is unclear, or you need to verify a worktree's live holders.

## Colin's typical preferences (defaults)

These are the usual defaults from real cleanup sessions. Override only when `$ARGUMENTS` or the user says otherwise.

### Always protect
- Never delete `master`, `main`, or the **current** branch.
- Never delete a branch that is **checked out in another worktree** via `git branch -D` alone — use `wt remove` (or remove the worktree first).
- **Never remove a worktree that has live processes using it as `cwd`** (agents, shells, MCP servers, etc.) — even if content is integrated into the default branch. Same-commit-as-main is irrelevant while agents still hold the tree.
- **Never remove a worktree that is the `cwd` of an active Paseo agent** (see the Paseo inventory below). `/proc` may miss agents the daemon still owns.
- **Keep `release/*` worktrees/branches** unless the user explicitly asks to remove a specific release line.

### Auto-delete (no need to re-confirm each name once the plan is accepted)
1. **Gone** — upstream shows `[gone]` (remote branch deleted). Safe; usually squash-merged MRs.
2. **Tracked, 0 ahead of upstream** — live remote still exists and local has no unpushed commits. Safe to drop the local ref; can always `git switch <branch>` / re-fetch later. *This is the main "thin the local branch list" cleanup.*
3. **Content-integrated into the default branch** (see [integration checks](references/inventory.md)) — including untracked / no-upstream branches.
4. **Worktrees whose only MR is already merged** *and* with **no live cwd users** *and* **not an active Paseo agent cwd** — remove with `wt remove -y` (add `-f` if dirty, `-D` if git still thinks unmerged).
5. **Detached stale review worktrees** the user names (e.g. old ultra-review sandboxes), only if the cwd test and Paseo cross-check are clean.

### Ask before deleting
1. **Tracked, ahead of upstream** — has local-only commits. List with ahead count; default **keep**.
2. **Untracked / no upstream that still fail deep checks** — default **keep** (WIP, `backup/*` restack snapshots, open bugfix stacks).
3. **Worktrees tied to open MRs** — keep; optionally show `glab mr list --source-branch <branch>`.
4. **Worktrees with live cwd processes** (agents) — **keep**; list PIDs/commands. Do not auto-delete; user may force after stopping agents.
5. **Worktrees that are active Paseo agent cwds** — **keep**; list agent shortId / status / name. Do not auto-delete; user may force after archiving/stopping the agent.
6. Anything the checks are unsure about.

### Default branch name
Many repos use **`master`** as `origin` HEAD (not `main`). Detect via remote HEAD; do not assume `main`. Some worktrees (e.g. knowledge-base) track a different remote (`kb-remote`); do not judge those against `origin/master`.

---

## Step 1: Run `git-cleanup-scan` (required)

Resolve the binary (first hit wins):

```bash
SCAN=$(command -v git-cleanup-scan || echo "${CLAUDE_SKILL_DIR}/scripts/git-cleanup-scan")
test -x "$SCAN"
```

Then from the repo root:

```bash
"$SCAN"                       # JSON (default); includes fetch --prune
"$SCAN" --text       # human table for the user-facing summary
"$SCAN" --deep       # also run git cherry on non-integrated leftovers
"$SCAN" --no-fetch   # offline re-scan
```

Trust `summary.*` and per-branch `category` / `reasons` / `delete_via` / `worktree_busy` as the inventory source of truth. Do **not** re-derive cwd holders or cheap integration by hand unless the helper is missing.

If the helper is **missing**, fall back to the [manual inventory and active-cwd checks](references/inventory.md) (and tell the user the skill scripts are not installed — `./install.sh --agents` from colin-dotfiles).

### JSON fields you must honor

| Field | Meaning |
|-------|---------|
| `summary.auto_delete_branch_only` | Safe `git branch -D` candidates |
| `summary.auto_delete_worktree` | Idle integrated worktrees → `wt remove` (still filter through Paseo cross-check) |
| `summary.keep` | Includes **live-cwd** worktrees — never auto-remove |
| `summary.ask` | Need deep checks / human judgment |
| `summary.protect` | `main`/`master`/current/`release/*` |
| `summary.blanket_wt_prune_safe` | If **false**, never run blanket `wt step prune` (also force false when Paseo owns a candidate) |
| `summary.recommended_actions` | Suggested commands after confirm (still confirm first; drop Paseo-owned paths) |
| `summary.notes` | Busy worktree warnings with PIDs |

## Step 2: Paseo inventory (required when CLI present)

Right after the scan (and before presenting the plan), if `paseo` is on PATH:

```bash
paseo ls -g --json
```

Cross-reference every non-`closed` agent `cwd` against scan auto-delete worktrees and any `wt step prune` candidates (see the [Paseo agent workspace cross-check](references/inventory.md)). Promote matching worktrees from auto-delete → **keep**, and force `blanket_wt_prune_safe=false` for the plan when any such match exists.

If `paseo` is missing, skip this step and rely on `/proc` + scan only.

## Step 3: Optional enrichment

Only when needed for `ask` leftovers or user questions:

- `glab mr list --source-branch <branch> --all -F json` (merged vs open)
- [Deep patch-id checks](references/inventory.md) if scan was run without `--deep` or cherry was inconclusive
- Manual Active-cwd re-check immediately before `wt remove` (agents can start after scan)
- Re-run `paseo ls -g --json` if the first inventory is stale

### Branch categories (policy; scan already applies these)

| # | Category | Typical action |
|---|----------|----------------|
| 1 | **Gone** (upstream deleted) | Auto-delete |
| 2 | **Tracked, 0 ahead** of live upstream | Auto-delete (re-checkout anytime) |
| 3 | **Tracked, ahead** of upstream | Ask (default keep) |
| 4 | **Untracked** — cheap or deep integrated | Auto-delete |
| 5 | **Untracked** — still unique after deep checks | Ask (default keep) |
| 6 | **Worktree, idle** (no live cwd, not a Paseo agent cwd) | Skip `git branch -D`; manage with `wt remove` / prune |
| 7 | **Worktree, live agents** (cwd holders and/or active Paseo) | **Keep**; never auto-remove |
| 8 | **release/*** | Keep unless user asks |

## Step 4: Present summary

Show counts per category, planned auto-deletes, and keep-lists with **why** (from scan `reasons`, Paseo agent shortId/status when applicable, plus any deep-check notes). Tables beat walls of text. Include busy worktree PID/cmd from scan and Paseo-owned paths when present.

## Step 5: Confirm and execute

1. If the plan matches typical prefs, one confirmation is enough for the whole auto-delete set.
2. Prefer `summary.recommended_actions` after confirm — or equivalent `git branch -D` / `wt remove` commands. Squash merges will not show as `--merged`; use `-D`.
3. If `blanket_wt_prune_safe` is false (scan or Paseo cross-check), **never** run `wt step prune -y`; only branch-only deletes and explicit idle, non-Paseo `wt remove` targets.
4. Re-run `"$SCAN" --no-fetch` (or cwd test) **and** `paseo ls -g --json` (when available) right before removing a worktree.
5. Batch deletes where possible.
6. Finish with `git branch -vv`, worktree list, and counts removed.

## Scanner + worktrunk + Paseo cheat sheet

```bash
git-cleanup-scan                     # primary inventory (JSON)
"$SCAN" --text              # human table
"$SCAN" --deep              # + git cherry on leftovers

paseo ls -g --json                   # active (non-archived) agents + cwd — cross-ref before delete
paseo ls -g                          # human table
# optional: paseo worktree ls --json # Paseo-managed worktrees only

wt list                              # worktree status
wt step prune --dry-run              # preview (scan already incorporates this)
wt step prune --dry-run --min-age=0s
wt step prune -y --foreground        # ONLY if scan.summary.blanket_wt_prune_safe AND no Paseo-owned candidates
wt remove -y feature                 # remove one WT; delete branch if integrated
wt remove -y -f -D feature           # dirty WT + force-delete unmerged branch
wt remove -y -f /path/to/detached    # path for detached HEAD worktrees
```

## Important notes

- `git branch -d` often fails on squash-merged branches — use `-D`.
- "Tracked, 0 ahead" cleanup is intentionally aggressive on the **local ref list**; remotes are untouched.
- Gone remotes cannot be re-checked out by the same name; typical pref is **delete gone**.
- After large prunes, background `wt remove` may leave trash under `.git/wt/trash/` (auto-swept ~24h); prefer `--foreground` when you want a definitive finish.
- Always run **deep checks** on untracked leftovers before saying they still have unique work — cheap 3-dot alone lies after squash + follow-up commits on the same files.
- **Never trust `wt step prune` alone for worktrees** — it does not know about live agents. `git-cleanup-scan` attaches cwd holders and sets `blanket_wt_prune_safe=false` when busy; honor that. If the helper is missing, run the `/proc/*/cwd` test by hand.
- **Never trust the scanner alone when Paseo is installed** — the scan does not yet query the Paseo daemon. Always run `paseo ls -g --json` and cross-reference agent `cwd`s before deleting worktrees.
- Scanner lives at `scripts/git-cleanup-scan` beside this `SKILL.md` and is installed to `~/.local/bin/git-cleanup-scan` by `install.sh --agents`.

# Special Instructions

$ARGUMENTS
