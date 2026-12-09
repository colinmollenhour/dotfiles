---
name: cli-design
description: 'Design, implement, or review CLI UX: args, flags, help, output, errors, config, interactivity, and distribution.'
---

# CLI design

Design for the people and programs that call the CLI. Identify their common workflows and inspect existing commands, conventions, and integrations before changing public behavior. Use a mature parser where it fits. Keep compatible flags, defaults, output formats, and exit behavior unless the requested change requires a break.

Ask one short question when destructive behavior, compatibility, or public API expectations are unclear.

## Non-negotiables

- Return `0` on success, non-zero on failure.
- Primary command output and machine-readable output go to `stdout`.
- Errors, warnings, progress, logs, prompts, and status go to `stderr`.
- `-h` and `--help` always mean help; never overload `-h`.
- `--version` prints version and exits.
- Prompt only when `stdin` is a TTY.
- Never require a prompt; every input must be passable by flag, arg, file, or stdin.
- Non-interactive mode must fail clearly, not hang.
- Dangerous operations need confirmation or explicit force/confirm flags.
- Do not accept secrets directly via flags. Avoid secrets in env vars.

Break a convention only with a clear purpose and user benefit.

## Reference and verification

Consult the [CLI design reference](references/cli-guidelines.md) for the affected area, including help, flags, error handling, config precedence, signals, distribution, and review checks. It draws on the [Command Line Interface Guidelines](https://clig.dev/).

Exercise the actual command in the modes affected by the change. For automation, check outputs and exit codes through a pipe or other non-interactive invocation. For human-facing changes, inspect help and representative success and failure output.
