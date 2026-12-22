---
name: colin-review
slash: true
disable-model-invocation: true
allowed-tools: Bash(gh issue view:*), Bash(gh search:*), Bash(gh issue list:*), Bash(gh pr comment:*), Bash(gh pr diff:*), Bash(gh pr view:*), Bash(gh pr list:*), Bash(gh pr edit:*), Bash(gh api:*), Bash(glab mr view:*), Bash(glab mr diff:*), Bash(glab mr note:*), Bash(glab mr list:*), Bash(glab mr update:*), Bash(glab api:*), Bash(git *), Bash(jq:*), Bash(curl:*), Bash(which opencode:*), Bash(ls:*), mcp__github_inline_comment__create_inline_comment
description: Code review for GitHub PRs, GitLab MRs, or any git diff
argument-hint: "[PR/MR number, URL, or git description] [--re-review] [--no-post] [--no-summary]"
---

# Code Review

Review a GitHub pull request, GitLab merge request, or arbitrary git diff. Post inline comments for PR/MR reviews unless `--no-post` is active.

For GitHub reviews, load the `gh-cli` skill after resolving the platform. For GitLab reviews, load the `glab-cli` skill. Use those skills for PR/MR resolution, API fallbacks, inline comment posting, labels, and platform-specific link details.

## Input Resolution

If no argument is provided:
1. Check `git remote get-url origin`
2. If it points to GitHub, resolve the open PR for the current branch
3. If it points to GitLab, resolve the open MR for the current branch
4. Otherwise stop and ask what should be reviewed and where results should go

If an argument is provided, resolve it as follows:

| Pattern | Mode | Resolution |
|---|---|---|
| `github.com/.../pull/123` | GitHub PR | Extract PR number |
| `gitlab.*/.../merge_requests/123` | GitLab MR | Extract MR IID |
| `https://github.com/OWNER/REPO` | GitHub PR | Resolve PR from current branch |
| Numeric only | Platform from origin | Use as PR/MR ID |
| `last N commits` | Git diff | `git diff HEAD~N..HEAD` |
| `whole repo` or `entire codebase` | Git diff | Review all tracked files |
| `branch NAME` | Git diff | `git diff main...NAME` or default branch |
| `SHA..SHA` or `SHA...SHA` | Git diff | Use directly |
| Any other text | Git diff | Interpret as git rev spec |

Resolve current-branch reviews using the appropriate platform CLI skill.

## Review execution

Run this as a single standard review in the current agent context. This is a cost boundary, not a suggestion:

- Do **not** load or use the `many-brain-one-task` / MBOT skill
- Do **not** launch any `colin-mbot-read-only` subagents
- Do **not** fan out across multiple models or agents
- If the user names models or agents, tell them that multi-model review is reserved for `/colin-ultra-review` and continue with this single-review workflow unless they ask to switch commands
- Use `AI reviewer` as the reviewer attribution in summaries and posted comments

## Re-review Mode

If `--re-review` is active, review only the new changes since the last review.

- Skip the normal "already commented" stop condition
- Gather prior review comments and extract the last reviewed commit SHA from the most recent `**AI Code Review**` header (format: `· Commit: <sha>`)
- If no prior header with a SHA is found, fall back to the earliest reviewed version/SHA available from the platform
- Compute the incremental diff between the last reviewed SHA and the current HEAD of the PR/MR branch
- Use the incremental diff as primary evidence and consult the earlier diff when needed
- Do not re-flag issues already covered by prior comments unless they remain unresolved and are still relevant
- If no new issues are found, use a re-review summary comment that says no new issues were found in the latest changes

## Process

### Step 1: Pre-flight Checks

For PR/MR reviews, fetch state, draft status, title, author, and the latest commit SHA on the PR/MR branch using the loaded platform CLI skill. Record the SHA — it must be included in every `**AI Code Review**` header posted during this run so later re-reviews can diff against it.

Also capture the base SHA from the platform:
- GitHub: `gh pr view <N> --json headRefOid,baseRefOid | jq -r '.headRefOid, .baseRefOid'`
- GitLab: `glab mr view <IID> --output json | jq -r '.diff_refs.head_sha, .diff_refs.base_sha'`

Both SHAs are a **precondition**: they must already be present in the local repository. Verify each with `git cat-file -e <sha>^{commit}`. If either is missing, stop and ask the user to fetch the branch locally (e.g. `gh pr checkout <N>`, `glab mr checkout <IID>`, or `git fetch origin <branch>`) before re-running. Do not auto-fetch. The rest of this command uses local `git diff <base>...<head>` against these SHAs instead of reading a consolidated PR/MR diff blob.

Stop if:
- The PR/MR is closed or merged
- The PR/MR is draft/WIP
- The change clearly does not need code review, such as trivial automation
- You have already commented on it, unless `--re-review` is active

For git diff mode, skip pre-flight entirely.

### Step 2: Scope and Evidence

Use local Git to inspect the reviewed diff, starting from `git diff --stat <base>...<head>` so the file list and sizes are known before any large hunk is loaded. Skip generated files, vendored and dependency directories, lock files, minified or built artifacts, and bulk fixture or data dumps unless they contain relevant behavior. For large reviews, inspect coherent groups of changes, keeping files that depend on each other together. Follow affected callers, contracts, or cross-file dependencies when a finding depends on them.

