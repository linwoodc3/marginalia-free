# Connect accounts and outside services

**In short:** Connect in **Settings → Marginalia → Connectors → Connect your accounts**, choose **Check connectors**, then try a small request in a new chat.

Marginalia can use your own notes without a work-account connection. Connected mail, calendars, cloud files, work apps, and MCP connectors you add all work in Free, and they read: Marginalia looks things up and can save a copy of a file into your vault. Actions that write to your account, such as saving an Outlook draft or holding time on your calendar, need **Pro**. Add a connection when you want a task to use one of those services. See [Free, Pro, and Team](plans-and-data.md).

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
| PubMed, OpenAlex, Consensus, CourtListener, Descrybe, USAFacts, or NYC Council Legistar | **Research, legal and civic connectors** under **Connect your accounts**. Choose **Add**, follow the setup guide, then **Check connectors**. |
| A mail provider with IMAP access | **Other email** and an app password or bridge password |
| A service without a direct choice | **Connectors from the marketplaces** or **Add connector** |

IMAP is a mail-reading connection, and an app password is a separate password issued by the mail provider. MCP is the connector protocol used by some outside tools. You do not need to configure MCP to use a built-in account button.

Marginalia already searches PubMed, OpenAlex, Crossref and arXiv without an extra connector. It also searches Federal Register documents and, after you add a free token under **Research sources**, CourtListener opinions. The optional MCP presets offer more of each service's tools. A Claude or ChatGPT listing does not install into Marginalia; these buttons save the published MCP address directly in Marginalia. The NYC Council preset runs a local BetaNYC server and needs Node.js 22.13 or newer plus a free Legistar token. It covers NYC only; other councils need a server for their jurisdiction or a custom connector. No key is required for local models themselves.

Your organization may need to approve a sign-in. Some builds require the person distributing Marginalia to register a Google or Microsoft sign-in app before those buttons work. See [Account registration and permissions](../ACCOUNT_CONNECTION_SETUP.md) for the exact setup, scopes, and developer registration steps. Do not send a client secret or account password in chat.

## Add a connector from the marketplaces

Marginalia works with the connectors listed in the [Claude marketplace](https://claude.com/marketplace/plugins) and the [ChatGPT plugins page](https://openai.com/business/plugins/).

1. Open **Settings → Marginalia → Connectors → Connectors from the marketplaces**.
2. Choose **Add** beside **PubMed** (no sign-in needed) or **Google Drive** (opens a Google sign-in in your browser).
3. For any other plugin, open its marketplace page, copy the address of its server, choose **+ Online connector**, and paste the address. If the server asks you to sign in, Marginalia opens your browser.
4. Choose **Check connectors**. A green result means the connector works and lists what it offers.

If a connector will not connect, open **Check connectors** and read the plain-language reason. The usual causes are a sign-in that expired (choose **Sign in** again) and a server address with a typo.

## Use a connection in a request

Name the source and the limit: `Look at today's calendar and the last 24 hours of email. Give me the three items needing action, with links to the originals.` If you want Marginalia to draft or change something, say so explicitly and review the proposed action. Connected services have different read and write capabilities; **Check connectors** and a small task show what is available on your setup.
