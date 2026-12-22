/**
 * Minimal ambient types for the subset of Electron's `shell` module used to
 * reveal/open a tool-call's file path (see view.ts showPathMenu). `electron`
 * is external at bundle time (esbuild.config.mjs) and resolved at runtime
 * via Obsidian's own Electron process — this is only for tsc, not a real
 * dependency; not pulling in the full @electron/... types package for two
 * functions.
 */
declare module 'electron' {
  export const shell: {
    showItemInFolder(fullPath: string): void;
    openPath(path: string): Promise<string>;
    /** Opens a URL in the user's default system browser — used for bare "https://..." links found in agent responses (see view.ts linkifyExternalUrls). */
    openExternal(url: string): Promise<void>;
  };
  /**
   * Current (post Electron-32) API for resolving a real filesystem path
   * from a renderer-side `File` object — `File.path` was removed for
   * security reasons and replaced by this. Used for drag-drop/file-picker
   * attachments (see agent/attachments.ts) so a picked/dropped file can be
   * handed to OpenCode's `-f` flag without copying its bytes.
   */
  export const webUtils: {
    getPathForFile(file: File): string;
  };
  /**
   * Obsidian exposes @electron/remote here; absent on builds that drop it,
   * so callers must handle undefined. Used for the native folder picker
   * (settings.ts browseForFolder), which — unlike a webkitdirectory input —
   * can pick an empty folder and doesn't enumerate every file inside.
   */
  export const remote: {
    BrowserWindow?: new (options: { show: boolean; width: number; height: number; backgroundColor: string; webPreferences: { sandbox: boolean; nodeIntegration: boolean; contextIsolation: boolean; offscreen: boolean; backgroundThrottling: boolean; partition: string } }) => {
      loadURL(url: string): Promise<void>;
      setContentSize(width: number, height: number): void;
      destroy(): void;
      webContents: {
        on(event: 'will-navigate', handler: (event: { preventDefault(): void }) => void): void;
        session: { on(event: 'will-download', handler: (event: { preventDefault(): void }) => void): void };
        setWindowOpenHandler(handler: () => { action: 'deny' }): void;
        executeJavaScript(code: string): Promise<unknown>;
        capturePage(rect: { x: number; y: number; width: number; height: number }, options?: { stayHidden: boolean }): Promise<{ isEmpty(): boolean; toDataURL(): string }>;
      };
    };
    dialog: {
      showOpenDialog(options: { title?: string; defaultPath?: string; properties: string[]; filters?: { name: string; extensions: string[] }[] }): Promise<{ canceled: boolean; filePaths: string[] }>;
      showSaveDialog(options: { title?: string; defaultPath?: string; filters?: { name: string; extensions: string[] }[] }): Promise<{ canceled: boolean; filePath?: string }>;
    };
  } | undefined;
}
