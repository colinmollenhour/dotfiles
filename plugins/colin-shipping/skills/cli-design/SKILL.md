---
name: cli-design
description: 'Design, implement, or review CLI UX: args, flags, help, output, errors, config, interactivity, and distribution.'
---

# CLI design

Design for the people and programs that call the CLI. Identify their common workflows and inspect existing commands, conventions, and integrations before changing public behavior. Use a mature parser where it fits. Keep compatible flags, defaults, output formats, and exit behavior unless the requested change requires a break.

- Send primary results and machine-readable output to stdout. Send diagnostics, progress, and prompts to stderr.
- Return zero for success and nonzero for failure. Keep `-h` and `--help` discoverable and `--version` predictable.
- Prompt only on an interactive TTY. Support unattended use and fail clearly when required input is missing.
- Gate dangerous operations behind confirmation or an explicit flag. Keep secrets out of arguments and prefer safer input channels to environment variables.
- Make failures actionable and honor the user's terminal, output mode, and automation needs.

Consult the [CLI design reference](references/cli-guidelines.md) for the affected area, including help, flags, error handling, config precedence, signals, distribution, and review checks. It draws on the [Command Line Interface Guidelines](https://clig.dev/).

Exercise the actual command in the modes affected by the change. For automation, check outputs and exit codes through a pipe or other non-interactive invocation. For human-facing changes, inspect help and representative success and failure output.
