---
name: cclsp-fix-diagnostics
disable-model-invocation: true
description: Scan a codebase with the CCLSP MCP and fix reported diagnostics. Language- and project-agnostic. Use for "fix all the LSP errors", "check the workspace for errors", "fix diagnostics in <path>", or auditing a branch/PR/commit range for new errors. Default scope is the whole codebase, chunked. User can narrow to files, folders, commits, ranges, branches, PRs, or MRs.
---

# CCLSP fix diagnostics

Scan the requested scope with CCLSP and fix verified, low-risk diagnostics. The default scope is the working tree's LSP-supported source files. Respect explicit file, glob, commit, range, branch, PR, and MR scope. Use the request's actual target and head for its changed-file list. Exclude third-party, generated, and build/cache trees unless requested.

Use `mcp__cclsp__get_workspace_diagnostics` for batches and `mcp__cclsp__get_diagnostics` for follow-up on one file. Discover supported extensions and confirm server responsiveness with a small probe when needed. Use CCLSP's symbol tools (`find_definition`, `find_references`, `get_hover`) when they clarify intent, and `rename_symbol_strict` for symbol renames.

Ask the user to confirm scope before starting a whole-repository sweep that could take hours. A request that is clearly narrow needs no confirmation.

## What is known about CCLSP

These are observations from earlier runs. Use them as starting points and adjust to what the server does in this run.

- A scan has a wall budget of about 120 000 ms (`time_budget_ms`). Whole-workspace calls on a large codebase exceed it, and so do large globs such as `**/*.ts`, which also hit the file cap. A scan that runs out of budget or files returns `PARTIAL`.
- Servers are slow until warm. A cold first scan can exhaust the budget on a small chunk, so 300–500 files is a safer first chunk. Once the server has indexed, about 1000 files per chunk usually completes, often in under 10 s.
- Some servers (TypeScript, rust-analyzer, gopls) warm faster when the project's own build has run first (`tsc --noEmit`, `cargo check`, `go build ./...`).
- Scans are idempotent, so several chunks can run in parallel; three to five at once has worked.
- Many servers keep returning the old diagnostics for a file after it is edited. `mcp__cclsp__restart_server` with the affected extensions clears that in-memory cache. Servers that persist an index keep it across the restart, so restarting is cheap.
- A typical batch call: `root: <project root>`, `patterns: ["<chunk-glob>"]` or `paths` for an explicit list, `min_severity: error`, `format: by_file`, `time_budget_ms: 120000`, `max_diagnostics: 500`.
- Trees usually excluded: `vendor/`, `node_modules/`, `target/`, `dist/`, `build/`, `.venv/`, `venv/`, `__pycache__/`, `.next/`, `.nuxt/`, `.output/`, `coverage/`, and generated code.
- Templates and view files (`.phtml`, `.vue`, `.tsx`, `.svelte`, `.html`) often depend on symbols defined elsewhere, so they report fewer false errors once the primary source is clean.

## Scan and fix

- Scan narrow scopes directly when they fit. For larger scopes, group related paths by language, package, or directory. Choose batch size, concurrency, and scan time from the observed server response. Follow up on every `PARTIAL` result by splitting or narrowing the remaining work.
- Investigate errors first unless the user requests a different severity. Fix local, unambiguous issues. Defer changes to public interfaces, intended test scenarios, architecture, or behavior that depends on an unresolved decision. Record the reason.
- Check project conventions before interpreting diagnostics from generated code, dynamic dispatch, framework injection, or out-parameters. Do not add stubs for methods the server cannot see. For a verified false positive, prefer an in-code annotation next to the line (`@phpstan-ignore`, `// eslint-disable-next-line`, `# type: ignore`, `// @ts-expect-error`) over a global `.cclsp` suppression, which would hide later regressions elsewhere. When unsure whether a fix is safe, defer it with a reason.
- Re-scan each edited file to verify the fix. Restart the affected server first, unless this server has already shown in this run that it refreshes after an edit; a re-scan without a restart can report an error that is already fixed, or hide a new one. Avoid restarting while a concurrent scan uses that server.
- Preserve unrelated changes. Group verified fixes into focused local commits when committing is authorized. Push only on request.

## Progress and completion

Use a [per-run checklist](references/checklist.md) for work that spans multiple chunks or sessions. Record scope, completed areas, incomplete scans, findings, and deferral reasons. Keep raw diagnostics on disk when useful and inspect only the relevant records. On resumption, check the working tree and reconcile incomplete chunks before continuing.

Report the verified scope, modified files, and deferred or unscanned items. A scan that was partial or failed provides evidence only for the files it covered.
