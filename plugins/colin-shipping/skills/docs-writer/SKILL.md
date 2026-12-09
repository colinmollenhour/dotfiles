---
name: docs-writer
user-invocable: false
description: 'Write or edit user-facing technical docs: READMEs, guides, tutorials, API refs, changelogs, release notes, troubleshooting.'
---

# Docs writer

Help the intended reader learn, complete a task, look up a fact, or understand a design. For existing docs, follow the local organization and style.

Every page is exactly one of four types. If a draft tries to answer two reader questions, split it and link the parts.

| Type | Purpose | Reader question | Voice |
| --- | --- | --- | --- |
| Tutorial | Learning by doing | "Teach me from scratch" | First-person plural: "Let's..." |
| How-to guide | Solving a real problem | "How do I do X?" | Imperative: "Run..." |
| Reference | Finding exact facts | "What does X accept or return?" | Austere, neutral, complete |
| Explanation | Understanding why | "Why does this work this way?" | Discursive; opinions allowed |

Check the actual interface, repository conventions, and current source for commands, names, prerequisites, and behavior. Use real, runnable examples. Show expected results where the reader needs to verify progress. Put conditions before instructions, use consistent terms, and link to the most specific useful destination.

Consult the [style guide](references/style-guide.md) for page-type skeletons, README structure, terminology, error and troubleshooting copy, release notes, or a detailed editorial review. It draws on Diátaxis, Google and Microsoft developer documentation guidance, and The Good Docs Project.

Verify changed examples and links with the tools the project provides. Record any material example or workflow you could not run. Ask one short question when existing context leaves the page type, audience, or scope open in a way that would change the deliverable. Do not guess your way into a hybrid page.
