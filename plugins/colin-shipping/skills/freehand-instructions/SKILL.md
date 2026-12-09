---
name: freehand-instructions
disable-model-invocation: true
description: Simplify existing AGENTS.md files and Agent Skills using Freehand principles while preserving repository rules, invocation policy, and workflow contracts.
argument-hint: "[AGENTS.md path, skill path, or repository] [review only]"
---

# Freehand instructions

$ARGUMENTS

Revise agent instructions so they provide the desired result, local facts, and ways to observe progress. Leave strategy, tool choice, pacing, and working context to the agent where task evidence can guide those decisions.

## What the paper covers

[Freehand](https://arxiv.org/pdf/2612.02442) tested harnesses, and its finding is narrower than "shorter is better". Apply it within these limits:

- It covers how the work is done: the order of steps, which tool to use, how long to wait, how to batch, and what to keep in context. It says nothing about what the result must contain. Required sections, output formats, style rules, quality bars, and steps that force the agent past its first idea (such as "compare four different concepts") define the deliverable. Leave them alone.
- A decision can be handed back only together with the means to make it (section 1). Freehand's own prompt still states the default command timeout and lets the model override it. When you remove a mandate, keep what was learned as a fact: "use chunks of 300 files" becomes "cold scans time out near 120 s; about 300 files has been a safe first chunk".
- Permissions and budgets stay fixed. A rule that caps cost, such as "single agent, no fan-out", is a boundary and stays.
- The result reverses by model tier. Frontier models scored about 5 points higher with less guidance, and lower-tier models scored 5 to 7 points higher with the heavy harness (section 5.2). Find out which models and harnesses run the instructions before cutting. Instructions installed for several harnesses or run by cheaper worker models keep more of their steps.

## Scope

Use the requested paths in the target repository. For a repository with no narrower target, start with its root `AGENTS.md` and inventory nested instructions and source skills to understand their scope. Edit additional files when requested or needed to make a specific scoped change work. Honor review-only requests by returning proposed edits. Read the applicable repository instructions and check for existing edits before changing files. Resolve installed or generated copies back to their source.

Work one skill or instruction file at a time, and when committing is authorized, commit each separately with the behavior changes listed in the message, so that one regression can be reverted without the rest. Say which large or fragile files you left untouched and why.

## Decide what earns its place

- Keep user choices, authorization boundaries, privacy rules, source-of-truth paths, required checks, supported inputs, output formats, automation interfaces, and proven safeguards. Preserve their scope and enforcement points. A required check, response schema, or service limit still belongs even when it constrains execution.
- Look for evidence before calling a rule a preset. A rule is a safeguard when `git log -S '<phrase>' -- <file>` shows it arrived in a fix, when the text cites a real session or failure, when it names exact values, or when it carries emphasis someone added after being burned. Without such evidence, a rule that reads like generic process advice is probably a preset.
- Turn generic process rules and brittle presets into outcomes and decision criteria. Replace fixed tool sequences, batching formulas, polling intervals, and mandatory planning artifacts when the agent can use live evidence to choose. Give it the relevant helper with its exact invocation, status source, completion signal, or stop condition, and keep the observed numbers as facts.
- Keep the information every run needs in the entrypoint, even when it is long. A template or schema that each run fills in belongs there; moving it to a reference adds a read and saves nothing. Put examples, templates, and troubleshooting that only some runs need in linked references when their size warrants it. Keep a prerequisite visible before the action it governs. For long-running work, point to durable run state and raw evidence the agent can query selectively. Keep short tasks free of bookkeeping that has no downstream use.
- In `AGENTS.md`, check inherited and nested rules before consolidating. Keep directory-specific requirements at the scope where the harness loads them. In a skill, preserve frontmatter, explicit invocation policy, host routing, and relative paths used by callers or installers. Treat `allowed-tools` and equivalent metadata as permission settings. Keep the description true to what the body still does.
- Keep demonstrated scaffolding where the supported models or workflow benefit from it. When a rule's purpose is uncertain and changing it could alter permissions, published output, or a fragile workflow, retain it and flag the uncertainty.

## Verify

Account for every line you removed. `scripts/dropped-lines` beside this `SKILL.md` lists the lines a path had at a base ref that no longer exist anywhere under it:

```bash
"${CLAUDE_SKILL_DIR}/scripts/dropped-lines" --base <ref-before-your-edits> <skill-dir-or-AGENTS.md>...
```

Classify each reported line as process the agent can now decide, a fact restated elsewhere, a duplicate, or a loss. Restore the losses. Check that surviving headings, step numbers, and cross-references still read in order.

Trace representative tasks through the revised instructions. Include an ordinary case and a case that exercises a safeguard or fallback. If you move material, verify the reference resolves in the source and packaged layouts and is discoverable before it is needed. Run the repository's relevant checks. Compare outcomes and, when available, tool calls, elapsed time, or token use.

Report which files changed, what each one lost on purpose, and what was verified. Describe byte savings as instruction size and reserve runtime claims for measured runs.