Report the scope in one line before reviewing, and add any material coverage gap, including a large change you could only sample:

```text
Triage: <N> files, <M> excluded (<reasons>), reviewing <N-M> files (<L> diff lines)
```

### Step 3: Gather Context

Read the repository instructions that apply to the changed paths: the repo-root `AGENTS.md` and any `AGENTS.md` in directories containing reviewed files or their parents. Consult prior reviews in re-review mode and use linked requirements from the request when they inform expected behavior. Links in the title, description, or linked tasks to ClickUp tasks, Intercom conversations, or Sentry issues can be read through the matching integration when it is available. Keep private source context out of published comments.

### Step 4: Review the Changes

Review the affected behavior with the relevant diff, surrounding source, and linked requirements. For large reviews, keep validated findings and precise evidence pointers in scratch notes so the entire diff need not stay in active context.

If you propose a literal patch as the fix, format it per the loaded platform skill's Committable Suggestion Blocks rules — the body's line count MUST equal the lines being replaced at the comment's anchor. On GitLab, multi-line replacements REQUIRE the explicit `` ```suggestion:-N+M `` range modifier. If you cannot be precise about the replacement range, return a prose description with a fenced ` ``` ` example block instead of a `` ```suggestion `` block.

Tag issues with `AI reviewer`.

Review focus:
- `AGENTS.md` compliance for applicable paths only
- Runtime bugs in the changed code
- Security issues or incorrect logic in the changed code

Only flag high-signal issues:
- Objective runtime bugs or regressions
- Clear security issues
- Exact `AGENTS.md` violations you can quote directly

Do not flag:
- Style preferences or subjective suggestions
- Hypothetical issues without strong evidence
- Anything that depends on interpretation or guesswork

If confidence is low, do not flag the issue.

### Step 5: Validate and Deduplicate

Validate every candidate finding against the source and keep findings confirmed with high confidence.

- Merge duplicate issues (same file:line and same root cause = one issue)
- Preserve reviewer attribution on merged issues
- Keep validation notes unless `--no-summary` is active
- For any issue whose proposed fix includes a `` ```suggestion `` block, verify the block satisfies the platform skill's Committable Suggestion Blocks rules (line counts match the anchor range; on GitLab the `:-N+M` modifier is present when the replacement spans more than one line). If the block is malformed and cannot be corrected with high confidence, downgrade the fix to a prose description before posting.

### Step 6: Review Summary

Skip this step if `--no-summary` is active.

Summarize the total issues found, the issues kept after validation, any issues discarded as false positives, and the review coverage. Do not include model comparisons.

### Step 7: Post or Display Results

#### Git Diff Mode

Always behave as if `--no-post` is active.

- Display each issue with file, line or range, agent attribution, and full comment body
- Do not post anywhere
- Do not apply labels

#### `--no-post` Mode

Display the prepared comments and stop for user instructions.

Supported follow-ups:
- `post`
- `drop issue 3`
- `edit issue 2 to say ...`
- `cancel`

#### No Issues Found

Post a single summary comment:

```text
> **AI Code Review** · Commit: <sha> · Models: <comma-separated list>

No issues found. Checked for bugs and AGENTS.md compliance.
```

In re-review mode, say `No new issues found in the latest changes.` instead. Keep the `Commit: <sha>` segment in the header so the next re-review can diff from this point.

#### Issues Found

Post one inline comment per unique issue using the loaded platform CLI skill.

- GitHub: prefer `mcp__github_inline_comment__create_inline_comment`; otherwise follow `gh-cli` for `gh api` inline comment posting
- GitLab: follow `glab-cli` for discussions API posting, MR version SHAs, and `"type": "DiffNote"` verification

Comment rules:
- Every comment starts with:

```text
> **AI Code Review** · Commit: <sha> · Flagged by: <agent-name(s)>

<issue description>
```

- `<sha>` is the full PR/MR head commit SHA captured in Step 1. Use the same SHA for every comment posted in this run, including the summary comment.

- Use exactly one comment per unique issue
- Include links or citations when referring to source material such as `AGENTS.md`
- For self-contained fixes of up to 5 lines, include a committable suggestion block following the loaded platform skill's Committable Suggestion Blocks rules. The block's line count MUST equal the lines being replaced at the comment's anchor — on GitLab, multi-line replacements REQUIRE the explicit `` ```suggestion:-N+M `` modifier (a bare `` ```suggestion `` only ever replaces one line, regardless of body size). Do not emit a suggestion block if the replacement range cannot be determined precisely.
- If the fix is not self-contained, or the suggestion-block rules above can't be satisfied, describe the fix and include a copyable prompt instead of a suggestion block

Unless `--no-summary` is active, post the review summary after all inline comments.

### Step 8: Apply Review Label

Skip this step in git diff mode.

After comments are posted, or after the user confirms posting from `--no-post` mode, apply the `:Reviewed-By-AI` label.

Use the loaded platform CLI skill for the exact label command.

If the user cancels in `--no-post` mode, do not apply the label.

## Notes

- Dependencies: `gh`, `glab`, `jq`, `git`
- Create a todo list before starting
- When linking to code, use the canonical URL and line-range rules from the loaded platform CLI skill
