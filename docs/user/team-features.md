# Team tools

**In short:** Manage adds a manager start page, Year Notes, and a team journal for one person who manages a team. Team adds shared folders for a group, and covers 5 people. Open the manager page with **Manager** in the strip under the message box. Marginalia never rates or ranks people for you; ratings stay your decision.

## Manager start

Click **Manager** under the message box, or run **Marginalia: Manager start** from the command palette. Choose one of four starts:

| Choice | What you get |
| --- | --- |
| **What needs me today** | What is waiting on you, what is due, and what you owe upward, with sources |
| **Prep a 1:1** | Up to five things to raise, open follow-ups both ways, and notes since the last meeting |
| **Note something about someone** | Start from one line or a pasted email; approve a tidy note card to save it |
| **Review season** | A review draft built only from notes you approved, each claim linked to its record |

![Manager is also in the chat options menu under the message box](images/chat-options-manager.png)

Nothing is sent, scheduled, or deleted from these starts. You approve each note before it joins the record.

<details>
<summary>Find notes from the last 90 days</summary>

Manager start can look back through the last 90 days of relevant notes, files, and mail for accomplishments or feedback you may have missed. It only proposes candidates with their sources. Nothing enters the approved record until you approve it. It does not sweep your inbox unless you choose this lookback.
</details>

## Year Notes

Year Notes is the record behind manager start: dated notes about people, teams, or projects, each with its original wording and source. It lives in your vault at `Marginalia/Year Notes/`.

- **Capture fast.** One line is enough. Marginalia suggests wording and a category and keeps your original beside it.
- **Approve before it counts.** Only approved notes can support a review draft.
- **Correct, don't overwrite.** An approved note is never changed; a correction is saved as a new suggestion.

<details>
<summary>Private Year Notes</summary>

Run **Marginalia: Open private Year Notes** for notes you do not want in the work record. They are encrypted on this computer, never sent to AI, and lock after five minutes without activity. On first use, set a password of at least 12 characters and save the recovery code in a password manager. **There is no administrator recovery:** without your password or the recovery code, the notes cannot be opened. Anyone with the recovery code and the encrypted file can read them, so keep the code private.
</details>

<details>
<summary>What Marginalia will not do with people records</summary>

It does not score, rank, or rate people from activity such as emails sent or tickets closed. It does not guess mood or skill from email tone. Missing notes are not evidence of poor performance. Ratings are only what you record yourself.
</details>

## Team journal

Set it up under **Settings → Marginalia → My team**: choose a **People notes** folder, an optional **Team list note**, your **Rating scale**, and when your **Fiscal year starts in**. Earlier Markdown people notes stay readable and are not rewritten.

## Shared folders

Pair a vault folder with a folder on a shared network drive: **Settings → Marginalia → Shared folder**, then set **Shared drive folder**, **Folder in your vault**, and **Your name for colleagues**. You keep working in your own vault and publish when ready.

| Status | Meaning | Action |
| --- | --- | --- |
| Newer version available | A colleague published | **Get latest** |
| Your copy is newer | You changed it | **Publish** |
| Both changed | You both edited | **Merge**, or keep both |

Run **Marginalia: Shared files: check the shared folder** to see every file, with files needing attention first.

<details>
<summary>How merging works, and what is protected</summary>

- **Word files:** a colleague's edits arrive as tracked changes in their name. Your formatting and untouched paragraphs stay exactly the same.
- **Text files:** separate changes merge cleanly; overlapping changes are kept side by side with markers.
- **Other files:** **Keep both** saves the shared copy next to yours.

Publish refuses if the shared copy changed since your last pull. Get latest refuses if you have unpublished changes. Merge saves a backup in `Marginalia/Shared backups` first. Each publish keeps the replaced version on the drive.
</details>

<details>
<summary>Drive tips</summary>

Use a network drive. Cloud-synced folders such as OneDrive or Dropbox can create conflict copies; Settings warns when the folder looks like one. The drive's own permissions decide who can read or change files. Marginalia shows who has a file open, including in Word, but cannot lock anyone out.
</details>
