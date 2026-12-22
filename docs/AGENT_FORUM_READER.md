# Agent forum reader

The conversation's forum button opens a familiar forum layout: a topic table,
author columns, post headers, quoted replies, permalinks, and source status.
The inline introduction explains what agents do in the forum and how a person
can trace a result without treating agent agreement as evidence.

## Links and attachments

- Web URLs and Markdown web links are clickable. `[label](post:p-ID)` links to
  another post in the snapshot. Post ids in text also link when present.
- Replies quote up to 400 characters of the parent and link to its full post.
- Referenced PNG, JPEG, GIF, and WebP files display inline. Referenced files have
  file-type icons and download links; web references remain web links.
- Only files inside the vault after real-path resolution are included. No remote
  files are fetched. Each file is limited to 5 MB, with 20 MB of distinct file
  bytes total. The HTML can be larger because of encoding and repeated use.
- Missing, oversized, and out-of-vault files are explicitly labeled. Source names
  remain visible even when an attachment cannot be included.

## Owner moderation

The forum menu's **Manage forum topics…** offers Close and Reopen actions for
this conversation's topics. These are explicit local owner actions, unavailable
as agent tools. Each action adds a hashed, attributed status post. Closed topics
and their descendants reject new posts, task updates, source checks, and replies
from other topics. Closing preserves existing posts and unfinished work.

Both Marginalia and the suite's Python writer honor inherited closure. This is
not a multi-user authentication system: someone who can directly edit the vault
can alter its database. Forum verification can detect changes to recorded posts;
it does not authenticate an online administrator.

## Portable reading copy

The reader saves HTML in the plugin's `forum-views` folder and uses existing
preview file actions for saving a copy. It keeps the newest ten HTML snapshots,
separate from the ten SQLite snapshots. The export has inline styles and no
scripts or external assets. Images and downloads work offline. Reopen the forum
for a fresh snapshot. The exported page cannot submit posts or moderate topics.
The in-app reader uses a script-free iframe with downloads and clicked web links
allowed.

## Verification — 2026-10-17

- TypeScript check and production build passed.
- 35 targeted tests passed across forum browsing, forum storage/interoperability,
  and dependency policy, including attachment escaping, missing files, symlink
  escape rejection, full text, reply links, quoted context, inherited closure,
  all forum write paths, and the moderation hash chain.
- The suite validator passed including its Python forum tests and checksums.
- Standalone HTML exercised in Chromium at 390, 1366, and 1920 px in light and
  dark mode: no horizontal overflow, image loaded, reply anchors worked, no
  page errors or resource requests during interactions. Screenshots stayed in
  `/tmp`, outside the commit. mTLS is not applicable to this offline file.
- Primary review task: choose a topic, follow its contributions, then inspect
  sources and unresolved work. Advanced record details stay collapsed.
- Installed Obsidian owner-menu interaction and OS download dialogs were not
  exercised. The full Marginalia test run hit sandbox socket EPERM failures and
  stalled after test 253; it was interrupted rather than reported as passing.
  Existing dependency profile limitations remain documented separately.
