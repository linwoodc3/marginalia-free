# Choose a chat runtime

Settings → Marginalia → Chat runtime offers OpenCode, Claude Code, Codex, Gemini CLI and the built-in engine. Changing runtime starts a new chat; History keeps earlier conversations. Resume a conversation using the runtime that created it. Vendor session IDs never cross runtimes.

| Runtime | Sign-in and models | Features |
| --- | --- | --- |
| OpenCode | Configured API providers and models | Existing tools, protections and workflows |
| Claude Code | Installed Claude Code CLI’s sign-in and supported models | Chat, attachments, shared analysis and document tools, connectors, skills, guides, shell, approval cards, keep originals, protected files, helpers, configured specialists, team workflows, isolated research and connection check |
| Codex | Installed Codex CLI’s ChatGPT sign-in and supported models | Chat, image attachments, shared analysis and document tools, connectors, skills, guides, shell, approval cards, keep originals, protected files, helpers, configured specialists, team workflows, isolated research and connection check, all through Marginalia’s guarded host tools |
| Gemini CLI | Installed Gemini CLI’s Google sign-in and supported models | Chat, image attachments, shared analysis and document tools, connectors, approval cards, keep originals, protected files, helpers, configured specialists, research and connection check, through Marginalia’s guarded host tools |

Claude Code, Codex and Gemini CLI are also available as providers in team and research settings while selected as the chat runtime. Choose one explicitly for those assignments. Existing API assignments keep their configured provider/model and billing. Native helpers use their CLI sign-in. Configured specialists use their chosen runtime and model; an API specialist bills its provider separately. Marginalia runs the vendor program without extracting credentials.

## Model, effort and program location

Subscription runtimes have separate program-path, model and effort settings. Leave model and effort blank for CLI defaults. Unsupported choices produce an error rather than silently switching providers. Model changes apply to new chats; effort applies to the next message.

Detection checks the desktop PATH. Claude Code also checks VS Code extension binaries, newest first. An explicit path takes priority. Program detection checks the version; the Claude connection check makes a short subscription request and calls the analysis server. Neither establishes remaining subscription allowance. Sign in through the vendor’s CLI.

## Claude protections and tools

Claude uses the same generated tool-policy table, analysis-server environment, skills, guides, keep-originals helpers and destructive shell guard as OpenCode. An authenticated loopback hook bridge checks tools before execution and supplies Marginalia’s approval cards. Separate approvals govern external file reads and editing. “Allow for this conversation” persists across turns for the displayed scope and never overrides a policy denial. File checks resolve symbolic links and protect Obsidian configuration, runtime data, protected paths and disabled skills. Supported document overwrites follow the shared version-copy rule. Plan First denies writes and shell execution for that turn.

Only explicitly configured MCP servers are attached. Connector command, environment, URL, headers and timeout settings are translated for Claude. Online connectors signed in from Settings → Connectors use Marginalia's own sign-in, sent as an Authorization header, so all three runtimes share it; a sign-in kept only in OpenCode's credential store is not copied and does not reach Claude Code or Codex. A runtime's own account connectors (for example claude.ai connectors) are not attached. Every runtime is told to send people to Marginalia Settings, never to `claude mcp` or similar commands, when a connector needs attention. Unrelated OpenCode plugins are not loaded into Claude.

Native helpers inherit hooks, model and access limits. Configured specialists retain their selected tools, step limit, provider and model; they cannot delegate again. Research uses the same task-bound gateway, isolated workspace, source visibility rules and connector allowlist as OpenCode. Native file, shell, network and delegation tools are denied in isolated research unless the shared research policy explicitly authorizes a tool. Forum identities are assigned by the host, including separate native-helper identities.

These are host tool guards, as with OpenCode; they are not an operating-system sandbox around arbitrary shell programs. Vendor tool implementations and model behavior differ. Windows, third-party connector authentication and every document-production format have not been live validated.

Prompts and MCP configuration are temporary private files rather than secret-bearing command arguments. Cancellation stops the CLI process group; completion removes temporary configuration and closes pending approvals. Background task execution is disabled so the host owns turn completion and cancellation.

