# Connect work accounts to Marginalia

Marginalia's **Settings → Connectors → Connect your accounts** signs in through your browser. The saved connection is shared by its OpenCode, Codex, Claude Code, and built-in chat engines. Start a new conversation after connecting, then use **Check connectors** to verify the service's tools. A successful browser sign-in alone does not prove that the service enabled its MCP API or granted every requested permission.

## Start with the accounts you use

| Work you want Marginalia to do | Connection in Marginalia | What you must register |
| --- | --- | --- |
| Gmail, Google Calendar, Google Drive | **Google → Connect** | A Google OAuth client only if this build has no bundled Google app. See below. |
| Outlook mail and calendar, OneDrive; work accounts also SharePoint, Teams chats, OneNote, Planner and To Do | **Microsoft → Work or school** or **Personal** | A Microsoft Entra app only if this build has no bundled Microsoft app. Your organization may still require IT consent. |
| Notion, Jira and Confluence, Dropbox, Linear, Airtable, monday.com, ClickUp, Todoist, Canva and other listed work apps | **Work apps → Connect** | Usually nothing. Sign in to the service in the browser. |
| iCloud, Yahoo, Fastmail, Zoho, Proton Mail Bridge, or another IMAP mailbox | **Other email → Add** | An app password or Bridge password from your mail provider, not an OAuth app. Mail is read-only here. |
| A service without a direct connection | **Connectors from the marketplaces** or **Add connector** | The server's own sign-in (browser) or key, as its marketplace page says. |

The direct Google connection asks for Gmail read access, calendar read and event access, and Drive read access. Google's `gmail.compose` scope also permits sending, so Marginalia's default Google connection does not request it. Microsoft's account connection asks for mail draft and calendar hold permissions, but its built-in tools do not send mail. The exact permissions are in `src/services/accountConnect.ts` and `src/agent/microsoftGraph.ts`; choose **Check connectors** after signing in to see which tools actually answer. A Google connection made with an older build may still hold the old scope: disconnect and connect again to replace its token.

## Register Google if the Connect button says setup is needed

1. Open Google's [Workspace MCP setup](https://developers.google.com/workspace/guides/configure-mcp-servers). For your own Google account, use **Quick setup for personal use** and choose a **Desktop app** OAuth client. For an app that other people will use, follow **Multi-user or custom setup** instead. Google's personal mode client works only for its owner's account.
2. Select **Use this client for an AI-powered agent**. Enable the Gmail, Calendar, and Drive APIs and MCP services for the project if the setup did not do it for you. Configure the OAuth consent audience and add test users when Google requires them.
3. In Marginalia, choose **Google → Set up Google**, open **Google sign-in app**, and paste the client ID and client secret. A Desktop app client needs no return address. If you chose a Web application client, add `http://127.0.0.1:19876/mcp/oauth/callback` as an authorized redirect URI.
4. Choose **Google → Connect**, complete browser sign-in, then **Check connectors**. Test a small Gmail search, calendar lookup, and Drive file search in a new chat.

For a distributable Marginalia build, register a multi-user Google client and provide its ID and client secret at build time through the git-ignored `sign-in-apps.local.json` or `MARGINALIA_SIGN_IN_APPS` (see `src/services/signInApps.ts`). Do not commit the local file. Google may require verification for the requested scopes; a personal mode client does not replace that multi-user registration.

## Register Microsoft if this build has no Microsoft app

1. In the [Microsoft Entra admin center](https://entra.microsoft.com/), open **App registrations → New registration**. For both work and personal sign-ins, choose **Accounts in any organizational directory and personal Microsoft accounts**. For a company-only app, choose the appropriate organizational audience instead.
2. Set a **Mobile and desktop applications** redirect for `http://127.0.0.1:19876/mcp/oauth/callback`. Microsoft's portal form does not currently accept an `http://127.0.0.1` address; add it in the app **Manifest**, preserving existing entries in `replyUrlsWithType`, with type `InstalledClient`. See Microsoft's [redirect URI guidance](https://learn.microsoft.com/en-us/entra/identity-platform/reply-url#prefer-127001-over-localhost) and [manifest format](https://learn.microsoft.com/en-us/entra/identity-platform/reference-app-manifest#replyurlswithtype-attribute).
3. Copy the **Application (client) ID**. In Marginalia, open **Microsoft → Advanced: use your own Microsoft app**, paste the ID, choose **Done**, then **Work or school** or **Personal**. No client secret is needed for this desktop flow.
4. If an organization blocks consent, ask IT to approve the requested **delegated** Microsoft Graph permissions. Teams channel messages and meeting transcripts have a separate **Turn on** action in Marginalia that prepares an IT request. After sign-in, check an Outlook search, calendar lookup, and OneDrive search in a new chat.

For a build distributed to other people, put the Microsoft client ID in the same git-ignored sign-in-apps file or build environment. Register only the account audience and permissions the build will actually support.

## Other services

**Work apps** in Marginalia register the client automatically when their MCP server permits it. Click **Connect**, finish sign-in, and run **Check connectors**. If the service refuses registration, use its developer portal to make an OAuth app and enter its client ID and any required secret under that connector's **Sign-in app** section. Register Marginalia's return address shown there.

**Marketplace connectors** come from the Claude marketplace (claude.com/marketplace/plugins) and the ChatGPT plugins page (openai.com/business/plugins). Settings → Connectors lists the ones whose server address a marketplace page publishes (PubMed, which needs no sign-in, and Google Drive, which opens a Google sign-in). For any other plugin, copy its server address from its page and use **+ Online connector**. Marginalia no longer routes accounts through a third-party hub.

**IMAP email** needs the provider's server address and an app password. Choose **Test and add** in Marginalia before relying on it for a scheduled job. The built-in IMAP tools can read mail but do not send, move, or delete it.

For scheduled briefings, test the requested sources in a normal chat first. Then save the schedule and use **Run now** to test the full request; **Test computer schedule** checks only the operating-system-to-Obsidian handoff.
