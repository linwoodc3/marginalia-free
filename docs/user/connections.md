# Connect accounts and outside services

**In short (Pro or Team):** Connect in **Settings → Marginalia → Connectors → Connect your accounts**, choose **Check connectors**, then try a small request in a new chat.

Marginalia can use your own notes without a work-account connection. Connected mail, calendars, cloud files, and work apps require **Pro or Team**. Add a connection when you want a task to use one of those services. A GitHub connection and built-in research search are available in Free; see [Free, Pro, and Team](plans-and-data.md).

## Connect an account

1. Open **Settings → Marginalia → Connectors → Connect your accounts**. Choose the service and **Connect**. Complete sign-in in the browser and review the permissions it requests.
2. Return to Marginalia and choose **Check connectors**. This checks whether the connected service actually supplies tools; browser sign-in by itself is not a full test.
3. Start a **new chat** and try a small read request, such as finding one recent email, tomorrow's calendar events, or a named Drive file. Only then use the connection in a larger task or scheduled job.

![An example connection check with working and attention-needed results; your available connectors will differ](images/connectors-check.png)

![Connections in the chat's Plugins and skills panel](images/connections-panel.png)

The **…** menu under the message box has **Connections** for seeing which outside tools are on. Account sign-in and the connection check live in **Settings → Marginalia → Connectors**.

Connections also lists skills whose main job is to provide access to an outside API or service. A skill that uses web search or a connected service as one step in a broader task stays under **Plugins & skills**. Skill authors can resolve ambiguous cases with `metadata.connection: true` or `metadata.connection: false` in the skill's frontmatter. Settings still shows all skills detected as reaching outside services.

## Which connection to choose

| Your service | Start here |
| --- | --- |
| Gmail, Google Calendar, Google Drive | **Google** |
| Outlook, Microsoft Calendar, OneDrive, and supported work services | **Microsoft**; choose work/school or personal sign-in |
| Notion, Jira, Dropbox, Linear, and other listed work apps | The named service under **Connect your accounts** |
| A mail provider with IMAP access | **Other email** and an app password or bridge password |
| A service without a direct choice | **More services through Pipedream** or **Add connector** |

IMAP is a mail-reading connection, and an app password is a separate password issued by the mail provider. MCP is the connector protocol used by some outside tools. You do not need to configure MCP to use a built-in account button.

Your organization may need to approve a sign-in. Some builds require the person distributing Marginalia to register a Google or Microsoft sign-in app before those buttons work. See [Account registration and permissions](../ACCOUNT_CONNECTION_SETUP.md) for the exact setup, scopes, and developer registration steps. Do not send a client secret or account password in chat.

## Use a connection in a request

Name the source and the limit: `Look at today's calendar and the last 24 hours of email. Give me the three items needing action, with links to the originals.` If you want Marginalia to draft or change something, say so explicitly and review the proposed action. Connected services have different read and write capabilities; **Check connectors** and a small task show what is available on your setup.
