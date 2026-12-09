# Diagnostics checklist

Write a per-run checklist file. Default name:
`.tmp/cclsp-fix-diagnostics-<scope>-<YYYY-MM-DD>.md`, where `<scope>` is a
slug describing the run (`fullsweep`, `branch-feature-x`, `PR-1234`,
`src-foo`, etc.). Use `.tmp/` because most projects gitignore it; use the project’s ignored scratch location if different.

The checklist file is **state, not instructions** — the skill carries the
instructions, the checklist carries the per-run findings and progress
markers. Structure:

```markdown
# CCLSP Fix Diagnostics — <scope> — <date>

Scope: <how the user described it, plus resolved file count>
Started: <UTC timestamp>
Languages: <extensions covered by an LSP>

## Chunks

Legend: `[ ]` not started · `[~]` in progress · `[/]` split into sub-chunks · `[x]` done · `[D]` chunk deferred

- [ ] **<chunk-name>** — `<glob or path list>`
  - Findings:

## Run log

<append a one-line entry per session: timestamp, chunks touched, errors fixed, errors deferred>
```

For each finding within a chunk, append a per-error checkbox under the
chunk's `Findings:` heading:

```markdown
  - [ ] <abs-path>:<line> — [<code>] <message>
```

Use `[x]` after fixing, `[D]` after deferring (with `→ reason`).
