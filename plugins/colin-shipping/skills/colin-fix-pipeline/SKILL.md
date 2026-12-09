---
name: colin-fix-pipeline
slash: true
disable-model-invocation: true
description: Fix failing CI pipeline (GitHub Actions or GitLab CI) for the current branch
---

# Fix CI

Identify the hosting platform and intended branch or request from the repository state. Load `gh-cli` or `glab-cli` as appropriate. Resolve the pipeline for the current head and distinguish pending jobs, actual failures, and stale runs.

Inspect failed jobs and follow the earliest causal failure. For GitLab, a helper in the sibling `glab-cli` skill gathers failed-job traces to disk so they stay out of the conversation: `bun "${CLAUDE_SKILL_DIR}/../glab-cli/ci-fail.ts" --project <G/R> --branch <branch> --out-dir .tmp/ci-fail`, then read the relevant `traces/*.log` sections. For GitHub, use `gh run view <run-id> --log-failed`. Reproduce the failing command locally when the environment permits, fix the cause rather than the symptom, and rerun that command until it passes. A downstream job often fails only because an earlier one did. Say so when a failure looks flaky, and record any verification that needs CI secrets or hosted infrastructure.

Running this skill authorizes committing the scoped fix and pushing it to the current branch. A tighter limit from the user or the calling workflow takes precedence. If a caller owns monitoring or the user asks you to watch, use the platform's watch command or a wait matched to the job and stay with the live head through its outcome. For a standalone fix with CI still pending, report the current run and how to follow it, ask the user to review the commit while it runs, and offer to keep monitoring and fixing if it fails again. Include the failing job, diagnosis, verification, and the observed status of the updated head.
