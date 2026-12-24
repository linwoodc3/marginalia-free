# Your own models, work networks, and closed networks

**In short:** Marginalia works without an Anthropic or OpenAI account, in every plan. You can run a model on your computer, connect an approved office server, or use an AI provider. The model you choose affects the quality and speed of Marginalia's answers.

## Start with a model on your computer

1. [Download Ollama](https://ollama.com/download) or [download LM Studio](https://lmstudio.ai/download) for Mac, Windows, or Linux. Install the program from its official site.
2. In that program, download a **local** model that fits your computer. Start with a smaller model if you are unsure. Ollama also offers cloud models; choose a downloaded local model if your work must stay on this computer.
3. Start the model and its local server. In Marginalia's first-run setup, choose **AI runs on this computer**, then **Check again**. Later, use **Settings → Marginalia → API providers → Add a model on this computer**.
4. Run **Test connection** under **Settings → Marginalia → Chat runtime**. Open a new chat and try a short request with a non-sensitive file before using client or case material.

Marginalia looks for running Ollama and LM Studio servers during first-run setup. It does not install either program or download a model for you. If you use llama.cpp or an office server, add its address under **API providers**. A local server on this computer needs no API key. [The illustrated local AI guide](https://marginalia-plugin.com/local-ai) shows the setup and example tasks.

**Your computer matters, but memory alone is not a compatibility test.** Available memory, graphics hardware, model size, and the amount of text in a request all affect whether a model runs and how fast it answers. Use the model program's hardware guidance, download one model, and test it with the kind of work you intend to do before buying hardware for it.

**Where to get models:** Browse the [Ollama model catalog](https://ollama.com/search?c=tools) or [LM Studio model catalog](https://lmstudio.ai/models). Both offer downloads through their model programs. For an advanced manual download, [Hugging Face's GGUF models](https://huggingface.co/models?library=gguf) are another source; check the model card, license, file format, and your runtime's [import steps](https://docs.ollama.com/import). Choose a downloaded local model with tool use for Marginalia work that calls tools. A catalog label does not prove the model will perform well in Marginalia.

**Model quality matters too.** A small model may be fine for a short summary but struggle with long files, precise citations, multiple tools, or conflicting evidence. Check that it follows instructions, handles your sample files, and identifies missing support. If it fails those tasks, try a more capable model or reduce the task. Marginalia cannot make a model more accurate than it is.

**Test with a sample case before using client material.** Give the model original records, ask for a short work product, then check each important claim and citation against those records. The diagram shows where your review fits.

![Original records lead to a draft work product, followed by human validation of claims against the records](images/evidence-grounded-case-v2.png)

**For sensitive work, check the whole path.** A local model keeps the AI request on your computer only when you select its local endpoint. Cloud models, web search, connected accounts, cloud files, and a synced vault can still send data elsewhere. Turn off connections you do not need and check the access level before opening confidential files. See [Privacy and security](privacy-and-security.md).

## Share a model in a small office

Several people can point Marginalia at a compatible model server on a trusted office network. Each person's AI requests, including the file material needed for a task, travel to that server. The office must secure the endpoint, manage access and logs, and test capacity when several people use it at once. **Team does not include or administer a model server.** [The shared office guide](https://marginalia-plugin.com/office-ai) includes a network diagram and a deployment checklist.

Do not expose an unauthenticated model port to the internet. LM Studio offers server authentication and network controls; Ollama binds to localhost by default and needs deliberate network configuration. Your IT administrator should use an approved private address, access controls, and encrypted transport across the network. See the [LM Studio server settings](https://lmstudio.ai/docs/developer/core/server/settings) and [Ollama network FAQ](https://docs.ollama.com/faq).

## Connect your own model

Open **Settings → Marginalia → API providers → Add provider**, or **Add a model on this computer**. Choose a preset if one matches, enter the address and key your provider or organization gave you, then test it. Send a short hello in a new chat before real work.

| You have | Choose | Key needed |
| --- | --- | --- |
| Azure OpenAI | Azure OpenAI preset | Yes |
| Amazon Bedrock | Amazon Bedrock preset | Yes |
| Mistral | Mistral preset | Yes |
| Ollama, LM Studio, or llama.cpp on this computer | **Add a model on this computer** | No |
| An internal model server at work | **Add provider** with its address | Only if your server needs one |
| Any service that accepts the OpenAI chat format | **Add provider** | Usually |

For a model on your computer, the first-run choice **AI runs on this computer** looks for Ollama or LM Studio and keeps checking until a model is ready.

![First-run setup looking for a model on this computer](images/setup-local-model.png)

<details>
<summary>Internal servers that use plain http://</summary>

Marginalia uses HTTPS for the internet. For a model server on your organization's own network that uses plain `http://`, turn on private network access under **Network and web search**. Only do this on a network you trust.
</details>

<details>
<summary>A model list loaded, but chat fails</summary>

A model list proves the address and key work, not that a model can answer. Use the test button, then a short hello. Common causes: the model ID is wrong (404), the key lacks access (401 or 403), or you hit a usage limit (429).
</details>

## Work networks: proxy and certificates

At startup Marginalia reads your proxy from the computer's network settings, plus your organization's certificates from the Mac keychain, the Windows certificate store, or the Linux certificate bundle. If a request fails with a certificate error, it reads them again and retries once.

If it still fails, open **Settings → Marginalia → Network and web search** and set:

- **Proxy:** the proxy address from your IT team. Automatic proxy (PAC) files are not supported; ask IT for the plain address.
- **Skip the proxy for:** internal addresses that should not go through the proxy.
- **Trust this computer's certificates** or **Extra certificate file:** for networks that inspect secure traffic.
- **Test an address:** checks one address with these settings.

## Web search

Choose a **Search service** under **Network and web search**: SearXNG (a search server you or your organization runs; no key), Brave Search, or Tavily (each with your own key). Reading a web page needs no search service. Built-in scholarly search works without any of these.

<details>
<summary>What a search sends</summary>

A search sends only the query, so it is allowed at every access level. Reading a page can carry text in the address, so it follows your access level: it asks first under **Ask me first** and is allowed under **Full access**.
</details>

## Transcription

Marginalia can turn recordings into text with a speech-to-text model. It is free in every plan and off until you choose a model.

1. Add the provider under **Settings → Marginalia → API providers**, if it is not there yet.
2. Open **Settings → Marginalia → Transcription**. Choose the provider and type the model name, for example `whisper-1`, `gpt-4o-transcribe`, or `whisper-large-v3`.
3. In chat, ask: "Transcribe Interviews/ana.m4a and save the transcript."

Recordings can be mp3, m4a, wav, webm, mp4, mpeg, ogg, or flac, up to 25 MB. Saved transcripts go to `Marginalia/Transcripts` and are marked as machine transcripts.

<details>
<summary>Which services work, and where the recording goes</summary>

Any service that accepts the OpenAI transcription format (`POST …/audio/transcriptions`) works: OpenAI, Azure OpenAI through a compatible gateway, Groq, and local Whisper servers such as faster-whisper-server or a whisper.cpp server. A hosted service receives the whole recording under its terms. A server on your computer or your network keeps it there.

For a longer recording, split it into parts under 25 MB or save it at a lower bit rate. Machine transcripts mishear names, numbers, accents, and overlapping speech; check quotes against the recording.
</details>

## Closed (air-gapped) networks

Marginalia can run fully offline with an internal model server:

- License keys are checked on your computer and never contact a server.
- The Free and Pro builds carry everything they need; nothing downloads on first start.
- Web search needs a search service. On a network with internet access through a proxy, Brave Search or Tavily works with your own key, using the certificates Marginalia finds. On a fully closed network, only an internal SearXNG server works, and it searches only what is on your network. Reading a page you have the address for needs no search service.
- Scholarly search, account connections, and image generation need services your network can reach. Transcription works with a Whisper server on your network.

Your IT team can lock settings for everyone; see [For IT and administrators](for-it-admins.md).
