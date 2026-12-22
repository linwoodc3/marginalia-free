import { requestUrl } from 'obsidian';
import type { HttpRequest } from './githubDeviceFlow';

/**
 * Obsidian's own request function: uses the system proxy on Mac and Windows
 * and isn't subject to browser cross-site limits. Never throws on an error
 * status; callers read `status`.
 */
export const obsidianHttp: HttpRequest = async ({ url, method, headers, body }) => {
  const response = await requestUrl({ url, method, headers, ...(body !== undefined ? { body } : {}), throw: false });
  return { status: response.status, headers: response.headers ?? {}, text: response.text ?? '' };
};
