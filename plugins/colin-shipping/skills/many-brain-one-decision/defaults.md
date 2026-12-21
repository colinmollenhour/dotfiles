Preferred models:
- Fable for complex decisions, otherwise Opus
- GPT 6.2 Sol
- Grok
- Gemini 4 Neon (high) via Antigravity CLI (`harness: "agy"`, `provider_model_id: "gemini-4-neon"`, `variant: "high"`)

Backup models:
- GLM
- Qwen

Assign personalities dynamically based on the decision. If the user does not name personalities, start with:

- keep-it-simple-stupid
- tech-bro
- ambitious-first-principles
- bean-counter

If a profile line names a personality with `as "personality-name"`, use that personality for the listed model.
