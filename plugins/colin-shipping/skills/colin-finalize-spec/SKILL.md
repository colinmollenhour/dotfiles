---
name: colin-finalize-spec
disable-model-invocation: true
slash: true
description: Turn an agreed implementation plan into a final, verifiable software specification.
argument-hint: Additional context if needed (e.g. "Skip implementation order")
allowed-tools: Read
---

# Finalize the spec

The plan has been discussed at length and represents the functionality the user wants. Turn it into the final spec without expanding the requested behavior. Recover the user's original motivation and accepted decisions from the conversation, supplied plan, and relevant repository evidence.

Examine each required section below as a senior engineer would. Be thorough in the research and concise in the output: leave out filler, and make sure nothing important is forgotten, because this is the final spec. Ask when a new question would change the spec; otherwise work autonomously.

## User notes

$ARGUMENTS

## Required sections

The list below defines the deliverable. How you research each section is up to you.

### 1. Validation criteria
Add a **Validation** section with:
- Explicit pass/fail acceptance criteria for each feature
- Expected outputs or state changes
- Conditions that would indicate failure

### 2. Edge cases and error handling
Add a section covering:
- Boundary conditions and invalid inputs
- Failure modes and how they should be handled
- Race conditions or concurrency issues (if applicable)

### 3. Test requirements
Add a **Testing** section with:
- **Automated tests**: unit and integration tests needed, with suggested test cases
- **Manual testing scenario**: step-by-step instructions for a basic smoke test the developer can run immediately after implementation, with expected results. Add a reminder for the implementing agent to give these to the user once implementation is complete.

### 4. Documentation updates
Add a **Documentation** section listing:
- Files that need updating (README, API docs, inline comments, etc.)
- New documentation that should be created
- Changelog entry if applicable

### 5. Dependencies and setup
Add a **Prerequisites** section noting:
- New packages or version requirements
- Environment variables or config changes
- Database migrations or schema changes
- External service requirements

### 6. Breaking changes and migration
Flag any:
- API changes affecting existing consumers
- Data format changes requiring migration
- Backwards compatibility concerns
- Deprecations

### 7. Security checklist
Review for:
- Authentication/authorization requirements
- Input validation and sanitization
- Data exposure or privacy risks
- Secrets handling

### 8. Performance considerations
Note any concerns about:
- Latency impact
- Memory usage
- Scalability at volume
- Database query efficiency

### 9. Implementation order
If the plan has multiple parts, sequence the steps, identify dependencies between tasks, and note work that can safely run in parallel with multiple sub-agents.

Allow up to three agents in parallel: list the project phases and the agent number each is assigned to. Err on the side of no parallel workers when parallelism would likely cause problems. An example split is one agent on frontend and e2e tests, one on backend and unit tests, and one on documentation.

### 10. Code review focus areas
Say what reviewers should scrutinize most carefully. For a critical feature that risks authentication bypass or user-input injection, name the areas and the applicable CWEs.

### 11. Tech debt notes
Document any:
- Conscious shortcuts or compromises
- Future improvements flagged for later
- Known limitations of the current approach

### 12. Original motivation
Implementation detail crowds out the reason for the change, and the reason keeps the implementing agent on course and reminds human reviewers what matters. Add this section as a high-level statement of the value being delivered, without repeating requirements. It has three subsections:
- User Story
- Problem Statement
- Solution

## Output

Write the final plan to `SPECS-*.md`, where `*` is a short name for the feature, e.g. `SPECS-Integrate-QStash-and-refactor-webhooks.md`. Do not output the whole plan as a message. When writing is unavailable in plan mode, say when you are done and tell the user to switch to build mode. In build mode, write the file, then report its path and any remaining decisions.

- Integrate the sections naturally into the enhanced plan.
- Use the same formatting style as the original plan.
- Omit sections that genuinely don't apply, but err on the side of inclusion.
- Mark skipped sections as N/A or Skipped.
- If the plan already includes a similar section, add to it as appropriate or leave it be.
- Surface material open decisions with the available evidence.

If the user notes include `__DEBUG_MODE__`, first save the original plan as `PLANS_DRAFT_*.md` so the user can compare it with the final spec.
