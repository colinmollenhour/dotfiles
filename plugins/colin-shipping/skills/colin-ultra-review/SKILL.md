---
name: colin-ultra-review
slash: true
disable-model-invocation: true
allowed-tools: Read, Write, Glob, Grep, Agent, Bash(gh issue view:*), Bash(gh search:*), Bash(gh issue list:*), Bash(gh pr comment:*), Bash(gh pr diff:*), Bash(gh pr view:*), Bash(gh pr list:*), Bash(gh pr edit:*), Bash(gh api:*), Bash(glab mr view:*), Bash(glab mr diff:*), Bash(glab mr note:*), Bash(glab mr list:*), Bash(glab mr update:*), Bash(glab api:*), Bash(git *), Bash(jq:*), Bash(curl:*), Bash(file *), Bash(ffmpeg *), Bash(ffprobe *), Bash(which *), Bash(mkdir *), Bash(cp *), Bash(wc *), Bash(bun *), Bash(botctl *), Bash(claude *), Bash(grok *), Bash(codex *), Bash(agentsview *), Bash(timeout *), mcp__github_inline_comment__create_inline_comment
description: Multi-model, repository-aware bug review with focused discovery, evidence validation, and convergence rounds
argument-hint: "[PR/MR number, URL, or git description] [agents] [--roles=csv] [--quick] [--re-review] [--ignore-size-limit] [--max-rounds=N] [--no-post] [--no-summary]"
---

# Ultra Code Review

Current version: **Ultra Review 0.15**. Identity lives in `many-brain-one-task/ultra-review-version.json` and is frozen by `mbot-run init` into `STATE.json` as `ultra_review`. Use `ultra_review.header` / `ultra_review.label` verbatim on every published comment and on `prepared-summary.md`. Do not invent, omit, or bump the version in the parent session. Bump the JSON when the control plane, roles, validation contract, or publication format changes.

Multi-model bug review. Discovery is recall-oriented; an independent evidence pass protects publication precision. **Parent is a thin control plane** — disk under `.tmp/ultra-<id>/` is durable memory.

Default lenses: `state`, `contracts`, `failure`, `craft`, `merits` (+ whole-change `integration`). More expensive than `/colin-review`.

## Token discipline (hard)

1. **Do not invent** `launch-*.ts` / `harvest.ts` / `batch.ts` under the run dir. Use bundled drivers.
2. **Never paste** full participant `.out` bodies into chat. Harvest via `mbot-run` / `jq` / `rg '^VERDICT:'`.
3. Role prose lives in files participants read — not in parent chat. See MBOT `roles/`.
4. Load platform CLI skills only for mutations (inline comments, labels). Prefer gather scripts for reads.

## Drivers (use these)

Resolve `CLAUDE_SKILL_DIR` to the directory containing this `SKILL.md`, whether installed as a personal skill or inside a plugin cache.

| Step | Command |
|---|---|
| GitLab MR gather | `bun …/glab-cli/mr-context.ts --project G/R --mr N --out-dir .tmp/ultra-N/mr-context` |
| GitHub PR gather | `bun …/gh-cli/pr-context.ts --repo O/R --pr N --out-dir .tmp/ultra-N/pr-context` |
| Init run | `bun …/many-brain-one-task/mbot-run.ts init --run-dir .tmp/ultra-N` — prints and freezes `ultra_review` (`label`: `Ultra Review 0.15`) |
| Skill version | `bun …/mbot-run.ts version` |
| Assemble prompts | `bun …/many-brain-one-task/assemble-prompts.ts --append context/bucket.md --out-dir prompts role.md:slot.full.md …` |
| Build merits | `bun …/many-brain-one-task/build-merits.ts --run-dir .tmp/ultra-N` (joins roles/merits.md + context without auto issue-form) |
| OpenCode preflight | `bun …/mbot-run.ts smoke --run-dir .tmp/ultra-N --attach http://127.0.0.1:4096 --model openai/gpt-6.2-sol` (HTTP/binary probe, no model call; `--deep` for a real round trip. Launch also probes; omit `--attach` when `OPENCODE_SERVER_HOST`/`PORT` are already set) |
| Launch batch | `bun …/mbot-run.ts launch --plan .tmp/ultra-N/plan.json` (Claude Code). **OpenCode host:** add `--detach`, then barrier. Further phase plans (`plan-integration.json`) merge into `plan.json`; they do not replace it. |
| Fail-closed wait | `bun …/mbot-run.ts barrier --run-dir .tmp/ultra-N` — **never** `sleep N`, **never** `until test -s empty.out` |
| Harvest | `bun …/mbot-run.ts harvest --run-dir .tmp/ultra-N` |
| Candidate index | `bun …/mbot-run.ts candidates --run-dir .tmp/ultra-N` — writes `candidates.json` + `candidate-index.md`. Do not invent `extract-issues.ts`. |
| Prepare notes | `bun …/many-brain-one-task/prepare-notes.ts --summary .tmp/ultra-N/prepared-summary.md` (or `--batch`) — safe JSON payloads for glab api |
| Usage (wall + cost) | `bun …/mbot-run.ts usage --run-dir .tmp/ultra-N` (optional `--title-prefix` / `--include-claude-children` / `--parent-session-id`) |

