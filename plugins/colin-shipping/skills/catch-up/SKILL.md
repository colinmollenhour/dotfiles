---
name: catch-up
slash: true
disable-model-invocation: true
description: Catch me up on an old development thread, branch, PR, or MR. Check whether the work still matters and recommend one next step.
argument-hint: "[thread context, branch, or PR/MR URL]"
---

# Catch up

Use the current thread unless the user supplies another target in $ARGUMENTS.
A catch-up alone covers investigation and a recommendation. Apply any additional
authority already granted for this task, keeping each action within its scope.
Never merge or close a teammate's request.

## Reconstruct the decision

- Recover the original problem and success criteria from the conversation,
  handoff, linked issue or ClickUp task, and local changes. Check branch,
  upstream, and dirty files before attributing work to this thread.
- Use GitHub or GitLab (prefer `gh-cli` or `glab-cli` when available) to check
  the actual head and target, open/closed/merged state, CI, unresolved review,
  and competing open or merged changes. Fetch the current default branch and
  actual target from their owning remotes. Account for forks and stacked work.
- Verify the behavior in current code. Look for a replacement, removed feature,
  or changed API or invariant since divergence. A closed request alone doesn't
  establish that the problem went away. Check for outstanding local work even
  after a merge.

Choose **DROP** when the goal is satisfied, clearly obsolete, or fully covered
by a better-positioned effort. Link the evidence. Otherwise choose **CONTINUE**.
If access or context is missing, state what remains unverified and avoid
acting on uncertain ownership or stale information.

## DROP

Recommend what to retire. Carry out only the steps the user authorized.

1. Close this thread's own open requests and obsolete issues it opened, giving
   a short reason. Keep a shared issue open for a pending replacement.
2. If authorized to post a handoff, link the closed request on the teammate's
   replacement and ask them to notify Colin directly if it falls through.
   Follow the repository's attribution conventions.
3. Clean up only resources this task started. Verify recorded handles, including
   the command line for a PID and ownership of temporary branches or databases.
   Never select by port or process pattern. Preserve shared resources, dirty
   files, and unmerged work.
4. Report what succeeded, what remains, and any failure. Leave the thread
   active if a requested step failed or remains pending.

## CONTINUE

Check whether the implementation still fits the target even if Git could
apply it cleanly. If it needs a rewrite, describe the smallest viable change
and stop before pushing.

When asked to update an open request, use `modernize` if installed, respecting
the user's limits on publishing and edits. Otherwise record the remote head
SHA and old merge base, rebase on the fetched target, compare old and new
series with `git range-diff`, and run focused checks. Use a disposable worktree
for an occupied checkout. Without a request, update only a clean, confirmed
local task branch when asked and leave it local.

Only push a verified, authorized update to the intended head. Check for
automatic merge or queue enrollment first and hold the push if it could
trigger a merge. For a rewrite use `--force-with-lease=<ref>:<recorded-sha>`.
Stop on a failed lease and reassess the other writer's changes.

## Give a 15-second briefing

Lead with **CONTINUE** or **DROP** and one sentence on why. Link the work,
summarize what exists and live CI/review status, and distinguish completed
actions from recommendations. List up to three remaining blockers or tasks.
End with one concrete next step or decision, or say when nothing remains.

Adapted from [Theo Browne's tstack catch-up](https://github.com/t3dotgg/tstack/blob/b4260d887cf22bd26617cdf86847138577d46414/skills/catch-up/SKILL.md)
for Colin's GitHub and GitLab workflows. [Upstream license](LICENSE).
