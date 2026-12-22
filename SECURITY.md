# Security

Please report security problems privately: on GitHub, open this repository's **Security** tab and choose **Report a vulnerability**. Do not open a public issue.

Include what you found, how to reproduce it, and which Marginalia and Obsidian versions you used. You should hear back within 7 days.

## What Marginalia protects

- Passwords, API keys, app passwords and sign-in tokens are stored in the plugin's settings on your computer. Agents cannot read those files (`src/agent/protectedPaths.ts`), and secrets are passed to tools only as file paths, never in prompts or tool arguments.
- Browser sign-ins use PKCE and return only to `127.0.0.1` on this computer.
- Access levels decide whether the AI may read, write in the vault or must ask first. Folders outside the vault are reachable only after you approve them.
- Marginalia sends no telemetry, never installs or updates itself, and downloads no code in the background.
