# Catch up on email

Open **Marginalia: Catch up on email** in the command palette, or type
`/catch-up` in the chat. Choose a connected mailbox or a folder of saved
emails, set the dates, and choose **Use in chat**. Review the request and
send it.

You can use the mailbox's out-of-office start date when its connector
provides that setting. Otherwise Marginalia asks for the date.

Three optional answers help order the report: work you own, current
priorities, and people or teams to watch. **Remember my work focus** saves
only those answers on this device. Review or clear them in **Settings →
How I work → Your work focus**. This is separate from usage counting and
still works when learned habits are off. The answers are included in
catch-up requests sent to your configured AI service.

The report shows **Do first**, **What changed**, **Follow-ups to consider**,
and **Emails worth reading**, with links to the messages behind each item.
The short answer identifies incomplete coverage immediately; the report
holds the full coverage and gaps. Follow-ups are suggestions, not messages
sent on your behalf. A focus match is not required for a direct request,
deadline, decision or material risk to appear.

## Sources and limits

- **Connected mailbox:** requires an email MCP connector configured in
  Marginalia/OpenCode. Tools connected to another chat application are not
  automatically available here. The agent uses the available connector's
  search/read tools and follows pagination. No new Outlook sign-in or
  mailbox connector is supplied by this feature.
- **Saved files:** reads `.eml`, Outlook `.msg`, and mail `.oft` templates.
  Templates are marked as templates; they are not evidence of a delivered
  email. `.pst` and `.ost` mailbox archives are not decoded.
- HTML bodies display as text. Encrypted or compressed-rich-text-only
  contents may be unavailable and are reported explicitly. Attachment
  names are shown; their contents are not automatically reviewed.
- Folder scans return pages of up to 50 files, keep undated messages
  visible, and report unreadable files and traversal limits. Body excerpts
  longer than 12,000 characters are marked for further reading. The
  `email-read` helper supports chunks of up to 200,000 characters.
- Results describe the selected period. A report ending in the past
  cannot establish that a follow-up is still outstanding today.

## Implementation checks

`node --test test/emailPreview.test.mjs test/emailCatchUp.test.mjs`
checks real Outlook fixtures, MIME decoding, dates, paging, coverage,
validation and source links. `scripts/check-email-ui.cjs` checks the
production preview/form in Chromium with adapted Obsidian host APIs; it
uses an existing Playwright installation through
`MARGINALIA_PLAYWRIGHT_MODULE`. These checks do not establish live-mailbox
connector coverage or the correctness of a generated catch-up report.
