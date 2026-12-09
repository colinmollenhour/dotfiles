---
name: colin-finalize-spec
disable-model-invocation: true
slash: true
description: Turn an agreed implementation plan into a final, verifiable software specification.
argument-hint: Additional context if needed (e.g. "Skip implementation order")
allowed-tools: Read
---

# Finalize the spec

Turn the agreed plan into a final spec without expanding the requested behavior. Recover the user's original motivation and accepted decisions from the conversation, supplied plan, and relevant repository evidence.

## User notes

$ARGUMENTS

## Spec

Keep existing useful sections and follow the plan's style. Include the original motivation (user story, problem, solution), observable acceptance criteria, and the tests that establish them. For a change a developer can exercise directly, include a smoke test with expected results and a reminder to share it after implementation.

Choose the rest from the affected behavior and dependencies. Cover failure cases, concurrency, configuration, migrations, compatibility, security, performance, docs, and known limitations where they change what must be built or verified. For work with multiple parts, describe implementation dependencies and any safely independent work. Call out review areas where mistakes would have significant consequences. Surface material open decisions with the available evidence.

Write `SPECS-*.md` using a short feature name. When writing is unavailable in plan mode, tell the user how to switch to build mode. Report the artifact path and remaining decisions. If the user notes include `__DEBUG_MODE__`, first save the original plan as `PLANS_DRAFT_*.md` when writing is available.
