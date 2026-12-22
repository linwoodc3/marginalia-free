# Your own models, work networks, and closed networks

**In short:** Marginalia works without an Anthropic or OpenAI account, in every plan. Add your service under **Settings → Marginalia → API providers**. Behind a work proxy, Marginalia usually finds the proxy and your organization's certificates on its own. If it does not, set them under **Network and web search**.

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
