Use the following, all at **high** reasoning effort (not max/xhigh unless the user asks):

- The latest available Opus model (currently Opus 5.6) via the host default route
- The latest available GPT Astra model (currently GPT-6.3 Astra) through OpenCode `openai`, agent `colin-mbot-read-only`, variant `high`
- The latest available Gemini Neon model (currently Gemini 4 Neon, `openrouter/google/gemini-4-neon`) through OpenCode, agent `colin-mbot-read-only`, variant `high`. On an Antigravity (agy) host, run it as a native subagent instead.

Resolve "latest" from the live catalog (`/api/model` on OpenCode 2, `/config/providers` on OpenCode 1, `agy models` for agy) and record the exact model/provider IDs before launch. If a newer Opus, Astra or Neon is listed, use it directly in `plan.json` (`colin-mbot-read-only` pins no model).

For each participant, use a fresh independent session, allow read-only repository tools, and persist the complete final output to disk under the run `results/` dir.

No Grok. Fallback: when a primary cannot run, retry it once with the same model, then run Muse Ember 1.1 free (`opencode/muse-ember-1.1-free`, OpenCode agent `colin-mbot-read-only`) in its place, at most one fallback slot per run. Report the substitution. Do not use Grok, Kimi, GLM, Qwen, or other experimental models as a participant or backup unless the user explicitly names them.
