# Your own models, your own network

Marginalia works without an Anthropic or OpenAI account, on any edition (free, Pro, Team). This page explains what was built for people who use their own models, an organization network, or a closed (air-gapped) network, and why.

## How we decided: questions and answers

**Who uses Marginalia without Anthropic or OpenAI?**
Four groups: people whose organization buys AI through Azure or AWS; people outside the US who prefer a regional provider such as Mistral; people who run models on their own computer (Ollama, LM Studio, llama.cpp); and people on a closed network with an internal model server.

**What does each group need first?**
A way to connect their model. Azure OpenAI's v1 API, Amazon Bedrock's OpenAI-compatible endpoint and Mistral all accept the OpenAI chat format, so one preset each is enough. Local servers need no key.

**What stopped them before?**
Four things, found in the code:
1. The built-in engine refused plain HTTP to anything but this computer, so an internal model server at `http://gpu-box:8000` could not be used.
2. Settings required a key before connecting, even for Ollama.
3. Node (which the built-in engine and every tool use) ignores the computer's proxy and the organization's certificates. Behind a proxy, or a network that inspects secure traffic, requests failed with "certificate not trusted".
4. Web search existed only through Claude Code's and Codex's own tools.

**Can Marginalia find the proxy and certificates on its own?**
Yes, in most cases. At startup it reads the proxy from the environment, the Mac's network settings or Windows internet settings, and it reads the organization's certificates from the Mac keychains, the Windows certificate stores, or the Linux certificate bundle. It keeps only the certificates Node does not already have. If a request still fails with a certificate error, it reads the trust store again and retries once. The person does nothing.

**What can't it detect?**
Automatic proxy (PAC) files. Settings says so and asks for the proxy address instead.

**Is plain HTTP safe to allow?**
Only on the organization's own network, and only when the person turns it on. HTTPS is always used for the internet. Agents can never fetch pages on this computer or link-local addresses (169.254.x.x, where cloud metadata services answer), even with the setting on.

**Which web search?**
The person chooses one. SearXNG is a search server they or their organization runs; it needs no key and works on a closed network when it searches internal sources. Brave Search and Tavily are hosted, with the person's own key. Reading a page (web_fetch) needs no service.

**Does web search leak private text?**
A search sends only the query, like scholarly search, so it is allowed in every access level. Reading a page can carry text out in the address, so web_fetch follows the same rule as the runtimes' own web fetch: blocked in Read Only, asks first in Ask First and Vault, allowed with Full Computer.

## What was built

| Area | What it does | Where |
| --- | --- | --- |
| Network layer | Proxy (with sign-in), organization certificates, automatic retry, redirects checked one by one, size limits, private-network rules | `src/agent/network.ts` |
| Built-in engine | Model calls go through the network layer; HTTP to internal servers once allowed | `src/agent/builtinRuntime.ts` |
| Child programs | OpenCode, Claude Code, Codex, Python and the tool server get `HTTPS_PROXY`, `NO_PROXY`, `NODE_EXTRA_CA_CERTS`, `SSL_CERT_FILE`, `REQUESTS_CA_BUNDLE`, `CURL_CA_BUNDLE`; turning a setting off restores the person's own values | `src/main.ts` `publishNetworkConfig` |
| Web tools | `web_search` (SearXNG, Brave, Tavily) and `web_fetch` (readable text, final address, retrieval time), with sourcing guidance in the tool descriptions | `src/agent/webTools.ts` |
| Scholarly search | Now uses the network layer, so it works behind a proxy | `src/agent/scholarlySearch.ts` |
| Presets | Azure OpenAI, Amazon Bedrock, Mistral; Ollama, LM Studio, llama.cpp with no key | `src/providerPresets.ts` |
| Keyless connect | A key is optional for an address on this computer or an internal host | `src/settings.ts` |
| Settings | Network and web search: what was found, Detect again, proxy, certificates, certificate file, private network, Test an address, search service, Try a search | `src/settings.ts` |
| Secrets | The search key stays in `web-search.json` (private to agents); only its path reaches the tool server | `src/agent/protectedPaths.ts` |

## Checked

- `test/network.test.mjs` (15 tests): proxy parsing (Mac, Windows), proxy skipping, HTTP rules, certificate filtering, environment restore, redirects and decompression, plain HTTP through a proxy, HTTPS through a signed-in proxy tunnel with a certificate file, the automatic retry, web_fetch refusals, page text, and the three search services.
- `test/layoutAndPresets.test.mjs` (6 tests): full-window chat, split preview, moving an old sidebar chat, a guard that every preview path uses the shared placement, and presets with address matching.
- Full suite, type check, lint (0 errors) and build.

## Not checked yet

- Real Azure OpenAI and Amazon Bedrock accounts. The addresses and key types come from the providers' documentation as read on 2026-12-05; check which Bedrock models each Region offers through the OpenAI-compatible endpoint.
- Brave Search and Tavily request shapes against the live services. Tests use recorded shapes.
- Certificate detection on a real Windows computer and a real inspecting proxy.
- Whether Codex reads `SSL_CERT_FILE`. Claude Code and OpenCode read `NODE_EXTRA_CA_CERTS`.

## Not built (deferred)

- Google Vertex AI (needs Google sign-in tokens, not a key).
- Agent Client Protocol (ACP) runtimes, and Gemini CLI as a runtime.
- Running PAC proxy files.
- Child programs that start before the first certificate reading finishes get the standard variables only from the next start; the tool server and the built-in engine still retry on their own.
