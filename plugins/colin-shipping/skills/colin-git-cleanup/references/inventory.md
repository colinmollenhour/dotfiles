# Cleanup inventory and ambiguous branches

## Integration detection

Do **not** treat "tracked and 0 ahead of *feature* remote" as "merged to master" — that only means the local ref matches `origin/feature`. Still safe to delete locally because the remote copy remains.

### Prefer worktrunk first
When `wt` is available:
- `wt step prune --dry-run` (add `--min-age=0s` to include young worktrees) previews integrated worktrees **and** branch-only refs.
- `wt step prune -y --foreground` bulk-removes safe candidates — **only after** excluding worktrees that fail the active-cwd test **or** the Paseo agent cross-check below. If any prune candidate has live cwd users or an active Paseo agent, do **not** run blanket prune; delete branch-only refs with `git branch -D` and leave the busy worktree alone.
- `wt list` / `wt list --branches` shows `_` (same commit) and `⊂` (content integrated).
- `wt remove [-f] [-D] -y --foreground <branch-or-path>` for targeted worktree+branch removal (after cwd test and Paseo cross-check are clean).

Worktrunk's six checks (cheapest first): same commit → ancestor → empty 3-dot → trees match → merge-adds-nothing → patch-id match.

### Active-cwd / live-agent test (required before any worktree remove)

Integration alone is **not** enough to remove a worktree. Paseo / Claude / other agents often sit on a worktree whose branch already matches `main` (same commit). Removing it mid-session kills the agent.

For **every** worktree path that is a prune/`wt remove` candidate (everything except the primary checkout you are running from, if it is `main`/`master`):

```bash
# Quick scan (human-readable)
ls -la /proc/*/cwd 2>/dev/null | grep -F '<worktree-path>'

# Enumerate holders with PID + command
for p in /proc/[0-9]*; do
  cwd=$(readlink "$p/cwd" 2>/dev/null) || continue
  case "$cwd" in
    <worktree-path>|<worktree-path>/*)
      pid=${p#/proc/}
      cmd=$(tr '\0' ' ' < "$p/cmdline" 2>/dev/null | head -c 200)
      echo "pid=$pid cwd=$cwd cmd=$cmd"
      ;;
  esac
done
```

- **Any hit** (e.g. `claude`, `ssrag-mcp`, `node`, a long-lived shell) → **keep** that worktree + its branch. Report PIDs/commands in the summary. Do not call `wt remove` / include it in `wt step prune`.
- **No hits** → worktree is idle; integration/MR rules may auto-delete as usual.
- Re-run the test immediately before execute — agents can start between inventory and confirmation.

Example from a real session: `durable-anti-flap` @ same commit as `main`, `wt step prune` wanted it gone, but `/proc/*/cwd` showed live `claude` + `ssrag-mcp` under `~/.paseo/worktrees/.../upbeat-elephant`. Correct verdict: **keep worktree**; only delete other integrated **branch-only** refs.

### Paseo agent workspace cross-check (required when `paseo` is on PATH)

`/proc/*/cwd` alone is not enough for Paseo: the daemon tracks agents (running **and** idle) whose workspace must stay until the agent is archived/closed. If `paseo` is available, **always** inventory agents and exclude their workspaces from deletion — even when the scanner marks the worktree idle/integrated.

Skip this section only when `command -v paseo` fails (CLI not installed). Do not invent alternate Paseo APIs; use the CLI.

```bash
# Prefer JSON; -g so agents outside the current cwd still protect this repo's worktrees
paseo ls -g --json
# Optional: human-readable companion
paseo ls -g
```

Default `paseo ls` already excludes archived agents. Treat each entry as:

| Field | Use |
|-------|-----|
| `cwd` | Workspace path (often `~/.paseo/worktrees/<slug>/<animal>` or a repo worktree). Expand `~` → `$HOME` before matching. |
| `status` | **Protect** when not `closed` (at least `running` and `idle`). `closed` may still have leftover dirs — still protect if `/proc` shows holders; otherwise integration rules may apply. |
| `shortId` / `name` | Report in the keep list so the user can identify which agent owns the tree. |

**Cross-reference before any worktree remove / blanket prune:**