OpenCode hard rules: use `mbot-run` (it speaks `/api` on OpenCode 2 and `/session` on OpenCode 1). Empty `.out` after failed meta is **terminal failure**, not a hang. OpenCode host **must** `launch --detach` — a 120s bash timeout on a blocking launch SIGTERMs the process group and kills the child `opencode serve`. Claude Code: blocking launch + Bash `timeout: 1320000`. GPT slots default to `variant: high` and the agent matching the selected model family. Prompt/out paths may be `prompts/x.md` **or** `.tmp/ultra-N/prompts/x.md`; mbot-run de-duplicates — do not join `run_dir` onto an already-prefixed path yourself.

Load **many-brain-one-task** for plan schema, delivery contracts, profiles. Role templates: `many-brain-one-task/roles/{state,contracts,failure,craft,merits,integration,video}.md`.

## Input resolution

No args → open PR/MR for current branch via origin host.  
URL / numeric id / `last N commits` / `branch NAME` / `SHA..SHA` / other git rev as in the table:

| Pattern | Mode |
|---|---|
| `github.com/.../pull/123` | GitHub PR |
| `gitlab…/merge_requests/123` | GitLab MR |
| Numeric only | Platform from origin |
| `last N commits` / `whole repo` / `branch NAME` / revspec | Git diff (always `--no-post`) |

## Review agents (MBOT)

Task type `code-review`. Profile: user `--profile X`, else `code-review.md`; Seamus hosts prefer `seamus-bot-ultra-review`. Do **not** add experimental models unless asked. Parent stays host default.

- **Full mode (default):** Hybrid reasoning allocation matching Seamus — Opus 5.6 runs at `xhigh` on `state`, `failure`, and `integration` and `high` on `contracts`, `craft`, `merits`, `combined`, and `adjudicate`; GPT-6.3 Astra runs at `high`; Gemini 4 Neon runs at `xhigh` on `integration` and `high` on `merits` and `small` combined. If a participant harness cannot pass `xhigh` (for example native Claude `Agent` without OpenCode `mbot-run`), fall back to `high` and record the actual effort.
- **Quick mode (`--quick`):** Every slot runs at `high` (no `xhigh`).

### Allocation

