---
name: cclsp-fix-diagnostics
disable-model-invocation: true
description: Scan a codebase with the CCLSP MCP and fix reported diagnostics. Language- and project-agnostic. Use for "fix all the LSP errors", "check the workspace for errors", "fix diagnostics in <path>", or auditing a branch/PR/commit range for new errors. Default scope is the whole codebase, chunked. User can narrow to files, folders, commits, ranges, branches, PRs, or MRs.
---

# CCLSP fix diagnostics

Scan the requested scope with CCLSP and fix verified, low-risk diagnostics. The default scope is the working tree's LSP-supported source files. Respect explicit file, glob, commit, range, branch, PR, and MR scope. Use the request's actual target and head for its changed-file list. Exclude third-party, generated, and build/cache trees unless requested.

Use `get_workspace_diagnostics` for batches and `get_diagnostics` for follow-up. Discover supported extensions and confirm server responsiveness with a small probe when needed. Use CCLSP's symbol tools when they clarify intent, and `rename_symbol_strict` for symbol renames.

## Scan and fix

- Scan narrow scopes directly when they fit. For larger scopes, group related paths by language, package, or directory. Start smaller when indexing is cold. Base batch size, concurrency, and scan time on the observed server response and the current tool's limits. Follow up on every `PARTIAL` result by splitting or narrowing the remaining work.
- Investigate errors first unless the user requests a different severity. Fix local, unambiguous issues. Defer changes to public interfaces, intended test scenarios, architecture, or behavior that depends on an unresolved decision. Record the reason.
- Check project conventions before interpreting diagnostics from generated code, dynamic dispatch, framework injection, or out-parameters. Prefer a narrowly scoped annotation for a verified false positive when a suppression is appropriate.
- Re-scan after edits to verify each fix. For servers known to return stale diagnostics, restart the affected server before verification. Avoid restarting while a concurrent scan uses that server.
- Preserve unrelated changes. Group verified fixes into focused local commits when committing is authorized. Push only on request.

## Progress and completion

Use a [per-run checklist](references/checklist.md) for work that spans multiple chunks or sessions. Record scope, completed areas, incomplete scans, findings, and deferral reasons. Keep raw diagnostics on disk when useful and inspect only the relevant records. On resumption, check the working tree and reconcile incomplete chunks before continuing.

Report the verified scope, modified files, and deferred or unscanned items. A scan that was partial or failed provides evidence only for the files it covered.
