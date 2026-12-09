---
name: infographic
description: 'Generate a self-contained image-generation prompt for an infographic.'
---

# Infographic Prompt Generator

Produce a single self-contained image-generation prompt that takes a complex change (MR, PR, ticket, feature, RFC, recent work) and turns it into one infographic that conveys the WHY, BEFORE → AFTER, and OPERATIONAL IMPACT to people who will not read code.

You are not generating the image. You are generating the prompt that another tool/agent will use to generate the image. The downstream agent will not have access to this conversation, the repo, or the ticket — every concrete fact it needs must be inlined into the prompt.

### User special requests
--------------------------------------------------
$ARGUMENTS
--------------------------------------------------

## When to use

Trigger on phrases like:

- "Make / draft / write / design an infographic for [this MR / PR / branch / ticket / change]"
- "Visual / one-pager / explainer / TL;DR graphic for the change"
- "Create a graphic to attach to the merge request"
- "Distill this work into an infographic"
- Explicit: `/infographic` or `/colin-infographic` (slash commands), or any user mention of "the infographic skill"

Do NOT trigger when the user asks for the actual image (defer to image-generation tools or skills like `nano-banana`; inside agy, use the native image-generator subagent).

## Outputs

Default: `.tmp/PROMPT_Infographic-<slug>.md` inside the project root. Create `.tmp/` if missing.

Override via the user's request:

- "save it to <path>" → use that path verbatim
- "stdout" / "print it" → emit to chat instead of file
- "no slug" → use `.tmp/PROMPT_Infographic.md`

The slug is lowercase, kebab-case, ≤ 40 chars, derived from (in priority order):

1. Ticket / issue ID present in scope (e.g. `dev-2981`, `wl-005`).
2. MR/PR title's main noun phrase (e.g. `per-tenant-kafka-topics`).
3. Branch name with `wip/`, `feat/`, `fix/` prefix stripped.
4. Topic phrase the user typed in the request.

If multiple candidates exist, prefer the most operator-meaningful one (ticket > feature noun > branch).

## Step 1 — Resolve scope

Determine what the infographic is about. Honor the user's explicit hint first; otherwise infer.

| User said | Scope |
|---|---|
| "for this MR / PR / merge request / pull request" or any URL | Open MR/PR for the current branch (or the URL). Use `gh-cli` / `glab-cli` skill for fetch. |
| "for this branch" / "what I just did" / nothing | Current branch vs its base; pull commit log + MR/PR if open; pull recent ledger files if any (`.tmp/uber-code-*/`, `PLANS-*`, `SPECS-*`). |
| "for ticket DEV-NNNN" / "JIRA NNN" / "WL-NNN" / "issue NN" | Fetch the ticket body (gh / glab / jira / clickup as available); the diff is secondary unless requested. |
| "for the feature in <dir>" | Diff scoped to that path; use `git log -- <dir>` to bound the topic. |
| "for SPECS-foo.md" / "for PLANS-foo.md" / a single spec or plan | Read the file; it is the source of truth. |
| "for the RFC at URL" | Fetch the URL via `WebFetch`. |

If nothing in context tells you which change to summarize, ask one focused question and stop. Do not guess the topic.

## Step 2 — Gather only the operational story

The infographic is about **business logic and operational impact**. By default, EXCLUDE everything below from the prompt unless the user explicitly says "include technical details":

- File paths, line numbers, function names, class names
- Commit SHAs, branch names, MR/PR numbers (the MR/PR ID may appear once as a stamp; that is fine)
- Test names, framework names, lint/format outputs, coverage percentages (one summary number is OK)
- Implementation language, library versions, ORM choices
- Internal abbreviations only the team uses, unless they appear verbatim in the source materials

INCLUDE:

- The pain it relieves (the BEFORE state, in operator/user terms)
- The new behavior (the AFTER state, in operator/user terms)
- The transformation arrows that flip between them
- Any "interesting decisions" — non-obvious choices and the reasoning, especially trade-offs
- Operational impact (capacity, isolation, blast radius, recovery time, data safety, cost, UX) with concrete numbers when known
- Failure modes the change protects against (chaos scenarios, error budgets, edge cases)
- Roll-out / migration story if the change is breaking
- One terminal "result" or "shipped state" stat (e.g. "13/13 CI jobs green in 4 min")

