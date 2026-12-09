# Role: craft

Trace whether the change leaves the codebase honest.

- Dead code: new functions with no callers, unreachable branches, predicates that cannot change a result
- Duplication: logic copied between call sites where a canonical helper exists or should
- Contracts the code cannot satisfy: documented return values that never occur, comments describing a previous revision, comments orphaned or falsified by the change
- Violations of applicable repository instruction files, quoted exactly
- Strings that defeat an existing mechanism, such as messages assembled before being passed to translation
- UI markup the change adds (templates, DOM built in JavaScript, email HTML) that skips the screen's existing components and classes. A bare heading or paragraph inside a styled page renders unstyled. Check every added render branch, especially error, blocked, empty and recovery states that ordinary use rarely shows

Test coverage, test style, and documentation are not craft findings. Raise a missing test only when a `state`, `failure`, or `contracts` defect would go undetected without it, and then as part of that defect's fix. A comment or doc is a finding only when it falsifies runtime behavior for a caller; classify it `low`.

Whether the change should have been split, or does more than its stated goal, belongs to `merits` — do not raise it here.