In the default 3-family council (Opus 5.6, GPT-6.3 Astra, Gemini 4 Neon), Gemini 4 Neon runs only on the once-per-run slices (`merits`, `integration`, and `small`'s combined pass), never per-bucket lenses, unless the requester explicitly assigns Gemini to per-bucket roles:

- `state` / `contracts` / `failure`: per-bucket participants (default: Opus 5.6 + GPT-6.3 Astra) × each bucket  
- `craft`: one participant per bucket: the profile's Opus slot, else its first available participant. When a profile that includes Grok gives `craft` to Grok, **cap Grok slots at 8 minutes**. If Grok times out or returns empty output, fail over immediately to Opus rather than retrying on Grok or waiting 20 minutes.
- `merits`: full participants (default: Opus 5.6 + GPT-6.3 Astra + Gemini 4 Neon), **once**, whole-change (no prior review comments in input)  
- `integration`: full participants (default: Opus 5.6 + GPT-6.3 Astra + Gemini 4 Neon), whole-change  
- `video` *(conditional — only when the PR/MR already has attached `.mp4`/`.webm` demo videos; **never** record new videos during Ultra Review)*:
  - **Full mode:** Gemini 4 Neon `high` (native video decoding at 1–3 FPS) + GPT-6.3 Astra `high` (`ffmpeg` frame extraction + native-resolution crops) = 2 slots. If one family is unavailable, run the other.
  - **Quick mode (`--quick`):** Gemini 4 Neon `high` (1 slot, native video decoding at 1–3 FPS).
  - Omit `video` (0 slots) when no videos are attached to the PR/MR or in git-diff mode.
- Thread budget (default 3-family council): `7 × buckets` + 3 merits + 3 integration (+ `video_slots` when videos exist) per round, plus cross-family adjudication (`((3 × bucket_participants) + 1) × buckets` + merits + integration + `video_slots` when a custom participant list changes the per-bucket count).

A `failure` thread with no scale/cost assessment is incomplete — one retry under MBOT policy.

### Size tier (scale the fleet to the diff)

Count **reviewable lines** = added + deleted lines in primary artifacts (`git diff --numstat <base>...<head>`, excluding the context-only artifacts from triage: lockfiles, generated code, snapshots, vendored files). Pick the tier before writing `plan.json`:

| Tier | Reviewable lines | Discovery | Merits | Integration | `--max-rounds` |
|---|---|---|---|---|---|
| `small` | ≤ 400 | one **combined-lens** thread per participant (state + contracts + failure + craft in one prompt) | one participant (Opus) | none — the single thread already saw the whole change | 1 |
| `medium` | 401–800 | full role grid, one bucket (`7` default) | one participant (Opus) | round 2 only, and only if round 1 confirmed a medium-or-higher issue | 2 |
| `standard` | > 800, or more than one bucket | Allocation above (`7 × buckets` default) | Allocation above (`3` default) | Allocation above (`3` default) | 3 (early exit to 1 if round 1 confirms 0 high/critical) |

- Move `small` up to `medium` when the diff touches a migration or schema, an auth/permission check, money, or locking/concurrency. Record the reason.
- Combined-lens prompt: `assemble-prompts --append roles/contracts.md --append roles/failure.md --append roles/craft.md --append context/bucket.md --out-dir prompts roles/state.md:small.full.md`. It must still carry the `failure` scale/cost requirement, and each candidate names the lens it came from.
- Validation, pre-publication gate, summary tables and posting are unchanged in every tier. Skip validation/adjudication when there are no candidates.
- `--full` or an explicit `--roles` / agent list / `--max-rounds` overrides the tier (and `--full` overrides `--quick`). A profile may override the tier table's participants but not its thresholds.
- Record `mode` (`full` or `quick`), `size_tier`, `reviewable_lines` and any bump reason in the triage line and in `run-summary.json`.

### Quick mode (`--quick`)

`--quick` cuts Ultra Review to **roughly half the slots, cost, and wall time** while keeping the full Ultra Review pipeline: behavioral bucketing, all role prompts (`roles/*.md`) + `roles/issue-form.md`, `merits`, whole-change `integration` on `standard` diffs, and cross-family adjudication.

- **Effort:** `high` on every slot (no `xhigh`).
- **Rounds:** `--max-rounds=1` (single discovery + integration + adjudication pass).
- **Per-bucket discovery (`medium` and `standard`):** Merge the four per-bucket lenses into **two paired-lens prompts** per bucket via `assemble-prompts.ts` (**4 slots/bucket** instead of 7):
  - `state+contracts`: `assemble-prompts --append roles/contracts.md --append context/bucket.md --out-dir prompts roles/state.md:bN-state-contracts.full.md` → Opus 5.6 `high` + GPT-6.3 Astra `high` (2 slots/bucket)
  - `failure+craft` (Opus 5.6 `high`): `assemble-prompts --append roles/craft.md --append context/bucket.md --out-dir prompts roles/failure.md:bN-failure-craft.full.md` (1 slot/bucket)
  - `failure` (GPT-6.3 Astra `high`): `assemble-prompts --append context/bucket.md --out-dir prompts roles/failure.md:bN-failure.full.md` (1 slot/bucket)
  - Both `failure` prompts must still carry the required scale/cost assessment, and each candidate names the lens it came from.

| Tier (`--quick`) | Discovery | Merits | Integration | Typical threads |
|---|---|---|---|---|
| `small` | Opus 5.6 `high` + GPT-6.3 Astra `high`, combined-lens (2) | Opus 5.6 `high` (1) | none | 3 + ≤1 adjudication |
| `medium` | Quick paired-lens grid, one bucket (4) | Opus 5.6 `high` (1) | none | 5 + ≤2 adjudication |
| `standard` | Quick paired-lens grid × buckets (`4 × buckets`) | Opus 5.6 `high` (1) | Opus 5.6 `high` + GPT-6.3 Astra `high` + Gemini 4 Neon `high` (3) | `4 × buckets + 4` + adjudication (~18 on 3 buckets vs ~30 full) |

Explicit `--roles`, `[agents]`, or `--max-rounds` override the corresponding `--quick` defaults; `--full` disables `--quick`. Cross-family adjudication still runs whenever candidates exist.

### Size limit (refuse what is too large to review well)

If reviewable lines are **over 15,000** and the request does not carry `--ignore-size-limit`, do not review: launch no slots and write no `plan.json`. Above this, buckets outgrow 2500 lines and findings per line fall.

- Measure the range discovery would cover: the whole change, or on `--re-review` only `last-reviewed-sha...head`.
- Post one note (with `--no-post`, or outside an MR/PR, tell the user instead) saying the review was declined, giving the count and the limit, asking for the change to be split into smaller stacked MRs/PRs, and naming the override: request the review again with `--ignore-size-limit` (on a Seamus bot, `@seamus ultra --ignore-size-limit`).
- Do not start its first line with `**AI Ultra Review` and do not add a reviewed label: nothing was reviewed. End your reply with "Posted the size-limit refusal."
- `--full` and `--roles` do not override the limit, and neither does a profile. Only `--ignore-size-limit` does; never add it yourself. With it, review as usual and record `size_limit_ignored: true` in `run-summary.json`.
- Checked once, at triage. A resumed run whose `STATE.json` is already past triage carries on.

### plan.json slots

Harness-owned rows: `harness: "opencode"` or `"grok"` (`"occtl"` is a legacy alias of `"opencode"`). Native Agent rows: `harness: "external"` (you launch Agent; mbot-run harvest still scores `.out`). Prefer slot-keyed paths `results/<slot>.out` + `*.meta.json` with `planned_model` / `actual_model`.

Seamus OpenCode titles:

```text
ultra|{gitlabProjectPath}|!{mrIid}|{bucketOr-}|{role}|{modelShort}|retry{N}
```

## Role selection

Default all five: `state`, `contracts`, `failure`, `craft`, `merits`.  
Skip only when genuinely N/A (prose-only → skip state; no interface change → skip contracts; etc.). Record skip reasons.  
`--roles=csv` exact subset. `integration` is not selectable (always the whole-change pass).

**Role definitions for participants** — attach from disk, do not inline:

- `roles/state.md` — lifecycle / data / backfill windows  
- `roles/contracts.md` — callers, schema, deploy compatibility  
- `roles/failure.md` — adversarial + **scale/cost** (both required)  
- `roles/craft.md` — dead code, duplication, false comments, coverage  
- `roles/merits.md` — design worth plus scope and proportionality against the linked task; verdict vocabulary: `sound` \| `sound with reservations` \| `questionable` \| `should not land as designed`, plus a `SCOPE:` verdict  
- `roles/integration.md` — cross-bucket E2E  
- `roles/video.md` — cold high-res inspection of PR/MR-attached `.mp4`/`.webm` demo videos (conditional; never records new videos; skipped automatically when none are attached)

## Re-review and convergence

`--max-rounds=N` default `3`. Clean round = that round produced **no new confirmed** issues after validation.

- **Early exit rule (hard efficiency requirement):**
  - If Round 1 confirms **0 high or critical severity issues** (i.e. only low-severity findings, or clean), **stop immediately at Round 1** — do not run Round 2 or Round 3. Additional convergence rounds on diffs with only low-severity findings produce diminishing returns and waste hours/tokens.
  - If Round 1 confirmed high/critical issues, proceed to Round 2 (integration pass). If Round 2 confirms no new high/critical issues, **stop at Round 2**; do not run Round 3 unless an unconfirmed high/critical or major cross-cutting defect was confirmed in Round 2.
- Round 1: role × bucket grid + merits + integration  
- Later rounds: **integration-only** unless new subsystem enters scope  
- Do **not** skip rounds 2–N because HEAD was unchanged — the SHA publication gate is a separate check at the end of a round, not a substitute for convergence. Stop when a later round adds no new confirmed issue, or the cap is hit.
- `--re-review`: delta-first (`last-reviewed-sha...head` from latest `**AI Ultra Review` header, version optional) + one full-state integration; `--full` forces full grid  
- `--re-review` also runs one merits participant on the delta for scope only, with `context/task.md` and the titles and severities of the earlier findings. It classifies each new commit as answering a finding, required by the task, a bundled fix, or extra, and flags fixes larger than their finding warrants. Report it under `## Scope` with the cumulative line counts.

## Process

### 1. Pre-flight

Gather via **mr-context** / **pr-context** (not five serial glab/gh calls). Require base+head SHAs present locally (`git cat-file -e <sha>^{commit}`). **Do not `git fetch`.** If a SHA is missing, stop and tell the user. Stop if closed/merged/draft/trivial/already ultra-reviewed (unless `--re-review`). Git-diff mode skips pre-flight.

### 2–3. Change index + buckets

```bash
git diff --stat <base>...<head>
git diff --name-status <base>...<head>
git log --format='%H %s' <base>..<head>
```

Primary vs context-only artifacts. Bucket by behavior (~2000–2500 changed lines), not only top-level dirs, and use **at most 6 buckets**: only a diff too large for that (over ~15k lines) gets bigger buckets. Keep tests and fixtures in the bucket of the code they cover; never give them a bucket of their own. Embed bucket diff only if ≤1200 lines **and** ≤100KB; else index + tool-driven inspection. (Set 2026-12-22 from 15 past runs: timeouts did not track bucket size, but a slot reported about 3 candidates whatever its size, so bigger buckets yield fewer per line. Smaller ones multiply slots: at ~800–1500 lines a 10.8k-line MR took 83 slots and over 3 hours.)

### 4. Report triage

```text
Triage: <N primary>, <M context-only>, <L> reviewable lines · Mode: <full|quick> · Tier: <small|medium|standard> (<bump reason>)
Roles / Skipped / Buckets / Rounds / Allocation / Thread budget
```

### 5. Context pack

Write under `context/`: instruction files, PR/MR description, prior ultra findings (not for merits), callers/schemas/tests. Merits context file **omits** prior review comments.

Write the linked task to `context/task.md` and include it in the merits context: the requirement, acceptance criteria, and any decisions recorded in its comments or replies. Find it in the description, branch name, and commit subjects (ClickUp `DEV-1234` or task URL via `cup task` / `cup comments` / `cup replies`; GitHub or GitLab issue via `gh` / `glab`). When none is linked or it cannot be fetched, record that in `context/task.md` so merits judges scope against the description's stated goal.

**Attached PR/MR videos (download only — never record):** In PR/MR mode, scan the fetched description and comments (`mr.json` / `notes.json` or `pr.json` / `comments.json`) for embedded or linked `.mp4` / `.webm` videos. When present, download each into `.tmp/ultra-N/context/videos/NN-<filename>` without blocking the review if a fetch fails:

- **GitLab:** for project upload paths `/uploads/<secret>/<file>.(mp4|webm)` (relative or full project URL), run inside the repo and fetch using the numeric project ID (`glab api projects/<group>%2F<repo> | jq .id`): `glab api "projects/<numeric-id>/uploads/<secret>/<file>" > .tmp/ultra-N/context/videos/NN-<file>`. Do **not** use `PRIVATE-TOKEN` curl against `/uploads/...` (returns a 302 login redirect; see `glab-cli` reference). Verify each downloaded file is binary video with `file` or `ffprobe`.
- **GitHub / external direct links:** fetch `user-attachments/assets/...` or direct `.mp4`/`.webm` URLs via `curl -fsSL` (or `gh api` when authentication is needed) and verify binary video with `file` or `ffprobe`.
- Write `context/videos/manifest.md` listing each downloaded file path, source URL, caption, duration/resolution (from `ffprobe` when installed), and any download errors. If no videos exist or none could be downloaded, omit `video` slots and record `video_slots: 0`.

### 6. Discovery

For each bucket × role, prompts = role file + bucket index (assemble-prompts). When `context/videos/manifest.md` contains downloaded clips, also assemble and launch the `video` slot(s) (`roles/video.md` + `context/videos/manifest.md` + changed-files index, omitting prior review comments so inspection stays cold). Discovery contract:

> Scope is behavior introduced/changed by this diff. Inspect unchanged callers/callees/schemas/migrations/tests when needed. Raise only what the diff causes or newly exposes (see the scope gate in `roles/issue-form.md`). Optimize for candidate recall within that scope. Each candidate: agent, role, file+anchor, severity, confidence, invariant, path+trigger, harm, evidence, fix. Size each fix to the finding's severity and exposure (see `roles/issue-form.md`).

Launch harness slots with `mbot-run launch`. Launch external Agent slots in parallel with Write-to-path + ≤500-char return.

**Native subagents are allowed on a Claude Code host:** the `Agent` tool accepts `model` (`opus`/`sonnet`/`haiku`/`fable`) and `effort`; pass `effort: high` for Claude discovery/validation/integration children. Use them for all Claude slots, and as the fallback when OpenCode fails (`Agent not found colin-mbot-read-only`). GPT falls back to `codex exec`; Grok cannot run via `Agent`. See many-brain-one-task → *Native Claude subagents*.

### 7. Integration

Whole-change `roles/integration.md` + candidate index paths (not embedded blobs). Fresh sessions each convergence round.

### 8. Validate + dedupe

Build the candidate index with `mbot-run candidates` (not an ad-hoc `extract-issues.ts`), then run one **cross-family adversarial adjudication** pass per round (no separate rubber-stamp validator pass):

1. Cluster candidates by **root cause** (bookkeeping, not a verdict), recording which model families raised each cluster.
2. **Adjudicate across families.** Send Anthropic-only clusters to one GPT-6.3 Astra `high` slot and clusters raised by any GPT or Gemini model to one Opus 5.6 `high` slot (use Opus 5.6 `high` if GPT is unavailable). Split batches over ~40 clusters into two slots of the same family.
3. The adjudicator tries to **refute** each cluster against the source at head. Status is exactly `confirmed` | `rejected` (concrete refutation) | `unresolved` (names the missing instrument). A severity disagreement is `confirmed` at the corrected severity. Never reject for single-model or lack of consensus. A cluster whose behavior is identical at the base and whose reach the diff does not widen is `rejected`, citing base evidence; one the diff newly exposes stays `confirmed`. For a confirmed `low`, tighten the `fix` to the smallest correction (per `roles/issue-form.md`).
4. If an adjudicator rejects ≥90% or confirms 100% of a batch of 8+, re-check its medium-and-above verdicts yourself against the source and record each override. Slot-keyed adjudicator outs; rewrite paths on backup; list adjudication slots as auxiliary in run accounting.

**Pre-publication gate** (after dedupe, before summary):

1. Re-fetch head SHA; drop/fix findings if head moved  
2. Dedup peer `**AI Ultra Review` threads (any version, including unversioned) by **root cause**, any resolution state  
3. Account for each unique confirmed root cause at the reviewed head. Report commits landed, confirmed, fixed, withdrawn, covered by existing discussions, newly posted inline, and summary-only. The last three counts must add up to all still-open confirmed findings. In display-only mode, label inline entries as displayed. With `--no-summary`, keep the inline cap and report any overflow locally.

### 9. Summary artifacts

Skip if `--no-summary`. Before declaring complete, write both artifacts under the run dir and make them agree with `results/*.out` + `*.meta.json`:

1. `prepared-summary.md` — full summary body (every comparison/severity table + Merits / Rejected / Open questions / Gate). First line starts with `**AI Ultra Review <version>**` using `STATE.json` → `ultra_review.header`. In `--no-post`, display this body; do not replace it with a narrative-only recap.
2. `run-summary.json` — machine-readable accounting (see fields below). Must include `ultra_review` copied from `STATE.json` (version, label, header).

Recompute every tally from disk (`rg '^VERDICT:'` / task markers + `meta.actual_model`). Never trust hand-carried chat tallies. Attribute via `meta.actual_model` (planned→actual reassignments are scored to the actual performer).

#### Required comparison tables (verbatim section titles)

**## Model comparison** (per `actual_model` / display name; one row per participant):

| Column | Definition |
|---|---|
| Candidates | Distinct candidates emitted |
| Confirmed | Candidates confirmed by validation |
| Rejected | Candidates disproved |
| Unresolved | Candidates lacking enough evidence |
| Unique confirmed | Confirmed issues found only by this agent |
| Shared confirmed | Confirmed issues also found by another agent |
| Precision | `confirmed / (confirmed + rejected)`, or `—` when denominator is 0 |
| Wall time | Sum of slot durations for this agent (`ended_at − started_at` from meta; see wall-time rules) |
| Cost | Use the per-model USD rollup when `sessions_matched > 0`, including a priced $0.00. Mark partial coverage with the priced/total slot count. Use `—` when no slot has a price. |
| Peak ctx (max / avg) | Max and mean `peak_context_tokens` across that agent’s matched sessions (from agentsview) |
| Compactions | Sum across sessions with measured compactions, including zero. Use `—` for missing measurements. |

#### Additional confirmed findings

Include one collapsed section in every enabled summary, including display-only reviews. Populate it from the final confirmed findings after removing root causes already covered by an existing discussion or a verified new inline comment. In display-only mode, remove findings already shown in the main list. Keep findings that exceed the eight-low inline cap or lack a usable inline anchor.

```markdown
<details>
<summary>Additional confirmed findings (N)</summary>

- **Title (severity).** Impact and suggested fix. [path:line](source permalink at the reviewed commit)

</details>
```

Replace N with the number of entries. When it is zero, write `None.` inside the block. For a local diff, use a file and line reference. On re-review, compare earlier summary entries by root cause as well as inline discussions to avoid repeating a finding already reported. Count any such prior coverage with existing discussions.

#### Other required comparisons

Also include **## Role comparison** (candidates / confirmed / rejected / unresolved / unique-to-role) and **## Per-round** (new candidates / new confirmed / rejected / unresolved). Add **Posted findings by severity** when posting.

Publication headings (verbatim, no numeric prefixes; merits verdict on the `## Merits — …` line):

```text
## Merits — <verdict>
## Scope — <in scope | minor creep | split or justify | over-built>
## Rejected on validation — recorded so they are not re-raised
## Open questions
```

Merits: ≤3 items, one paragraph each; on split verdicts use the least favourable and report the split.
Scope: the merits scope table, merged across participants (the least favourable scope verdict wins; report a split). Keep rows for the task's areas and every flagged area, at most 8. When the verdict is `split or justify` or `over-built`, also list it first in the summary's lead paragraph and ask the author to reply with a split, a trim, or a justification before merge. Scope is not a severity-ranked finding and is never posted inline.
Rejected register: ≤12 rows, only re-raise-worthy claims with concrete refutation; call out invented symbols/lines. Open questions: one line per unresolved candidate that needs a missing instrument.

#### Wall time

- Prefer `meta.started_at` / `meta.ended_at` (or `completed_at`) per slot. Duration = end − start.
- If meta lacks times, use agentsview `started_at` / `ended_at` for the matched session.
- Report **per-agent wall** (sum of that agent’s slot durations — concurrent slots sum; this is agent-minutes, not calendar span) and **run wall** (calendar: earliest slot start → latest slot end).
- Also note threads that hit the profile wall-clock / exit 124 separately (timeouts ≠ wall column).

#### Cost + wall via agentsview (required when the CLI is available)

Do **not** hand-roll jq loops or trust OpenCode UI `$0.0000` session.cost. Use the bundled helper (meta + `.session` sidecars + title rediscovery + optional Claude children):

```bash
bun …/many-brain-one-task/mbot-run.ts usage --run-dir .tmp/ultra-N
# optional: --title-prefix 'ultra|acme-inc/server|!2783' --since 14d --include-claude-children
# writes .tmp/ultra-N/agentsview-usage.json and prints the same JSON on stdout
```

The helper resolves session ids from `results/*.meta.json` / `*.out.session`, normalizes `ses_…` → `opencode:ses_…`, calls `agentsview session usage` + `session get` (or `GET /api/v1/sessions/{id}/usage` on `AGENTSVIEW_URL` when the CLI is missing), rediscovers OpenCode sessions whose `first_message` starts with the structured title prefix, and rolls up per-slot / per-model **wall, cost, peak context, and compactions**. Fold `totals` and `by_model` into `run-summary.json` (`cost.*`, `wall.*`, `peak_context_*`, `compaction_*`). Mark unmatched slots explicitly rather than inventing zeros. If agentsview is missing and `AGENTSVIEW_URL` is unset, pass `--no-agentsview` (wall from meta only) or accept `cost_source: unavailable` — do not block publication solely on cost.

Context signals (from agentsview when matched) — **always separate parent vs slice** (same model family can be both the orchestrator and a participant):

- `by_role.parent` — orchestrator session(s): peak context + compaction counts answer “did the parent drown in context?”
- `by_role.slice` — participant threads only: peak min/avg/max answer “are slices too big or too small?”
- `by_model_slices` — per-model rollup with parents excluded (so Opus parent does not inflate Opus slice peaks)
- `parents[]` / `slices[]` — raw rows

Call out under run accounting:

1. **Parent:** if `compaction_count`/`mid_task_compaction_count` > 0 or peak ≥ ~200k — control plane is context-stressed; trust disk artifacts over chat memory.  
2. **Slices:** peak max ≥ ~250k → packs too large; peak avg < ~40k and max < ~60k → possibly under-fed; mid-range → size OK.

#### Run accounting (in prepared-summary + run-summary.json)

- Resolved model IDs, providers, harnesses, reasoning variants (planned → actual when reassigned)
- Threads: planned primary slots / completed / retried / timed out (exit 124) / never started / backups used
- Wall: run calendar span + per-agent agent-minutes
- Cost: total USD + per-model + session match rate (agentsview)
- Peak context: run max/avg + per-model max/avg; flag models that compacted mid-task
- Compactions: total + mid-task counts per model (from agentsview `session get`)
- Distinct `--out` paths and any clobber/recovery/remap events

`run-summary.json` must also record: `ultra_review` (from `STATE.json`), `mode` (`"full"` or `"quick"`), `scope_verdict`, `size_tier`, `reviewable_lines`, `buckets`, `participants`, `bucket_slots` (`7 × buckets` in full `medium`/`standard`, `4 × buckets` in `--quick` `medium`/`standard`, `participants` in `small`), `merits_slots`, `integration_slots`, `video_slots`, `planned_primary_slots`, with retries/timeouts/incomplete/auxiliary slots counted separately so they do not inflate the planned primary total.

**Scoring hygiene:** exit 124 with a complete `.out` = completed; re-stat before marking incomplete; retry + original both score if both rich; self-duplicates of an already-posted finding affect thread counts only, not Unique/Shared.

When posting the summary comment, include the Model comparison table (with wall + cost columns) and a short run-accounting note under it — not a prose-only recap.

### 10. Post or display

Git-diff / `--no-post`: display only.  
No confirmed: single summary comment with `**AI Ultra Review <version>**` header.  
Post eligible findings inline in severity order, with at most **eight low-severity inline comments**. Verify which comments exist before finalizing the additional findings section.

Header on every inline (`<version>` from `STATE.json` `ultra_review.version`, currently `0.15`):

```text
> **AI Ultra Review 0.15** · Commit: <sha> · Severity: <…> · Role: <…> · Flagged by: <…>
```

Severities: `critical` | `high` | `medium` | `low`. Merits has no severity / no inline.  
Suggestion blocks: follow platform skill line-range rules (GitLab multi-line needs `suggestion:-N+M`).  
GitHub inline: MCP tool preferred; else gh-cli. GitLab: glab discussions API + DiffNote check.

### 11. Label

Apply `:Reviewed-By-AI-Ultra` after post (not in git-diff / cancel).

## Notes

- Dependencies: `gh` or `glab`, `jq`, `git`, `bun`; optional `agentsview` CLI or `AGENTSVIEW_URL` (HTTP) for per-session cost/wall
- Create a todo list before starting  
- Ultra and `/colin-review` are independent comment streams  
- Benchmark with pinned base/head snapshots; never claim improvement from unvalidated finding count alone  
- Structured OpenCode `--title` (`ultra|…`) is required so agentsview can re-find sessions when meta.session_id is missing  

