Use the following at **high** reasoning effort (in full `/colin-ultra-review`, Opus 5.6 uses `xhigh` on `state`, `failure`, and `integration` and Gemini 4 Neon uses `xhigh` on `integration` where the harness supports it; `--quick` stays at `high` throughout):

- The latest available Opus model (currently Opus 5.6) via the host default route (or OpenCode `anthropic/claude-opus-5-6`, agent `colin-mbot-read-only`, when `xhigh` is requested and the native Claude `Agent` tool cannot pass `xhigh`)
- The latest available GPT Astra model (currently GPT-6.3 Astra) through OpenCode `openai`, agent `colin-mbot-read-only`, variant `high` (or host Codex delegation when OpenCode is not used)
- The latest available Gemini Neon model (currently Gemini 4 Neon) through the Antigravity CLI (`harness: "agy"`, `provider_model_id: "gemini-4-neon"`, variant `high` or `xhigh` on full `integration`). On an Antigravity (`agy`) host, run it as a native subagent instead. Do not route Gemini 4 Neon through OpenRouter (`openrouter/google/gemini-4-neon` returns empty text).

Resolve "latest" from the live catalog (`/api/model` on OpenCode 2, `/config/providers` on OpenCode 1, `agy models` for agy) and record the exact model/provider IDs before launch. If a newer Opus, Astra or Neon is listed, use it directly in `plan.json` (`colin-mbot-read-only` pins no model).

For each participant, use a fresh independent session, allow read-only repository tools, and persist the complete final output to disk under the run `results/` dir.

No Grok. Fallback: when a primary cannot run, retry it once with the same model, then run Muse Ember 1.1 free (`opencode/muse-ember-1.1-free`, OpenCode agent `colin-mbot-read-only`) in its place, at most one fallback slot per run. Report the substitution. Do not use Grok, Kimi, GLM, Qwen, or other experimental models as a participant or backup unless the user explicitly names them.
