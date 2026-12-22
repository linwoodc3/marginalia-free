import type { GitHubConnectionConfig } from '../types';

import { t } from '../i18n/t';
export interface GitHubUser {
  login: string;
  name: string | null;
}

export interface GitHubRepoSummary {
  fullName: string;
  private: boolean;
  updatedAt: string;
}

/**
 * github.com and GitHub Enterprise Server use different REST API roots —
 * the Server product mounts the same API under /api/v3 on the enterprise
 * hostname itself, rather than a separate api.* subdomain the way
 * github.com does.
 */
export function githubApiBase(host: string): string {
  const trimmed = host.trim().replace(/\/+$/, '');
  if (trimmed === '' || trimmed === 'github.com') return 'https://api.github.com';
  const withScheme = trimmed.startsWith('http://') || trimmed.startsWith('https://') ? trimmed : `https://${trimmed}`;
  return `${withScheme}/api/v3`;
}

async function githubFetch(config: GitHubConnectionConfig, path: string): Promise<Response> {
  return fetch(`${githubApiBase(config.host)}${path}`, {
    headers: {
      Authorization: `Bearer ${config.token}`,
      Accept: 'application/vnd.github+json',
    },
  });
}

/** Verifies the token by asking who it belongs to — the same "who am I" check GitHub's own docs use to validate a PAT. */
export async function fetchGitHubUser(config: GitHubConnectionConfig): Promise<GitHubUser> {
  const res = await githubFetch(config, '/user');
  if (!res.ok) {
    throw new Error(res.status === 401 ? t('Token rejected — check the token and host.') : t("GitHub returned {0}: {1}", res.status, await res.text()));
  }
  const body = (await res.json()) as { login: string; name: string | null };
  return { login: body.login, name: body.name };
}

/** First page only (up to `perPage`) — enough to prove the connection can see the user's repos, not a full picker yet. */
export async function fetchGitHubRepos(config: GitHubConnectionConfig, perPage = 10): Promise<GitHubRepoSummary[]> {
  const res = await githubFetch(config, `/user/repos?per_page=${perPage}&sort=updated`);
  if (!res.ok) throw new Error(t("GitHub returned {0}: {1}", res.status, await res.text()));
  const body = (await res.json()) as { full_name: string; private: boolean; updated_at: string }[];
  return body.map((r) => ({ fullName: r.full_name, private: r.private, updatedAt: r.updated_at }));
}