If the source materials contain numbered decisions (D1, D2, ...), preserve those identifiers. They are anchors reviewers may want.

If the source materials contain named scenarios (K-04, S-12, ...), preserve those identifiers and pair them with one-sentence descriptions.

## Step 3 — Decide visual structure

Pick one structure based on the change's shape:

| Shape of the change | Suggested layout |
|---|---|
| Replaces a thing with another thing | BEFORE / AFTER side-by-side with arrows in between |
| Adds a missing capability | One large block "what was impossible" → "what is now possible" |
| Refactor / rename with no user-visible behavior change | Grid of "old name → new name" + a "why this rename matters" panel |
| Bug fix / security fix | "Failure scenario" panel → "Mitigation" panel → "Detection" panel |
| Performance / cost win | Left: "old characteristic + number" → Right: "new characteristic + number" + the lever pulled |
| Spec or RFC | Three vertical panels: "Problem", "Proposal", "Trade-offs" |
| Process / workflow | Left-to-right pipeline diagram with annotated stages |
| Multi-decision design (5+ Ds) | A central concept with a ring of decision badges; each badge has the decision id + 1-line rationale |

If the user gave a hint about layout, honor it.

Always keep:

- One clear focal point (usually the AFTER state, or the central concept).
- Pre-resolved text — never `<insert here>` placeholders.
- A constraints block telling the image agent what NOT to draw.

## Step 4 — Write the prompt file

Write the prompt using the template below. Fill EVERY brace `{...}`. Do not leave any token unresolved. Resolve numbers concretely (don't say "improved performance" — say "median p99 dropped from 850 ms to 90 ms" if you have it; if you don't have it, drop the claim).

Use the [prompt template](references/prompt-template.md) for the output structure.

## Step 5 — Quality bar

Before saving the file, run this self-check:

1. **Self-containedness.** A reader who has never seen this repo, ticket, or conversation could read the prompt and produce the right infographic. No `<insert>`, no "see the plan", no relative references.
2. **No leakage.** Grep your own output for: file extensions like `.py`, `.ts`, `.go`; SHA-like 7-40-char hex strings; the word `commit`; the word `branch` (other than in the canonical identifier); `def `, `class `, `import `, `function`. If any of those appear in the prompt body (not in this skill's own instructions), revise.
3. **Concrete numbers.** Either you have the number and you state it, or you remove the claim. No fuzzy "fast", "many", "fewer".
4. **Decision IDs preserved.** If the source materials say "D2 forced from `target_id` to `target_name`", the prompt must say "D2" and a one-line rationale that operator-stakeholders can read.
5. **Single canonical identifier.** The MR/PR/ticket id appears exactly once, as a stamp. Not in every section.
6. **Layout fits the change.** If the change is a rename, do not use BEFORE/AFTER halves; use a grid. Match the structure to the shape of the work.

If any check fails, fix the prompt before writing.

## Step 6 — Save and report

For file output, write to `.tmp/PROMPT_Infographic-<slug>.md` or the path the user specified. Create its parent directory if needed.

Report to the user, in chat, in 4 lines or less:

```
✓ Wrote .tmp/PROMPT_Infographic-<slug>.md (<size> bytes, <N> sections)
Layout: <chosen layout>
Slug derived from: <source>
Pipe to your image tool, e.g.:
  - nano-banana skill (or, inside agy, the native image-generator subagent)
  - notebooklm skill
  - codex-cli skill
```

If the user requested stdout, return the prompt in chat. Otherwise report the file path.

## Edge cases

- **Mixed change (feature + refactor).** Pick the dominant shape and list the secondary as a side panel.
- **No public ticket/MR.** Use the branch name as the canonical identifier and note "internal change" in §Audience.
- **The user says "make it technical".** Override Step 2's exclusion list, but still keep file paths to a maximum of 5 (the most architecturally significant ones), and keep the prompt within the section structure.
- **The user gave only a one-line topic with no context to gather.** Generate a prompt with `[NEEDS DATA]` markers exactly where facts are missing, and STOP rather than fabricate. Tell the user which facts are missing.
- **Multiple iterations.** If the user asks for a revision, read the existing file and edit only the affected sections — preserve the slug.
