---
name: colin-mr-description
description: Write or update the description of a GitHub PR or GitLab MR - summary, why, changes, demo videos and screenshots of changed UI, exact test plan, AI attribution, and a validated educational brief. Use whenever creating a PR/MR, rewriting its description, or posting a note for new commits on an existing one. Do not use when the user asks for a quick, fast, or simple PR/MR.
---

# MR Description

Write the description a reviewer reads first: what changed, why, what changed on screen, how it was verified, and, for non-trivial changes, a grounded educational brief. Works for GitHub PRs and GitLab MRs, for new ones and for updates.

Callers such as Megamind may pass an attribution label, an evidence directory, a brief heading, and output paths. Use them when given; otherwise use the defaults below.

## Gather

Collect before writing:

- Base and head branch; `git log --oneline <base>..HEAD`; `git diff --stat <base>...HEAD`
- Relevant diffs or file excerpts for the changes that matter
- The request: task/ticket/issue ID and link, user instructions, plan or spec
- Decisions made in the session and alternatives rejected
- Verification commands that actually ran, with outcomes
- Caller-provided evidence (for example a run directory), which outranks session memory
- The existing description, when the PR/MR already exists
- The user-visible pages, screens, or interactive flows the diff changes (templates, components, forms, dialogs, config screens, CLI output), for the demo videos and screenshots

## Body

Write the body to a file, never an inline HEREDOC.

```markdown
> **<Label>** · By: <harness> with <model>

## Summary

## Why

## Changes

## Demos

## Screenshots

## Test Plan

## Risk and Rollout

## Educational Brief
```

- **Attribution line**: include only when an agent authored the code. Default label `AI`; callers may override it (Megamind uses `AI Megamind`). Omit the line when a human wrote the code and the agent only ships it.
- **Summary**: two to four sentences on the outcome. No file inventory.
- **Why**: the problem or request, with the task/ticket link when one exists.
- **Changes**: grouped by behavior or component, not by file. Call out anything a reviewer could miss: migrations, config, public API, removed behavior.
- **Demos**: see below.
- **Screenshots**: see below.
- **Test Plan**: exact commands and outcomes (`bun test` - 212 passed). List what was not run and why. Never claim a check that did not run.
- **Risk and Rollout**: only when there is something real: migrations, flags, deploy order, backwards compatibility, rollback. Otherwise drop the section.
- **Educational Brief**: see below.

Link only what a reviewer can open: commits, files on the branch, tickets, CI runs, uploaded attachments. Never reference local paths such as `.tmp/`, scratch dirs, or `/home/...`; summarize their content instead.

## Demos

Include short demo videos (`.mp4`) **by default** whenever the change alters something a user sees or interacts with. **Exempt a change only when a video is truly unnecessary** — backend-only, tests, refactors, dependencies, docs wording, a static CSS or copy tweak with zero interaction, or when no running app can show the change. **Err on the side of recording videos**, and **still keep `## Screenshots` as well** (for dark mode, narrow/mobile viewports, fault/empty states, and static comparisons). When skipped for a visible change, omit `## Demos` and explain why in `## Test Plan`.

1. List each major user-facing flow the diff adds or changes. Aim for one focused 20–45 s clip per major feature or workflow (soft ceiling ~60 s); split distinct modes into numbered clips (`NN-subject.mp4`).
2. Load the project's video skill when it has one (for example `shipstream-videos`) and follow its capture, pacing, compression, and framing rules. Otherwise use a **two-phase explore-then-record** workflow (`agent-browser` or Playwright at 2× density + `ffmpeg` H.264 `yuv420p` `+faststart`, targeting ≤ 4 MB per clip): explore and rehearse auth/selectors with recording OFF, then run one self-contained script with recording ON (zero LLM calls inside the recording window; smooth human-paced cursor glides, visible typing, and clean rest frames). Use sample data only and restore any changed config or data afterwards.
3. **Inspect every final compressed video at `high` resolution** (1–3 FPS; never rely on `low`-resolution skims for UI checks) before posting. Confirm the opening frame is clean (no login screen or spinner), cursor movement and hover/click feedback are legible, popovers/dropdowns position and dismiss cleanly, controls are unclipped and readable, and summary/state indicators stay in sync. For new features, redesigns, or multi-step flows, prefer a **cold high-res video review** by a fresh reviewer who did not write the code (preferring **Gemini 4 Neon `high`** native video decoding at 1–3 FPS, optionally paired with **GPT-6.3 Astra `high`** native-resolution `ffmpeg` frame crops). When the change caused a defect, fix it before posting (or report it to the caller), then re-record and inspect again. **Never post a video nobody watched.**
4. Host the videos:
   - GitLab: upload each `.mp4` via the project uploads endpoint (see `glab-cli` reference) and embed the returned `markdown` (`![Caption](/uploads/<hash>/file.mp4)`), never `full_path`. GitLab renders inline HTML5 `<video>` players automatically.
   - GitHub: `snip-upload --no-copy --no-random <file.mp4>` when available, or link a hosted attachment; do not commit `.mp4` files to the branch.
5. Under `## Demos`, put a one-line caption above each player stating what flow it demonstrates. For 3+ clips, keep the primary flow visible and optionally place secondary clips inside `<details><summary>...</summary>...</details>`.

## Screenshots

Still include static screenshots alongside `## Demos` whenever the change alters something a user sees: a page, screen, form, dialog, email, or terminal output — especially dark mode, narrow/mobile viewports, fault/empty states, and static before/after comparisons. Skip them only when nothing visible changed (backend-only, tests, refactors, dependencies, docs wording) or when no running app can show the change; then omit the heading, and say in the Test Plan why there are none when the change is visible but could not be captured.

