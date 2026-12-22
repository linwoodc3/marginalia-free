import { PassThrough } from 'stream';

/**
 * Started by the tool host (toolHost.ts) in an Electron utility process:
 * `marginalia-tool-shim.cjs <server.cjs> [args...]`. A utility process has no
 * stdin, so this gives the stdio tool server one, fed by the host's messages
 * ({stdin: text} or {end: true}), then loads the server exactly as `node
 * <server.cjs>` would: process.argv[1] is the server's own path.
 */
interface ParentPort { on(event: 'message', listener: (e: { data: unknown }) => void): void; postMessage(message: unknown): void }

const port = (process as unknown as { parentPort?: ParentPort }).parentPort;
const script = process.argv[2];
if (!port || !script) {
  process.stderr.write('marginalia-tool-shim: must be started by Marginalia with a server script.\n');
  process.exit(2);
}

const stdin = new PassThrough();
// Servers read globalThis.__marginaliaStdin first (serverStdin()). Replacing process.stdin as
// well helps any other script, but Windows utility processes refuse it ("Cannot redefine
// property: stdin", seen live 2026-12-08, which stopped every tool server), so it is optional.
(globalThis as { __marginaliaStdin?: NodeJS.ReadableStream }).__marginaliaStdin = stdin;
try { Object.defineProperty(process, 'stdin', { configurable: true, enumerable: true, get: () => stdin }); } catch { /* Windows: servers use __marginaliaStdin */ }
port.on('message', (event) => {
  const data = event.data as { stdin?: string; end?: boolean } | null;
  if (typeof data?.stdin === 'string') stdin.write(data.stdin);
  else if (data?.end) stdin.end();
});

// Messages sent before this listener existed would be lost (seen live), so the host waits for this.
port.postMessage({ ready: true });

process.argv.splice(1, 1);
require(script);
