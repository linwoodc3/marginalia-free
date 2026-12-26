# Pro tools

**In short:** With a Pro, Manage, or Team key, most Pro tools work by asking for them in chat. Actions that write to your accounts, and image generation (which is free), need one setup step each. Connected accounts that read, image generation, and up to three scheduled jobs are in every plan; see [Free, Pro, and Team](plans-and-data.md). Check every result before you share it.

| You want to | Do this | Setup first |
| --- | --- | --- |
| Save an Outlook draft or hold calendar time (Pro) | Name the account and what to write | [Connect the account](connections.md) |
| Run more than three requests on a schedule | **…** under the message box → **Scheduled jobs** | [Scheduled jobs](scheduled-jobs.md) |
| Combine several reviewers' comments | Attach each returned Word file and ask Marginalia to combine the reviews | None |
| Research a question in depth | Command palette → **Marginalia: Agentic research**, or **Investigate a question** | None; more models give more independent checks |
| Use a design style or your house template | Ask for the style, or attach your template | **Settings → Access level → Word template** (optional) |
| Make a picture | Ask for an image | **Settings → Image generation** |
| Make an explainer movie | **Create** → **Movie or animation** | None |
| Analyze data with statistics and charts | Attach the data and ask for the analysis | The Pro release with Python |

## Several reviewers on one document

Attach every reviewed copy of the Word file, then ask, for example: `Combine these three reviews. Show where reviewers agree, where they conflict, and what I need to decide.` Marginalia sorts the comments, keeps who said what, and can draft a combined copy with tracked changes in each reviewer's name. It can also draft a response letter. You decide each item.

<details>
<summary>What Free does instead</summary>

Free reviews one Word file with one reviewer: open the file, choose **Review with AI**, then accept or reject each proposed change. Combining several reviewers, review ledgers, and response letters need Pro.
</details>

## Deeper research

- **Investigate a question** runs up to four rounds in Pro and stops early when a round finds nothing new. Free runs one round.
- **Agentic research** has several models research and challenge each other, keeping every source passage. Step-by-step: [Deep research](deep-research.md). Use it when the answer matters and you want independent checks. Free runs one full round and starts the second, then pauses; with Pro, choose **Resume** to continue the same research.
- **Evidence explorer** turns the sources behind an answer into an interactive page where each claim links to its exact passage.

<details>
<summary>Limits to know</summary>

More rounds and models cost more with your AI provider. Each source quote is checked against the file or page the agent opened, which shows the quote is real, not that the source is right. Read the key sources yourself before you rely on them.
</details>

## Design styles, images, and movies

Image generation is free in every plan. You pay your own image provider.

- **Design profiles and house styles:** Free uses the default style. Pro lets you choose any style or apply your own Word template.
- **Images:** Free in every plan. Under **Settings → Marginalia → API providers**, add an OpenAI image API key with separate API billing or credits, or an image server that supports the OpenAI `POST /images/generations` format. Then choose that provider and an image model under **Settings → Marginalia → Image generation**. A ChatGPT subscription alone does not provide API access. Native Gemini and Anthropic chat connections do not work for this tool. Pictures save to `Marginalia/Images`. Use charts, not generated pictures, to show data.
- **Movies:** choose **Create → Movie or animation**. Every source in a movie must be a real file or page with exact quotes, or the build stops.

<details>
<summary>Image generation on a closed network</summary>

Image generation needs an image model that your computer can reach. On a closed network, use an internal image server that accepts `POST /images/generations` and returns image data in the OpenAI format. Your organization's policy can turn image generation off.
</details>

## Python analysis

The Pro release for your computer includes Marginalia's own Python with a fixed set of analysis packages. Marginalia uses only that Python, never one already on your computer, so results are repeatable. Check it under **Settings → Marginalia → Chat runtime → Check setup**.

<details>
<summary>What works without Python</summary>

Everything else. Marginalia reads and writes PDF, Word, Excel, PowerPoint, CSV, email, and images without Python. Python adds statistics, charts from data, and deeper file tools.
</details>

## Organization policy

IT teams can lock settings such as the widest access level, allowed AI services, and connectors in every plan, including Free. Pro and Team add a required Word template and writing guide for everyone. See [For IT and administrators](for-it-admins.md).