1. List each changed page and each meaningful state: before/after when the change is a redesign, and every new mode or variant of a setting (for example, a field shown versus hidden). Derive the list from the diff: every render branch it adds or alters is a state, including error, blocked, empty and recovery branches that only a fault reaches. Force those the way the tests do (request interception, SQL, fixtures) instead of skipping them.
2. Load the project's screenshot skill when it has one (for example `acme-screenshots`) and follow its capture, framing, and format rules. Otherwise capture desktop pages at 1200 px wide, at 2x pixel density when the tool supports it, without global headers or footers, cropped to the subject.
3. Use a local or review environment with sample data only: no secrets, real customer data, or personal emails. Delegate capture to a sub-agent when the harness supports it. Have it snapshot any config or data it changes to reach a state, and restore it afterwards.
4. Save files as `NN-subject.<ext>` in reading order. Open every image and inspect it as a UI reviewer: it shows the intended state; no orphaned separator or label, empty section, clipped or misaligned element, inconsistent note style, or wording that names something absent or not applicable; no cursor, focus ring, spinner, or debug toolbar. When the change under review caused an anomaly, fix it before posting (or report it to the caller), then recapture and inspect again. Never post a screenshot nobody has looked at.
5. Host the images:
   - GitLab: upload each file via the project uploads endpoint (see `glab-cli` reference) and embed the returned `markdown`, never `full_path`.
   - GitHub: `snip-upload --no-copy --no-random <file>` when available. Otherwise report that the screenshots could not be attached; do not commit them to the branch.
6. Under `## Screenshots`, put a one-line caption above each image saying what page and state it shows. Note anything the environment could not render faithfully (for example a third-party widget blocked on plain `http`).

## Educational Brief

Include a brief by default. Skip it only for trivial changes: a small single-file fix, typo, rename, formatting, dependency or version bump, revert, generated-files-only, or docs wording. When skipped, omit the heading entirely.

1. Load `educational-brief`. Delegate synthesis to a sub-agent when the harness supports it, passing the gathered inputs and an output path: the caller's, otherwise `educational-material.md` in a fresh temp dir outside the repo.
2. Validate the result before posting:
   1. Spot-check each substantive claim against diffs, changed files, command output, or caller evidence.
   2. Correct or remove claims that are ungrounded, overstated, stale, or unsupported.
   3. Check every diagram against the actual code structure. For tldraw, confirm each referenced PNG and its `.tldr` source exist; for Mermaid, confirm the lint passed.
   4. Write `educational-validation.md` beside the brief: claim groups checked, corrections, residual uncertainty.
3. Host diagram images:
   - GitLab: upload each PNG via the project uploads endpoint (see `glab-cli` reference) and embed the returned `markdown`, never `full_path`.
   - GitHub: there is no attachment API. Use `snip-upload --no-copy --no-random <png>` when available; otherwise redraw the diagram as Mermaid, which GitHub renders natively.
   - Keep the `.tldr` source and local PNG beside the brief.
4. Insert the brief under `## Educational Brief` (or the caller's heading) and demote its own `##` headings to `###`.

## Create or Update

Create:

- GitLab: `bun "${CLAUDE_SKILL_DIR}/../glab-cli/ship-mr.ts" --title "<title>" --description-file /abs/body.md`.
- GitHub: `gh pr create --title "<title>" --body-file /abs/body.md`.

Update an existing description:

1. Fetch the current body: `gh pr view <N> --json body -q .body`, or `glab mr view <IID> --output json` and read `description`.
2. Replace only the sections this skill owns, matched by heading. Preserve human-written text and sections added by others. Never append a second copy of a heading.
3. Compare the description with `git diff <target>...HEAD` and the new commits. The description must always reflect what the branch actually does now: behavior added, removed, or changed, logic, design decisions, config options, scope. Refresh Summary, Changes, Demos, Screenshots, and Test Plan whenever any of that moved, deleting text about anything no longer true. Skip the rewrite only for a purely superficial push (typo, formatting, rename, comment, lint, test-only with no behavior change):
   - **Record new demo videos** for any newly added interactive user-visible flows (creating `## Demos` if it was previously omitted), and **re-record existing videos** whenever new commits change a demonstrated flow or fix UI defects shown in an earlier clip. Never leave stale pre-fix demos on an updated PR/MR.
   - **Capture new screenshots** for any user-visible features, pages, dialogs, or states added or newly modified by the update (creating the `## Screenshots` section if it was previously omitted).
   - **Recapture existing screenshots** whenever new commits change a page or state they show, so `## Screenshots` always reflects the **post-update functionality**. Never leave pre-update screenshots or skip screenshots for newly added UI on an update.
   - Revise the brief when architecture, design, or a recorded decision changed materially.
   - End the body with `Described at: <short-sha>` (HEAD at review time). Bump it on every push, including ones that skip the rewrite, so a reader can see how current the description is. Replace the existing footer; never add a second.
4. Write the full body back: `gh pr edit <N> --body-file /abs/body.md`, or `ship-mr.ts --description-file /abs/body.md` (which replaces the whole description).

For new commits pushed to an existing PR/MR, also post a short note (`gh pr comment --body-file`, or `ship-mr.ts --note-file`). When the agent authored the commit, start it with:

```text
> **AI Commit Note** · Commit: <sha> · By: <harness> with <model>

<short description>
```

Omit the header when the human wrote the code.

If a platform call fails (permissions, API error), record the exact command and error excerpt in the caller's artifact or the final reply, and continue. Do not loop on retries.
