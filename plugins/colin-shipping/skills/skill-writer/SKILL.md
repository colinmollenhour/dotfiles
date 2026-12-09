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

Give the model the outcome, the evidence it should use, local facts, and the conditions for completion. Leave tool selection, work order, chunk size, and wait cadence to the task when several approaches work. Keep a fixed instruction when it protects an interface, permission boundary, verified failure case, or user-requested workflow.

Link templates, command examples, and unusual cases where they become useful. Prefer installed CLI help for changing flags. A tested helper can save calls where a recurring operation needs reliable execution. For long work, keep resumable state and bulky evidence in run-local files and let the model choose what to load when.

[Freehand, sections 3 and 5](https://arxiv.org/pdf/2612.02442)

## Verify

Check the frontmatter, relative links, script paths, and invocation mode from the installed layout. Exercise a representative request. For a user-invoked skill, test its explicit command. For an automatically discovered skill, check both a matching request and a nearby task that should leave it idle.

Use `wc -c SKILL.md` to see the cost of loading the entrypoint. Compare representative outcomes and, when available, tool calls, elapsed time, or token use. Keep guidance that demonstrably helps the intended models. Report the source location, how to invoke it, and what you tested.
