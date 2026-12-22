# Knowledge-Work Loop Protocol

**Frame → Make → Test → Refine → Verify → Judge**

The loop is a shared work-state protocol, not a list of plugins.

- **Frame** — purpose, audience, outcome, evidence standard, constraints, decision horizon, definition of done.
- **Make** — produce the next real work product.
- **Test** — use conformance, inquiry, and executable checks where real capabilities exist.
- **Refine** — repair a demonstrated weakness or respond to new evidence.
- **Verify** — rerun/recheck what is actually verifiable; people/organizational outcomes may be deferred or not-yet-observable.
- **Judge** — the user decides whether to act, publish, release, escalate, accept, or defer.

Specialist plugins declare where they contribute. They do not redefine the loop.

## Openable sources in reports

Every report, roll-up, catch-up, daily start/close, review, and work record that relies on email or files must let the person open the underlying sources from the relevant item, not only from a bibliography. Preserve source identity (email subject, sender, date, message/thread ID where available, attachment/file identity and version) when carrying items into later reports.

- Use real, host-provided source targets. Offer “Open original email” for a message and “Open attachment” or “Open file” for the associated document; do not silently replace one with another. A thread-level link is labelled “Open conversation”.
- Prefer a supported exact-message link that opens the configured email app or source viewer. If the host supplies several verified targets, offer the original-email option alongside the report/viewer option. Otherwise use the actual mailbox web link or a saved `.eml`/`.msg` file through the host’s file-opening/viewer mechanism. The operating system and host choose the application; do not promise a particular app will launch.
- Never invent message identifiers, URL schemes or deep links. `mailto:` composes a message; it is not an original-email link. A saved message is a fallback, not a claim to have located the live mailbox item. Do not export or copy private messages merely to make a link unless the task authorizes that local artifact.
- Preserve supported original and alternate targets in structured source data using the host’s accepted schema. In HTML/Markdown exports, retain usable links and their labels; local-only targets must be identified as such when sharing. Use the host’s approved external/file-opening path and encode paths and identifiers correctly.
- Check that each target refers to the cited source, and exercise representative opening paths where the host allows it. Report an untested launch as untested. If no usable target is available, show subject/sender/date and a precise search cue with “Original unavailable”; do not render a dead link or imply that it opens.
- Opening a source must not send a reply, change an obligation, or approve an edit. Do not mutate mailbox read-state through tools merely to build a report; a person opening email may trigger their mail client’s normal read behavior.

For email/calendar source selection and reporting coverage, see `email-calendar-sources.md` where this package supplies it.
