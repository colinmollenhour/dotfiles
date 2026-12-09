---
name: freehand-instructions
disable-model-invocation: true
description: Simplify existing AGENTS.md files and Agent Skills using Freehand principles while preserving repository rules, invocation policy, and workflow contracts.
argument-hint: "[AGENTS.md path, skill path, or repository] [review only]"
---

# Freehand instructions

$ARGUMENTS

Revise agent instructions so they provide the desired result, local facts, and ways to observe progress. Leave strategy, tool choice, pacing, and working context to the agent where task evidence can guide those decisions.

## Scope

Use the requested paths in the target repository. For a repository with no narrower target, start with its root `AGENTS.md` and inventory nested instructions and source skills to understand their scope. Edit additional files when requested or needed to make a specific scoped change work. Honor review-only requests by returning proposed edits. Read the applicable repository instructions and check for existing edits before changing files. Resolve installed or generated copies back to their source.

## Decide what earns its place

- Keep user choices, authorization boundaries, privacy rules, source-of-truth paths, required checks, supported inputs, output formats, automation interfaces, and proven safeguards. Preserve their scope and enforcement points. A required check, response schema, or service limit still belongs even when it constrains execution.
- Turn generic process rules and brittle presets into outcomes and decision criteria. Replace fixed tool sequences, batching formulas, polling intervals, and mandatory planning artifacts when the agent can use live evidence to choose. Give it the relevant helper, status source, completion signal, or stop condition.
- Keep the information each run actually needs in the entrypoint. Put conditional examples, templates, and troubleshooting in linked references when their size warrants it. Keep a prerequisite visible before the action it governs. For long-running work, point to durable run state and raw evidence the agent can query selectively. Keep short tasks free of bookkeeping that has no downstream use.
- In `AGENTS.md`, check inherited and nested rules before consolidating. Keep directory-specific requirements at the scope where the harness loads them. In a skill, preserve frontmatter, explicit invocation policy, host routing, and relative paths used by callers or installers. Treat `allowed-tools` and equivalent metadata as permission settings.
- Keep demonstrated scaffolding where the supported models or workflow benefit from it. When a rule's purpose is uncertain and changing it could alter permissions, published output, or a fragile workflow, retain it and flag the uncertainty.

## Verify

Trace representative tasks through the revised instructions. Include an ordinary case and a case that exercises a safeguard or fallback. If you move material, verify the reference resolves in the source and packaged layouts and is discoverable before it is needed. Run the repository's relevant checks. Compare outcomes and, when available, tool calls, elapsed time, or token use. Report which files changed and what was verified. Describe byte savings as instruction size and reserve runtime claims for measured runs.

The rewrite adapts Freehand's findings about strategy, execution, and working memory to repository instructions. The paper reports results at the harness level, with different outcomes for frontier and lower-tier models. [Freehand, sections 3 and 5](https://arxiv.org/pdf/2612.02442)
