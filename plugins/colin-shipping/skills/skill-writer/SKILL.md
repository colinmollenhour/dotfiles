---
name: skill-writer
disable-model-invocation: true
description: 'Create or improve Agent Skills, SKILL.md frontmatter, structure, instructions, and resources.'
---

# Skill writer

Identify the task the skill should handle, how the user invokes it, and what success looks like. Check nearby skills for overlap. For an update, preserve existing callers, output formats, and invocation policy.

Place the skill in the target project's source tree or personal skills directory as requested. In colin-dotfiles the source is `plugins/<plugin>/skills/<name>/`. Follow the root AGENTS.md for Pi mirrors, installation, and packaging checks.

## Entrypoint

Use a directory matching the lowercase, hyphenated `name`. Write a description that distinguishes the task from adjacent skills.

Keep the body focused on the inputs, decisions, and output a capable model would otherwise get wrong. Give the model the outcome, the evidence it should use, local facts, and the conditions for completion.

Separate how the work is done from what the result must be. Leave tool selection, work order, chunk size, and wait cadence to the task when several approaches work, and state what you have observed as a fact the model can use ("scans time out near 120 s") rather than a mandate ("use chunks of 300"). Say plainly what the result must contain: required sections, output formats, quality bars, and any step that forces the model away from its first idea. Keep a fixed instruction when it protects an interface, permission or cost boundary, verified failure case, or user-requested workflow, and say which of those it is so a later editor knows why it is there.

Write for the weakest model that will run the skill. Frontier models do better with less process guidance and lower-tier models do better with more ([Freehand, section 5.2](https://arxiv.org/pdf/2612.02442)), so a skill installed for several harnesses or run by cheaper workers keeps more of its steps.

Keep what every run needs in the entrypoint. Link templates, command examples, and unusual cases that only some runs need. Prefer installed CLI help for changing flags. A tested helper can save calls where a recurring operation needs reliable execution. For long work, keep resumable state and bulky evidence in run-local files and let the model choose what to load when.

## Verify

Check the frontmatter, relative links, script paths, and invocation mode from the installed layout. Exercise a representative request. For a user-invoked skill, test its explicit command. For an automatically discovered skill, check both a matching request and a nearby task that should leave it idle.

Use `wc -c SKILL.md` to see the cost of loading the entrypoint. The local soft target is about 8 KB. Above 16 KB, check for duplicated examples, generic tutorials, or detail that only some runs need. Size is a prompt to look, and content every run needs stays however long it is. Compare representative outcomes and, when available, tool calls, elapsed time, or token use. Keep guidance that demonstrably helps the intended models. Report the source location, how to invoke it, and what you tested.
