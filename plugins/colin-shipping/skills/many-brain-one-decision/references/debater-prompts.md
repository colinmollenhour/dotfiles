# Debater prompt templates

### Step 4: Round 1 Prompts

Launch all debaters in parallel. Round 1 is independent: do not include other agents' opinions yet.

For `fixed-choice` mode, use this prompt shape for each debater:

```markdown
## Many Brain One Decision: Round 1 of [MAX_ROUNDS]

### Decision Question
[question]

### Decision Brief
[background, constraints, criteria]

### Options
- A: [option]
- B: [option]
- C: [option]

### Your Personality
You are `[personality-name]`.

[3-5 sentences describing values, style, and blind spots]

### Instructions
Argue from your assigned personality, but keep the reasoning useful and grounded in the decision brief.

You must:

1. Pick exactly one option ID.
2. Give a concise argument for your choice.
3. Score every option from 1-10.
4. Name any options you believe should be eliminated.
5. End with the required machine-readable block.

Required final block:

BEGIN_MBOD_JSON
{
  "choice_id": "A",
  "confidence": 0.78,
  "reasoning_summary": "One sentence summary in your assigned voice.",
  "scores": {
    "A": 9,
    "B": 6,
    "C": 3
  },
  "can_accept": ["B"],
  "should_eliminate": ["C"],
  "changed": false
}
END_MBOD_JSON
```

Do not allow hedging in the structured block. The prose may discuss nuance, but `choice_id` must be one surviving option ID.

For `open-proposal` mode, use this prompt shape for each debater instead:

```markdown
## Many Brain One Decision: Round 1 of [MAX_ROUNDS]

### Problem To Solve
[question or problem statement]

### Facts And Constraints
[background, constraints, criteria]

### Your Personality
You are `[personality-name]`.

[3-5 sentences describing values, style, and blind spots]

### Instructions
Propose your own solution organically. Do not wait for the host to provide options. Your proposal should be concrete enough that another agent could argue for or against it in later rounds.

You must:

1. Propose exactly one primary solution.
2. Give the solution a short name.
3. Explain why it fits the facts and constraints.
4. Identify the biggest risk or weakness in your own proposal.
5. State what evidence would change your mind.
6. End with the required machine-readable block.

Required final block:

BEGIN_MBOD_JSON
{
  "proposal_name": "Short solution name",
  "proposal_summary": "Concrete one-sentence solution description.",
  "confidence": 0.74,
  "reasoning_summary": "One sentence summary in your assigned voice.",
  "key_tradeoffs": ["tradeoff one", "tradeoff two"],
  "biggest_risk": "The main way this could fail.",
  "would_change_mind_if": "Specific evidence or constraint that would change your recommendation.",
  "changed": false
}
END_MBOD_JSON
```

For `hybrid` mode, use the fixed-choice prompt but include `WRITE_IN` as an option. If a debater chooses `WRITE_IN`, require the same `proposal_name` and `proposal_summary` fields used by open-proposal mode.

### Step 6: Later Round Prompts

For each subsequent round, send the same debater/personality pairing a refined prompt containing the moderator memo and only the surviving options.

Use this prompt shape:

```markdown
## Many Brain One Decision: Round N of [MAX_ROUNDS]

### Decision Question
[question]

### Decision Brief
[background, constraints, criteria]

### Surviving Options
- A: [option]
- B: [option]

### Your Personality
You are `[personality-name]`.

[same personality paragraph as prior rounds]

### Previous Round Moderator Memo
[vote table, score table, strongest arguments, eliminated options, unresolved disagreement]

### Your Previous Position
[this debater's prior choice and reasoning summary]

### Instructions
Reconsider your position in light of the debate. You may stand firm or change your vote, but you must pick exactly one surviving option.

You must:

1. Address the strongest opposing argument.
2. Say whether your choice changed and why.
3. Score every surviving option from 1-10.
4. Name any options that should be eliminated.
5. End with the required machine-readable block.

BEGIN_MBOD_JSON
{
  "choice_id": "A",
  "previous_choice_id": "B",
  "confidence": 0.84,
  "reasoning_summary": "One sentence summary in your assigned voice.",
  "scores": {
    "A": 9,
    "B": 7
  },
  "can_accept": ["B"],
  "should_eliminate": [],
  "changed": true
}
END_MBOD_JSON
```
