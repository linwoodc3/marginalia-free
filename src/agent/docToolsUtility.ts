import type { DocToolsRunner } from './docToolsRun';
import type { UtilityProcessApi } from './electronUtility';

/**
 * Runs doc-tools.cjs in an Electron utility process (Obsidian's own Node) for
 * Marginalia's window: previews, editors, Save as, research sources and host
 * reads. One short-lived process per command, so a damaged file can never
 * freeze or crash Obsidian, and nothing needs Node.js installed.
 */
export function utilityDocToolsRunner(api: UtilityProcessApi, timeoutMs = 300_000): DocToolsRunner {
  return (docToolsPath, command, args) => new Promise((resolve, reject) => {
    let settled = false;
    let stderr = '';
    const child = api.fork(docToolsPath, ['--parent-port'], { stdio: 'pipe', serviceName: 'Marginalia documents' });
    const finish = (error: Error | null, payload?: Record<string, unknown>): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { child.kill(); } catch { /* already stopped */ }
      if (error) reject(error);
      else resolve(payload ?? { ok: false, error: 'doc-tools returned nothing' });
    };
    const timer = setTimeout(() => finish(new Error(`Reading or writing the document took longer than ${Math.round(timeoutMs / 60000)} minutes and was stopped.`)), timeoutMs);
    child.stderr?.on('data', (chunk: Buffer | string) => { stderr = (stderr + String(chunk)).slice(-4000); });
    child.on('message', (message) => {
      // doc-tools says when it is listening; a message sent earlier would be lost.
      if ((message as { ready?: boolean } | null)?.ready === true) { child.postMessage({ command, args }); return; }
      finish(null, (message && typeof message === 'object' ? message : { ok: false, error: 'doc-tools returned an unreadable result' }) as Record<string, unknown>);
    });
    child.on('exit', (code) => finish(new Error(stderr.trim().split(/\r?\n/).pop() || `The document tools stopped before finishing (exit code ${code}).`)));
  });
}
