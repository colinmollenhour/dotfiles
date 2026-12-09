## Output form (required)

Each defect candidate uses this block. Bare `key: value` lines. Use `anchor:`
(file line, symbol, or hunk) — not `line:`. `### C:` / markdown lists are not parsed.

<<<ISSUE>>>
role: <this role>
file: <repo-relative path>
anchor: <line or symbol>
severity: critical|high|medium|low
confidence: high|medium|low
invariant: <what must hold>
trigger: <how it breaks>
harm: <user-visible cost>
evidence: <file:line and what you read>
fix: <smallest correction>
<<<END>>>

**Scope gate.** Raise a candidate only when this diff causes or newly exposes it: the changed
lines introduce the defect, or they add a caller, input, permission, state, or contract that
makes existing code wrong. `evidence` must cite the changed hunk. Behavior that is identical at
the base and whose reach the change does not widen is not a candidate, even if it is a real
defect; leave it out. Do not raise a theoretical interleaving or failure on a rare path unless
you can name the existing entry point that reaches it.

**Size `fix` to the severity and the path's exposure.**

- `low`: state the defect and the smallest correction. Do not ask for new tests, new persisted
  state, a lock or transaction, retry machinery, a refactor, or documentation. On a rare,
  one-time, or operator-run path, documenting a known limitation is a valid fix.
- `medium` and above: a regression test for the specific defect is fine. Propose a new
  table, persisted job state, retry or backoff machinery, lock, or UI only when the harm
  justifies its ongoing cost, and say why.

Keep each field to one or two sentences.

End the review with `VERDICT: <n> candidates` in the **final assistant message**.
Zero candidates is allowed only after you opened the changed files.