1. Build a set of protected absolute paths from every non-`closed` agent `cwd` (realpath if the path exists; otherwise expanded tilde form).
2. For every worktree path in the auto-delete / prune candidate set, if it **equals** a protected path, or is a **parent/child** of one (agent cwd under the worktree, or worktree under the agent cwd), **keep** that worktree + its branch.
3. Also protect when the agent `cwd` path **basename** matches a Paseo animal worktree basename under `~/.paseo/worktrees/` that maps to a candidate — prefer path equality over basename when possible.
4. Branch-only deletes (`git branch -D` with no worktree) are unaffected.
5. If any candidate is protected this way, set the plan as if `blanket_wt_prune_safe=false`: **never** run blanket `wt step prune -y`; only delete idle, non-Paseo targets explicitly.
6. Re-run `paseo ls -g --json` immediately before execute — agents can start between inventory and confirmation.

Example: scan says `ugly-gopher` is integrated and idle on disk, but `paseo ls` shows `status: running`, `cwd: ~/.paseo/worktrees/.../ugly-gopher`. Correct verdict: **keep worktree**; do not `wt remove` / prune it.

If `paseo ls` fails (daemon down), say so, fall back to the `/proc` active-cwd test, and **do not** bulk-remove paths under `~/.paseo/worktrees/` without user confirmation.

### Cheap git checks (always run; fast)
Against `origin/<default>` (call it `D`):

1. Same commit: `git rev-parse branch` == `git rev-parse D`
2. Ancestor: `git merge-base --is-ancestor branch D`
3. Empty three-dot: `git diff --numstat D...branch` is empty
4. Trees match: `branch^{tree}` == `D^{tree}`
5. Merge adds nothing: `git merge-tree --write-tree D branch` equals `D^{tree}` (non-zero exit ⇒ conflicts)

If any of 1–5 succeed → **integrated → delete**.

### Deep checks (required for leftovers that fail cheap checks)

Cheap checks **false-negative** on a common case: the feature was squash/cherry-picked onto `D` under a **new commit SHA**, then `D` kept evolving the same files. The local tip still shows a non-empty 3-dot diff and is not an ancestor — but the **patch is already in history**.

Example from a real session: local `auto-worktree-init` @ `5f87f822a9` vs master `0f18649633` — same subject, **identical `git patch-id --stable`**, five minutes apart. 3-dot still dirty because `shell/env.sh` moved on after the merge. Correct verdict: **delete**.

Run deep checks on every remaining non-worktree candidate before declaring "keep":

#### A. `git cherry` (per-commit patch-id equivalence)
```bash
git cherry -v origin/<default> <branch>
```
- Lines starting with `-` → that commit's patch is already on `D`
- Lines starting with `+` → not found on `D`

**Delete if** every listed commit is `-` (or the only `+` commits produce empty patches / are empty merges).

Note: squash-of-many → one commit on `D` often leaves **all** local commits as `+`. Then use B/C.

#### B. Tip-commit patch-id match (single-commit / squash-source branches)
```bash
# local tip patch-id
git show <branch> --format= -- | git patch-id --stable
# candidates on default: same subject and/or same files
git log D --pretty=%H --grep='<subject without Refs…>' -i -40
git log D -200 --pretty=%H -- <files from the tip>
# for each candidate: git show <sha> --format= -- | git patch-id --stable
```
**Delete if** tip patch-id equals any commit on `D`.

Use binary-safe pipes (`subprocess` binary mode or shell pipes). Do not decode huge diffs as UTF-8 (binary blobs will crash a text-mode runner).

#### C. Combined three-dot range patch-id (whole branch as one squash)
```bash
git diff D...<branch> | git patch-id --stable
```
Compare that id to single commits on `D` (subject/file candidates, same as B).

**Delete if** the combined range matches a squash commit on `D`.

#### D. Subject / MR corroboration (hints only — not sufficient alone)
- `git log D --oneline --grep='…'` for the tip subject
- `glab mr list --source-branch <branch> --all -F json` → `state=merged`

Use as evidence in the summary; only delete when A/B/C (or cheap checks / `wt`) confirm.

### What deep checks do **not** prove
- **`backup/*` restack snapshots** often contain large unique histories that later landed via different squash series — cherry may show dozens of `+` even when the product work is on master. Prefer user confirmation or comparing the *feature* tip that was actually merged, not the whole backup.
- **Stacked MR chains** (e.g. `_SC-*`) may look "ahead" with unique commits after intermediate squash merges; user may force-delete by name after confirming the stack shipped.
- Non-empty 3-dot **alone** is not proof of unmerged work (see auto-worktree-init).

### Verdict matrix (untracked / leftovers)

| Result | Action |
|--------|--------|
| Cheap integrated | Auto-delete |
| `git cherry` all `-` | Auto-delete |
| Tip or range patch-id matches `D` | Auto-delete |
| Unique `+` commits with no patch-id hit | Keep (or ask) |
| User names a stack as squash-merged | Force-delete those names |

---