## Codex protections

Codex runs as `codex app-server` over stdio. Before each turn Marginalia reads the account and refuses to continue unless Codex is signed in with ChatGPT; API-key sign-in is never used. It records the plan’s usage-limit snapshot before and after the turn.

Codex’s own shell and file-editing tools are turned off. Its native command and file-change approval requests are always declined, so a native edit cannot skip keep-originals. Reading, writing, editing, shell commands, web fetches, connectors, Marginalia’s analysis tools and specialists all run through one authenticated loopback bridge. Every call there passes the same check as Claude’s PreToolUse hook: the shared tool-policy table, protected paths, Obsidian settings, disabled skills, keep-originals redirection, the destructive shell guard and Marginalia’s approval cards. Tool lists offered to Codex are filtered by the same table. Connector credentials stay in Marginalia; only tool lists and results reach the CLI.

Underneath, Codex’s own sandbox stays read-only: a named filesystem permission profile, strict configuration, no tool-command network access, vault reads and minimum platform/executable access, with Obsidian configuration, runtime files and CLI credentials excluded. An incompatible CLI fails instead of weakening the policy.

Web search uses Codex’s built-in search when the tool policy allows `websearch`, which matches OpenCode’s policy at every access level. That search runs on the vendor’s side, not through the host bridge.

## Gemini CLI protections

Gemini CLI runs as an ACP agent over stdio. Marginalia creates or loads a Gemini session for each turn, streams message and tool updates, and passes approval requests to the chat. The model is selected through the CLI's `--model` flag; leaving it blank uses the CLI default. Marginalia never copies Google's sign-in credentials. It sends prompts and chosen attachments to Gemini's service, so this is a cloud model path rather than a local model path.

A temporary admin-level CLI policy denies Gemini's native tools and allows only the named MCP bridge servers created by Marginalia. The existing host bridge then checks each file, command and connector call against the access level, hidden paths, keep-originals behavior and approval cards. The policy is limited to the child process and removed after the turn. Unsupported ACP client methods fail closed. Gemini CLI's own MCP or extension tools are not granted by this policy.

Gemini CLI can also be assigned in research and as a configured specialist. An ordinary Gemini helper inherits the parent model and access limits, and cannot delegate again. A configured Claude Code or Codex specialist is detected on the default program path; a custom program location for those specialist CLIs is not passed through this adapter yet.

Automated ACP fixture tests cover message exchange, streaming updates and permission replies. A live signed-in Gemini conversation, vendor policy enforcement, and document workflows still need testing before this path can be treated as verified for sensitive work.

## Verification

Automated coverage includes shared access policies, connector translation, skills/guides, configured specialist routing, helper event separation, runtime/session routing, research isolation, forum identity, keep-originals and approval behavior. Run `npm run typecheck`, `npm run build`, and the relevant `test/*.test.mjs` suites.

`scripts/check-claude-parity-live.mjs` exercises the signed-in Claude CLI in a disposable vault: connector and analysis calls, guide loading, shell approvals, original preservation, native-helper tools and approved edits, Plan First denial, saved report creation and the chat/tools connection check. `scripts/check-claude-workflows-live.mjs` verifies a configured Claude specialist and an isolated research task, including forbidden shell attempts and report authorship. UI checks run production renderers in Chromium with adapted Obsidian APIs. They do not establish native Obsidian integration or compatibility with every CLI version/model.

`scripts/check-codex-subscription-live.mjs` runs one short read-only Codex turn in a disposable vault and checks ChatGPT sign-in, streaming and the usage-limit snapshot. `scripts/check-codex-parity-live.mjs` covers the same parity list as the Claude script, plus a configured Codex specialist, task-bound research and the connection check. Both use the signed-in plan’s allowance.

References: [Claude hooks](https://code.claude.com/docs/en/hooks), [Claude CLI reference](https://code.claude.com/docs/en/cli-reference), [Claude MCP](https://code.claude.com/docs/en/mcp).
