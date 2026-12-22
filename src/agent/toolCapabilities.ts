import { createRequire } from 'module';
import path from 'path';
import { execFile } from 'child_process';
import { findExecutable } from './runtimeDetector';

export const CHECK_CAPABILITIES_TOOL = {
  name: 'check_capabilities',
  description: 'Check local program paths and package resolution before choosing a workflow. Optional missing tools are findings, not failed actions. Does not install software or access the network. FFmpeg presence alone does not prove codec/filter support. Run this before browser automation, media conversion or a batch job, then verify a small end-to-end sample.',
  annotations: { readOnlyHint: true },
  inputSchema: { type: 'object', additionalProperties: false, properties: {
    packages: { type: 'array', maxItems: 16, items: { type: 'string' }, description: 'Package imports to resolve from the working folder and Marginalia, e.g. playwright and playwright/test. Resolution is not an import or browser-launch test.' },
    inspectFfmpeg: { type: 'boolean', description: 'Inspect detected FFmpeg encoders, muxers and filters with bounded local read-only commands. Default false.' },
  } },
};

export async function checkToolCapabilities(workspace: string, packages: string[] = [], inspectFfmpeg = false, detect = findExecutable) {
  if (!Array.isArray(packages) || packages.length > 16 || packages.some(name => typeof name !== 'string' || !/^(?:@[a-z0-9_.-]+\/)?[a-z0-9_.-]+(?:\/[a-z0-9_.-]+)*$/i.test(name) || name.split('/').includes('..'))) throw Error('Provide up to 16 package import names, not file paths.');
  const executables = Object.fromEntries(['node', 'npm', 'npx', 'ffmpeg', 'ffprobe', 'swiftc', 'avconvert', 'python3', 'git'].map(name => [name, { path: detect(name), status: 'not_detected' }]));
  for (const item of Object.values(executables)) if (item.path) item.status = 'detected_not_verified';
  const imports = packages.map(name => ({ name, locations: [...new Set([path.resolve(workspace), path.dirname(path.resolve(process.argv[1] || process.cwd()))])].map(folder => {
    try { return { folder, resolved: createRequire(path.join(folder, 'package.json')).resolve(name), status: 'resolved_not_loaded' }; }
    catch { return { folder, resolved: null, status: 'not_resolved' }; }
  }) }));
  const ffmpeg: Record<string, unknown> = { status: 'not_checked', note: 'A bundled Playwright FFmpeg may omit H.264 encoding, filters or muxers. Check the exact binary; do not substitute another build’s capabilities.' };
  if (inspectFfmpeg && executables.ffmpeg.path) {
    const binary = executables.ffmpeg.path;
    ffmpeg.status = 'checked';
    for (const [key, flag] of [['encoders', '-encoders'], ['muxers', '-muxers'], ['filters', '-filters']]) {
      ffmpeg[key] = await new Promise(resolve => execFile(binary, ['-hide_banner', flag], { cwd: workspace, timeout: 5000, maxBuffer: 512 * 1024, windowsHide: true }, (error, stdout, stderr) => resolve({ status: error ? 'probe_failed' : 'checked', output: `${stdout}\n${stderr}`.slice(0, 100000), ...(error ? { reason: error.killed ? 'timed_out' : error.message } : {}) })));
    }
  }
  return { ok: true, platform: process.platform, workspace, timeoutUnit: 'milliseconds', executables, imports, ffmpeg, next: 'Use exact resolved paths. Verify the actual package import and browser launch in this working folder. Before a batch, create a short sample, reopen/decode it, and verify dimensions, frame rate and timing. Missing optional capabilities do not block unrelated work. No installation was performed.' };
}
