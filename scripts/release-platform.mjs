// A per-OS plugin ZIP may only carry runtime pieces built for that OS:
// the bundled Python and the video renderer's native npm packages.
const NATIVE_PACKAGE = /^(@remotion\/compositor-|@esbuild\/|@rspack\/binding-)((?:darwin|linux|win32|freebsd|openbsd|netbsd|sunos|aix|android|openharmony)-[a-z0-9]+)/;

export function nativePackagePlatform(name) {
  return name.match(NATIVE_PACKAGE)?.[2] ?? null;
}

// Returns readable problems; an empty list means the pieces match the target.
export function releasePlatformProblems(target, { pythonPlatform, nativePackages }) {
  const problems = [];
  if (pythonPlatform !== target) problems.push(`bundled Python is built for ${pythonPlatform ?? 'an unknown platform'}, not ${target}`);
  const foreign = nativePackages.filter((name) => { const p = nativePackagePlatform(name); return p && p !== target; });
  if (foreign.length) problems.push(`video renderer has packages for another platform: ${foreign.join(', ')}`);
  if (!nativePackages.some((name) => name.startsWith('@remotion/compositor-') && nativePackagePlatform(name) === target)) problems.push(`video renderer has no @remotion/compositor package for ${target}`);
  return problems;
}
