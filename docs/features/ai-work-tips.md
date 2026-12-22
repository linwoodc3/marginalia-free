# AI at work tips

Occasional local reminders while a Marginalia view is active. They cover minimum
necessary data, organization rules, verifying sources, framing requests, author
judgment, attachment context, and handing off a long chat.

- No startup toast. Periodic tips become eligible after 45–75 minutes of active
  use, with bounded random spacing thereafter. Background and idle time do not count.
- At least 90 minutes between any two reminders, at most two per local calendar day.
- A long-chat reminder may become eligible after 10 active minutes, using a rough
  count heuristic: 40 messages, or 12 messages and 80,000 characters. This is not a
  model context-limit estimate. Recent long-chat IDs are retained to avoid repeats.
- Wait during answers, skills, approvals, dialogs, other notices, and the 45 seconds
  following a keypress. Workbench iframe activity reports only activity and typing,
  never keys or document text.
- Notices are polite, non-modal, last 18 seconds, and do not move keyboard focus.
  Got it dismisses; Turn off tips disables the feature. Settings > Appearance has
  the same toggle.
- Settings retain timing, rotation, daily count and recent reminded chat IDs. The
  feature receives only message counts and character totals, stores no message
  text, makes no model calls and sends no telemetry.

Tests: `node --test test/aiWorkTips.test.mjs`. The native Notice styling and complete
Obsidian lifecycle still need a live-app check after reload.
