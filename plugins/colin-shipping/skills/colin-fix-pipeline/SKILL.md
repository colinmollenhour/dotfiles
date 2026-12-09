---
name: colin-fix-pipeline
slash: true
disable-model-invocation: true
description: Fix failing CI pipeline (GitHub Actions or GitLab CI) for the current branch
---

# Fix CI

Identify the hosting platform and intended branch or request from the repository state. Load `gh-cli` or `glab-cli` as appropriate. Resolve the pipeline for the current head and distinguish pending jobs, actual failures, and stale runs.

Inspect failed jobs and follow the earliest causal failure. For GitLab, the `glab-cli/ci-fail.ts` helper can gather traces to disk. For GitHub, use `gh run view <run-id> --log-failed`. Load the relevant log sections and reproduce the failing command locally when the environment permits. Use the project's relevant checks and record any verification requiring CI secrets or hosted infrastructure.

Commit and push the scoped fix as authorized by this workflow and its caller. If a caller owns monitoring or the user asks you to watch, use the platform's watch command or a wait matched to the job and stay with the live head through its outcome. For a standalone fix with CI still pending, report the current run and how to follow it. Include the failing job, diagnosis, verification, and the observed status of the updated head.
