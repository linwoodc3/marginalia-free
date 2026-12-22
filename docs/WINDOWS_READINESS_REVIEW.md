# Windows blockers fixed; native acceptance testing remains

> File names are written with [.] in place of the dot so this file travels unchanged; type a plain dot.

Reviewed October 3, 2026. The update builds, passes all 205 local tests,
and passes the production activity browser harness. It is installed in
`your-vault`; all 30 synced runtime files match by SHA-256.
This review ran on macOS, not Windows. No Windows release or runtime bundle
was built or installed, and no paid/live provider call was made.

## The user should reach useful work quickly

**Reader:** a busy knowledge worker using Obsidian, including on managed
Windows computers. **Objective:** get from setup to a useful answer or edited
file without learning the implementation. **Action:** connect a model, attach
or paste the input, request an outcome, then inspect and save the result.
**Impression:** clear, responsive, and honest about what is available.

The empty chat now points to setup when no model is available. After setup,
it asks the user to attach or paste their input and describe the outcome.
For a draft, it asks who will read it and what they should do. Optional file
tool checks sit in a collapsed Settings section. Activity stays above the
answer; its running label has a wide, semibold, high-contrast 1.6-second
sweep, with static text for reduced-motion and forced-color preferences.

## Findings and changes

| Flow | Finding and resulting behavior |
| --- | --- |
| OpenCode discovery | The offline installer's LocalAppData folder was missing from detection. Detection now includes it and the standard ProgramData runtime bin/node folders. Native `opencode[.]exe` is preferred over shell shims. Folder overrides now search their contents instead of treating the directory itself as an executable. |
| Windows inputs | Multiline, long, quoted, percent-containing and other shell-sensitive prompts use a message file on the `[.]cmd` path. Native executables keep direct arguments. IME composition no longer submits a message when Enter accepts a character. |
| Paths | UNC paths with spaces and Windows home shorthand are recognized by the path helpers. Report asset links normalize Windows separators for HTML. Existing path guards cover drive/folder casing and traversal. |
| Data runtime | Windows previously had neither `windows.srtWin.path` nor the SDK's required argument-array launch method. Both are now supplied. Python runs through literal PowerShell paths; the host launch uses `shell: false`. The analysis environment reaches the separate sandbox account through explicit environment arguments. Missing helpers produce setup errors. |
| Portable Node | `analysis-runtime.yaml` now accepts `node_executable` and `srt_win_path`; document editors and the analysis MCP use the configured Node. Real YAML parsing preserves quoted `#`, Unicode and backslashes. |
| Connecting models | Native Anthropic, Gemini and Responses connection tests use their selected protocol. Model listing and test calls have time limits. Empty responses are failures. API addresses and keys are trimmed. A failed test keeps the setup fields visible. Manual model IDs have a Test and use action. |
| Choosing a model | Changing the primary model in Settings now saves it. The first successfully connected provider becomes primary when none is selected. Existing conversations retain their session model, as the UI explains. |
| Editing and saving | Save as binds the browser picker to its window and falls back to the native Electron save dialog when the browser picker is absent. Cancellation returns without saving. Existing document-format and spreadsheet tests cover file creation, reads and edit round trips. |
| Getting work out | Conversation bundles use the bundled ZIP library on all desktop platforms; no PowerShell/zip/unzip dependency remains. Imports read the conversation entry without extracting paths. Word export waits for complete process output and cleans its scratch directory. Bundles contain transcripts and attachment names, not attached file bytes. |
| Offline install | The batch file launches a PowerShell installer that handles literal paths, requires Node 20+, checks plugin IDs/runtime files and OpenCode execution, preserves settings/history, and avoids rewriting PATH. Both installer files must travel together. Python/sandbox installation remains separate. |
| Text encoding | OpenCode, document-tool and git output was decoded one chunk at a time, so a multi-byte character (accented letter, em dash, emoji, non-Latin script) split across two chunks became `�`. Pipe buffer sizes differ by platform, so this could appear on Windows and not macOS. Output is now decoded across chunk boundaries; a test splits a mixed-script line at every byte. |
| Error recovery | Error notes now carry a "Save error report" link on the note itself, and "Retry" where resending can help (a failed send, or automatic retries exhausted). Failed sends are now recorded in the error log. Links use the theme accent, so they follow the Obsidian accent setting. |
| Regression coverage | The cancellation fixture now stays alive until stopped. Windows runtime fixtures use a `[.]cmd` wrapper or a real executable instead of expecting a Unix script header line to execute. Optional Python integration tests report a skip when that runtime is absent. |

