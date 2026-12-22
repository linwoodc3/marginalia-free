# Shared folder and image generation

## Work with colleagues through a shared drive

Settings → Marginalia → Shared folder pairs a folder in your vault with a folder on a shared drive. You keep working in your own vault. The shared drive holds the published copy of each file.

For each file, Marginalia compares three versions by content, not by file times:

- **Your copy**, in your vault.
- **The shared copy**, on the drive.
- **The version you last pulled or published**, kept privately in the plugin folder.

| What you see | What it means | What you can do |
| --- | --- | --- |
| Up to date | Your copy matches the shared one | Nothing |
| Newer version available | A colleague published since you last pulled; you have not changed yours | Get latest |
| Your copy is newer | You changed yours; the shared one has not moved | Publish, with an optional note |
| Both changed | You and a colleague both changed it | Merge, or keep both |
| Not published | Only in your vault | Publish |
| Only on the shared drive | Not in your vault yet | Get latest |

The status bar shows the open file's state. A notice appears when a newer version arrives or someone else has the file open. **Shared files** (command palette or the status bar) lists every file, with the files that need attention first.

### Nobody's work is overwritten

- **Publish** refuses when the shared copy changed since you last pulled. Merge or keep both first.
- **Get latest** refuses when your copy has unpublished changes.
- **Merge** saves your copy in `Marginalia/Shared backups` first.
- Each publish keeps the version it replaces in `.marginalia-shared/history` on the drive.

### Merge

- **Word (.docx):** the colleague's edits come into your copy as real tracked changes in their name. Accept or reject them in Word or in Marginalia's Word view. Only their changes since your last pull are shown. Your own edits stay as they are. A paragraph you both changed carries their version as tracked changes plus a comment. Your formatting, styles, comments and untouched paragraphs stay byte-for-byte the same.
- **Text (Markdown, CSV, JSON and similar):** changes on one side merge cleanly. Places you both changed are kept side by side between `<<<<<<< Your copy` and `>>>>>>> Name` markers.
- **Other files** (spreadsheets, slides, PDFs, images): **Keep both** saves the shared copy in `Marginalia/Shared copies` next to your work for you to compare.

If Marginalia has no record of your last pull (for example, the first time two existing copies meet), every difference is shown for you to decide, never silently overwritten.

### Who is editing

Opening a shared file tells colleagues you have it open, renewed every minute and dropped after five minutes without renewal. Marginalia also reads Word's own `~$` owner file, so it can say "Kim has it open in Word" even when Kim doesn't use Marginalia. This is a courtesy notice and cannot block anyone. Who may read or change the shared files is controlled by the drive's folder permissions.

### Drive notes

- Use a network drive. Cloud-synced folders (OneDrive, Dropbox and similar) can make conflict copies; Settings warns when the path looks like one.
- Publishing takes a short lock on the drive. A lock stops counting as live when its holder's own heartbeat goes quiet, not by file time, because computers' clocks differ.
- On Windows, replacing a file someone has open is retried briefly.

### For the agent and review coordination

The read-only `marginalia_shared_files` tool lists each shared file's state and version history: who published each version, when, with what note, and where earlier versions are kept. Review coordination can use it to record who returned what and which version came from whom. Merged Word files carry each colleague's edits as tracked changes in their name, ready for review-item extraction. The agent cannot publish, pull or merge; you do those.

## Image generation

Settings → Marginalia → Image generation chooses an API provider and an image model. The agent then gets `marginalia_generate_image`, which calls the provider's `POST …/images/generations` endpoint (OpenAI and many internal image servers use this shape). Pictures save to `Marginalia/Images` and are shown in the reply.

- Read Only conversations cannot make pictures. Ask First asks before each one.
- The endpoint and key are stored in a private file in the plugin folder that agents cannot read. The tool gets only that file's path.
- Charts and diagrams of data should use the chart and report tools, which show real values. Generated pictures are illustrations, not evidence.
- On an air-gapped network this works only if an internal image model is available.

## Verification

- `node --test test/sharedMerge.test.mjs test/sharedFolder.test.mjs test/imageGeneration.test.mjs`
- `scripts/check-shared-ui.cjs` renders the real settings sections and Shared files window in Chromium with an adapted Obsidian host and a fake shared folder (set `MARGINALIA_PLAYWRIGHT_MODULE` if Playwright is installed elsewhere).

These checks have not covered a real network share with two Windows machines, Word opening a merged file, or a real image provider.
