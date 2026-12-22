# Knowledge Work hooks

`portable-hooks.json` lists host-neutral hook intents. Host bindings live under `adapters/`:

- Claude Code: `adapters/claude-code/hooks/hooks.json` runs `scripts/kw-session.mjs` at `SessionStart` (startup, resume, clear, compact). It puts the epistemic guard, the person's profile (`scripts/kw_profile.mjs`), autonomy tiers, transparency rules and the skill map into the model's context through `hookSpecificOutput.additionalContext`. It also shows the person a one-line banner (`systemMessage`) on startup and clear.
- OpenCode: `adapters/opencode/knowledge-work-guard/`.

Why only SessionStart: the context has to survive compaction (the `compact` matcher re-injects it), but a per-prompt hook would add cost and noise to every message. PreCompact can't add model context, so it isn't used.

History: before v1.6.0 the Claude hook emitted the guard as `systemMessage`, which only the person sees. A headless check on 2026-10-05 showed the model never received it. `scripts/test_hooks.mjs` now asserts the output shape.
