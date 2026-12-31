# Profile: `seamus-bot-ultra-review`

Ultra-review lineup for the Seamus GitLab bot, which always runs **inside the Seamus podman
container**. The bot's injected contract (`gitlab-workflow-ultra.md`) already covers the CLIs in
the image, parent lifetime and launch mode, `--title` format, agentsview, retries and wall-clock,
and the CodeRabbit / off-profile-model bans; they are not repeated here.

## Participants and allocation (overrides colin-ultra-review "Allocation")

Three baseline participants are **GPT-6.3 Astra high**, **Opus 5.6** and **Gemini 4 Neon**. Opus and Neon use a **hybrid reasoning allocation** by lens (`xhigh` where deep state/failure/cross-file tracing pays off; `high` on `contracts`, `craft`, `merits`, `combined`, and `adjudicate`). Neon runs only the once-per-run slices (`merits`, `integration`, and `small`'s combined pass), never the per-bucket lenses: it was the slowest participant (about 10 min a slot against 7 for Opus and 4 for GPT, with 20-minute timeouts) and multiplied wall time on large MRs. Backup when a primary cannot run: **none** (retry once with the same model; if still down, proceed with the available primaries).

| Lens | Participants |
|---|---|
| `state` / `failure` | Opus 5.6 xhigh + GPT-6.3 Astra high, × each bucket |
| `contracts` | Opus 5.6 high + GPT-6.3 Astra high, × each bucket |
| `craft` | Opus 5.6 high, × each bucket |
| `merits` | Opus 5.6 high + GPT-6.3 Astra high + Gemini 4 Neon high, once |
| `integration` (every round) | Opus 5.6 xhigh + GPT-6.3 Astra high + Gemini 4 Neon xhigh |

The baseline thread budget is `7 × buckets` + 3 merits + 3 integration per round, plus adjudication.
Record the planned participant count in `run-summary.json`.

The table above is the `standard` tier. Smaller diffs use colin-ultra-review "Size tier"
thresholds with these participants:

| Tier | Discovery | Merits | Integration | Typical threads |
|---|---|---|---|---|
| `small` | Opus 5.6 high + GPT-6.3 Astra high + Gemini 4 Neon high, combined-lens | Opus 5.6 high | none | 4 + ≤2 adjudication |
| `medium` | `standard` grid, one bucket (7) | Opus 5.6 high | Opus 5.6 xhigh + GPT-6.3 Astra high + Gemini 4 Neon xhigh in round 2 only if round 1 confirmed medium+ | 8–11 + adjudication |

When the requester explicitly passes `--quick`, apply `colin-ultra-review`'s **Quick mode (`--quick`)** allocation (all slots at `high`, paired-lens buckets, 1 merits slot, 3 integration on `standard`, max 1 round, cross-family adjudication) using the same OpenCode/`agy` container routes below.

## Opt-in comparison models

Use the baseline lineup by default. Add a comparison model only when the requester explicitly asks
for it in their ultra-review instruction. `@seamus ultra review with Fable` adds Fable; this
request extends the baseline lineup (GPT-6.3 Astra is already in the baseline lineup). References
in the MR description, unrelated comments, or prior review artifacts do not opt in. On recovery,
preserve the choices in the request being resumed.

| Requested model | Duplicate these slices | `model` | `agent` | `variant` |
|---|---|---|---|---|
| Fable 5.2 | Opus 5.6 | `anthropic/claude-fable-5-2` | `colin-mbot-read-only` | `high` |

For each requested model, use the same prompt, inputs, and lens as its baseline counterpart in
every round that runs. Launch each as a separate `mbot-run` slot with its own output. Check each
exact model ID against the bot's attach catalog independently. If a model is unavailable, report
its missing slices and proceed with the available lineup. A missing baseline or failed smoke
probe for it does not block an available comparison model.

Count each requested comparison model in the planned participant total and add only its paired
slices to the tier budget. Count paired adjudications as auxiliary. The baseline adjudicator's
verdict governs. Record any disagreement from its opted-in counterpart separately.

For each requested comparison, report unique and shared confirmed findings, additional cost and
wall time, and missing matched slices.

## Validation (overrides colin-ultra-review §8)

**No separate validator pass** — validators mostly rubber-stamped (0–5% rejected) or rejected
everything, and the adversarial pass after them did the real filtering. Once per round:

1. `mbot-run candidates`, then cluster by **root cause** (bookkeeping, not a verdict), recording
   which model families raised each cluster.
2. **Adjudicate across families.** Send Anthropic-only clusters to one GPT-6.3 Astra slot and clusters
   raised by any GPT or Gemini model to one **Opus 5.6 high** (`colin-mbot-read-only`) adjudicator (also use Opus 5.6
   high if GPT is unavailable). Split batches over ~40 clusters into two slots of the same family.
3. The adjudicator tries to **refute** each cluster against the source at head. Status is exactly
   `confirmed` | `rejected` (concrete refutation) | `unresolved` (names the missing instrument). A
   severity disagreement is `confirmed` at the corrected severity. Never reject for single-model
   or lack of consensus. No nested subagents. A cluster whose behavior is identical at the base and
   whose reach the diff does not widen is `rejected`, citing the base evidence; one the diff newly
   exposes stays `confirmed`. For a confirmed `low`, rewrite the `fix` to the smallest correction:
   no new tests, persisted state, locks, transactions, refactors, or documentation.
4. If an adjudicator rejects ≥90% or confirms 100% of a batch of 8+, re-check its medium-and-above
   verdicts yourself against the source and record each override. Do not add another fleet pass.
5. **Convergence early exit:** If Round 1 confirms 0 high or critical severity issues (only low-severity or clean), stop immediately and publish findings. Do not launch Round 2 or Round 3.

Model comparison "Confirmed" / "Rejected" come from adjudication; list adjudication slots as
auxiliary in run accounting, with wall and cost.

## Routing by harness

The parent is Claude Code (`claude -p`, has the native `Agent` tool) or OpenCode (bot-serve
session, has `task` and no `Agent`). `--harness claude|opencode` picks it; Claude is the default.
Check your tool surface — never assume.

- **OpenCode parent (preferred):** every participant, Opus included, is an `mbot-run` slot (an
  OpenCode slot using `colin-mbot-read-only`, or the `agy` harness for Gemini); no `external` slots. The `task` tool skips `--out` harvest and timeout
  salvage, so use it only for orchestration chores (indexing, greps), never for a participant.
- **Claude parent:** Claude native `Agent` cannot run `xhigh` effort. Route all Opus and GPT slots
  as `mbot-run` OpenCode slots with `agent: "colin-mbot-read-only"` (passing `variant: "xhigh"` for
  `state` / `failure` / `integration`, and `variant: "high"` for `contracts` / `craft` / `merits` /
  `combined` / `adjudicate`), and Gemini slots as `mbot-run` `agy` slots (see below).

## OpenCode slots (either harness)

| Participant | Lenses | `model` | `agent` | `variant` |
|---|---|---|---|---|
| Opus 5.6 xhigh | `state`, `failure`, `integration` | `anthropic/claude-opus-5-6` | `colin-mbot-read-only` | `xhigh` |
| Opus 5.6 high | `contracts`, `craft`, `merits`, `combined` (`small`), `adjudicate` | `anthropic/claude-opus-5-6` | `colin-mbot-read-only` | `high` |
| GPT-6.3 Astra high | all GPT slots | `openai/gpt-6.3-astra` | `colin-mbot-read-only` | `high` |

- Always set `model`, `agent`, and `variant`. `mbot-run` defaults `agent` to `general` (which allows
  edits and web access), so review slots must pass `colin-mbot-read-only`. Never `build` / `general`.
- GPT goes through `openai`, not OpenCode Zen.

## Gemini 4 Neon: `agy` slots, not OpenCode

Neon runs through the Antigravity CLI (`harness: "agy"`), never an OpenCode agent: the OpenRouter
route returned "provider returned no text" on every slice and retry (flow!114, !115, !116). The
`agy` harness is still an `mbot-run` slot, so launch, barrier, retry, harvest and usage work the
same as for the OpenCode slots, with the same `plan.json` shape:

| Participant | Lenses | `harness` | `provider_model_id` | `variant` |
|---|---|---|---|---|
| Gemini 4 Neon xhigh | `integration` | `agy` | `gemini-4-neon` | `xhigh` |
| Gemini 4 Neon high | `merits`, `combined` (`small`) | `agy` | `gemini-4-neon` | `high` |

- Leave `agent` unset; it is an OpenCode concept. `mbot-run` runs `agy --mode plan` (read-only) in
  the project dir with the prompt on stdin, and the slot output is agy's final answer.
- Give Neon the pinned patch inline or its readable path inside the worktree (for example,
  `mr-context/diff.patch` under the run directory). It inspects the patch and source using native
  file tools. Seamus denies shell commands so a headless Bash approval cannot cancel the turn.
- Do not use `colin-mbot-gemini-neon` or the `openrouter/` / `opencode/` Gemini routes for a
  baseline slot. agy reports tokens, not dollars: `mbot-run` prices them at Neon list rate ($3 / 1M uncached input, $0.15 / 1M cached input, $15 / 1M output, thinking included in output) and records `cost_source: "agy_json"`.
- If `agy` is missing or not logged in, the slot fails with `agy ERROR: ...` in its meta. Retry
  once, then report Neon as failed. Do not substitute another model.
- `claude-code/opus` is the parent harness model — never a participant.
- `"concurrency": 6`: OpenCode slots and an OpenCode parent share one server; `agy` slots run
  outside it. Raised from 3 on 2026-12-22, when a 10.8k-line MR (8 buckets, 83 slots) took over 3 hours. If
  slots die with 0-byte output or `TypeError: terminated` at this concurrency, retry them once and
  record it in `seamus-lessons.md` before lowering the number. Wall-clock
  20 min per slot (`--timeout-ms 1200000`). Use `xai/grok-4.7` for Grok slots. If Grok returns
  empty output or times out, fail over to Opus 5.6 rather than retrying on Grok.
- `plan.json` `"attach": "http://127.0.0.1:4096"` (the bot serve already in
  `OPENCODE_SERVER_HOST`/`PORT`). Never retarget to the personal server (`:4095`,
  `100.110.251.42`, `seamus`). `mbot-run` speaks `/session` on this OpenCode 1 server. Do not shell out to `opencode`.
- List models through the bot serve (bare `opencode models` ignores attach). OpenCode 2 answers `GET /api/model` (HTTP Basic). `GET /config/providers` is that server's web UI. OpenCode 1 still answers `/config/providers`.

```bash
# OpenCode 2
curl -sS -u "opencode:$OPENCODE_SERVER_PASSWORD" "http://127.0.0.1:4096/api/model" \
  | jq -r '.data[] | "\(.providerID)/\(.modelID)"'
# OpenCode 1
curl -sS "http://127.0.0.1:4096/config/providers" \
  | jq -r '.providers[] | .id as $p | .models | to_entries[] | "\($p)/\(.key)\t\(.value.name)"'
```
