# Knowledge Work hooks

`portable-hooks.json` lists host-neutral hook intents. Host bindings live under `adapters/`:

- Claude Code: `adapters/claude-code/hooks/hooks.json` runs `scripts/kw-session.mjs` at `SessionStart` (startup, resume, clear, compact). It puts the epistemic guard, the person's profile (`scripts/kw_profile.mjs`), autonomy tiers, transparency rules and the skill map into the model's context through `hookSpecificOutput.additionalContext`. It also shows the person a one-line banner (`systemMessage`) on startup and clear.
- OpenCode: `adapters/opencode/knowledge-work-guard/`.

Why only SessionStart: the context has to survive compaction (the `compact` matcher re-injects it), but a per-prompt hook would add cost and noise to every message. PreCompact can't add model context, so it isn't used.

History: before v1.6.0 the Claude hook emitted the guard as `systemMessage`, which only the person sees. A headless check on 2026-10-05 showed the model never received it. `scripts/test_hooks.mjs` now asserts the output shape.

## Outbound disclosure check (PreToolUse)

`scripts/kw-outbound.mjs` runs before MCP tools that send or draft messages (Gmail `send_message`, `reply`, `forward`, `create_draft`, `update_draft`, and chat `post_message`-style tools). It reads only the message text in the tool input.

- Silent when the person's AI-assistance line (or a plain rewording such as "AI-assisted") is present, when the profile sets `disclosure.recipients: none`, or when there's no body to read (sending an existing draft, which was checked when it was drafted).
- Asks the person once when the line is missing. They may have asked to drop it this time, so they approve or decline.
- Blocks with a reason only when an org profile locks disclosure on. The model then adds the line.
- Never edits content. Any error in the hook lets the tool call proceed.

This adds no approvals to the normal path; it only surfaces the exception.
