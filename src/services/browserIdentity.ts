/**
 * The browser identity Obsidian itself presents (Electron's Chrome), built from Obsidian's own platform flags and the
 * runtime's versions. Page reading and search send it so sites see this computer's real browser, not an unnamed program.
 * It is built rather than read from `navigator`, which Obsidian's plugin review reserves for no one.
 */
export interface BrowserIdentityInput {
  isMacOS: boolean;
  isWin: boolean;
  obsidianVersion: string;
  chromeVersion?: string;
  electronVersion?: string;
}

export function browserUserAgent(input: BrowserIdentityInput): string | undefined {
  const { isMacOS, isWin, obsidianVersion, chromeVersion, electronVersion } = input;
  if (!chromeVersion || !electronVersion) return undefined;
  // Chrome freezes the system token, so these are what a real Obsidian sends.
  const system = isMacOS ? 'Macintosh; Intel Mac OS X 10_15_7' : isWin ? 'Windows NT 10.0; Win64; x64' : 'X11; Linux x86_64';
  return `Mozilla/5.0 (${system}) AppleWebKit/537.36 (KHTML, like Gecko) obsidian/${obsidianVersion} Chrome/${chromeVersion} Electron/${electronVersion} Safari/537.36`;
}