Production entry points reviewed: `main.ts` selects OpenCode; `view.ts`
handles input, responses, artifact links and exports; `settings.ts` handles
setup; the agent modules handle execution, permissions, attachment staging,
analysis and sharing; the three editor views share the Save as service.
The retained Pi implementation is not the selected production engine.

Protocol checks followed the official [Claude API](https://platform.claude.com/docs/en/api/messages/create),
[Gemini API](https://ai.google.dev/api), and [Responses API](https://developers.openai.com/api/reference/cli/resources/responses/methods/create)
contracts. Automated tests use controlled responses; they do not prove a
particular gateway's network access or model permissions.

## Verification and its limits

`npm run typecheck`, `npm test` (205 pass, zero failures/skips), build/sync,
and `git diff --check` passed. The Chromium harness exercised production
activity handlers in light/dark themes, a compact viewport, keyboard
activation, concurrent tools, preview dispatch, reduced motion, errors,
stop and completion. Browser host APIs were adapted; this was not a live
Obsidian session. Screenshots remain local in `tmp-artifacts/activity-ui/`.

## Windows acceptance before release

Run these on a clean Windows installation with the actual packaged runtime.
The macOS checks cannot substitute for them.

1. Extract the complete package to a folder with spaces, `&` and Unicode.
   Run the installer in a vault with the same kinds of path characters.
   Rerun it and confirm existing settings and conversations survive.
2. Open Obsidian. Check OpenCode detection and the file-tool setup display.
   Verify native executable discovery, a folder override and a `[.]cmd` fallback.
3. Connect the target network's provider, select a model, receive a real
   response, change the default model, and verify a new conversation uses it.
   Also check bad credentials and an unavailable endpoint. On the managed
   network, confirm a real response through its TLS-inspecting proxy with no
   extra setup. If it fails with a certificate error (for example
   `self-signed certificate in certificate chain` or
   `unable to get local issuer certificate`), Marginalia does not yet pass a
   CA bundle to OpenCode; record the exact error and retest with
   `NODE_EXTRA_CA_CERTS` set to the network's CA bundle before release.
   Trigger one failure and confirm "Save error report" on the error note
   writes a note containing that error.
4. Attach/drop a file, paste an image, send multiline text containing quotes
   and percent signs, plus `Résumé — naïve 東京 📊`, and confirm that line
   reads back unchanged in the answer and in a saved file. Use a typed drive
   path and UNC path with spaces.
   Verify Read Only/Vault restrictions and Full Computer reads.
5. In both OpenCode startup modes, Stop a response, immediately send another,
   and verify old output cannot enter the new answer or leave processes running.
6. Open and edit DOCX, XLSX and PPTX; save and reopen them; use Save as and
   cancel its chooser. Check the resulting files in Word/Excel/PowerPoint.
7. Export/import a conversation bundle, export Markdown/PDF/Word, open a
   visual data report and follow its asset links. Confirm outputs are easy to find.
8. Complete the packaged Windows sandbox installation. Run actual Python
   analysis, a visual data profile and a chart. Verify denied reads/writes and
   network access, timeout cleanup, and a missing-helper error. Repeat on the
   intended managed/mapped-drive vault if that is the deployment target.

Follow [the package preparation guide](../deploy/windows/PREPARE.md) and
[runtime packaging guide](RUNTIME_PACKAGING.md). Finding the helper file in
Settings does not confirm the sandbox account, ACLs or firewall installation.
