/** Dual-profile candidate selection. Does not modify working manifests or locks.
 * Proposals require npm peer resolution, complete-tree validation, audits and tests
 * before promotion. See VERSIONS.md and scripts/dependency-profile.mjs.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.join(__dirname, '..');
const packageJsonPath = path.join(rootDir, 'package.json');

export const exceptions = {
  marked: { minimum: '18.0.14', reason: 'GHSA-6v9c-7cg6-27q7; preserve the verified patched release.' },
  'pdfjs-dist': { minimum: '6.3.289', reason: '6.2.108 reproduced DOMMatrix text-extraction failure. Older alternatives require explicit functional revalidation.' },
};

export function cutoffDate(evaluation = new Date(), fixed) {
  const date = new Date(evaluation);
  if (!Number.isFinite(+date)) throw new Error('Invalid evaluation date');
  if (fixed !== undefined) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fixed)) throw new Error('Cutoff must be YYYY-MM-DD');
    const result = new Date(`${fixed}T23:59:59.999Z`);
    if (!Number.isFinite(+result) || result.toISOString().slice(0, 10) !== fixed || fixed > date.toISOString().slice(0, 10)) throw new Error('Invalid or future cutoff');
    return result;
  }
  const day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() - 6);
  const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(day, lastDay));
  date.setUTCHours(23, 59, 59, 999);
  return date;
}

function parseArgs(argv) {
  const out = { dryRun: argv.includes('--dry-run') || !argv.includes('--write'), overrides: new Map(), packages: [], profile: 'current' };
  for (const arg of argv) {
    if (arg === '--dry-run' || arg === '--write') continue;
    if (arg === '--upgrade') { out.upgrade = true; continue; }
    const option = arg.match(/^--(profile|cutoff|date)=(.+)$/);
    if (option) { out[option[1]] = option[2]; continue; }
    const override = arg.match(/^--override=([^=]+)=([^=]+)=(.+)$/);
    if (override) { out.overrides.set(override[1], { version: override[2], reason: override[3] }); continue; }
    if (arg.startsWith('--')) throw new Error(`Unknown or malformed option: ${arg}`);
    if (!/^(?:@[a-z0-9_.-]+\/)?[a-z0-9_.-]+$/i.test(arg)) throw new Error('Invalid package name');
    out.packages.push(arg);
  }
  if (!['current', 'mirror'].includes(out.profile)) throw new Error('Profile must be current or mirror');
  return out;
}

/** Real semver parse, not a regex-lite — pre-release/build metadata matter for "never choose a pre-release." */
function parseSemver(version) {
  const m = version.match(/^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+([0-9A-Za-z.-]+))?$/);
  if (!m) return null;
  return { major: Number(m[1]), minor: Number(m[2]), patch: Number(m[3]), prerelease: m[4] ?? null, raw: version };
}

export function isStable(version) {
  const parsed = parseSemver(version);
  return parsed !== null && parsed.prerelease === null;
}

function compareSemver(a, b) {
  if (a.major !== b.major) return a.major - b.major;
  if (a.minor !== b.minor) return a.minor - b.minor;
  return a.patch - b.patch;
}

async function fetchRegistryData(pkg, registry) {
  const base = new URL(registry.endsWith('/') ? registry : registry + '/');
  const response = await fetch(new URL(encodeURIComponent(pkg), base), { redirect:'error' });
  if (!response.ok) throw new Error(`Registry unavailable for ${pkg}: ${response.status}`);
  return response.json();
}

/**
 * Core decision function — pure, given registry data and "now", so it's
 * directly unit-testable against fixture data (see test/versionPolicy.test.mjs)
 * without hitting the real npm registry for every policy-branch case.
 */
export function decideVersion(pkg, { time }, now, options = {}) {
  const profile = options.profile ?? 'current';
  if (!['current', 'mirror'].includes(profile)) return { pkg, error: 'Unknown profile' };
  const evaluation = new Date(now);
  if (!Number.isFinite(+evaluation)) return {pkg,error:'Invalid evaluation date'};
  const cutoff = profile === 'mirror' ? cutoffDate(evaluation, options.cutoff) : evaluation;
  const current = parseSemver(options.current ?? '');
  const floor = parseSemver(exceptions[pkg]?.minimum ?? '');
  const stable = Object.keys(time ?? {}).filter(isStable).map(v => ({ ...parseSemver(v), published: new Date(time[v]) }))
    .filter(v => Number.isFinite(+v.published) && v.published <= cutoff).sort(compareSemver);
  const candidates = stable.filter(v => (!options.compatibleVersions || options.compatibleVersions.includes(v.raw)) &&
    (!current || options.compatibleVersions || v.major === current.major) &&
    (!floor || compareSemver(v, floor) >= 0) && !(options.unsafeVersions ?? []).includes(v.raw));
  let chosen = candidates.at(-1);
  if (profile === 'current' && !options.upgrade && current) chosen = candidates.find(v => v.raw === current.raw) ?? chosen;
  if (options.version) {
    if (!options.reason?.trim()) return { pkg, error: 'An override requires a reason' };
    chosen = candidates.find(v => v.raw === options.version);
  }
  if (!chosen) return { pkg, error: `No eligible compatible ${profile} release by ${cutoff.toISOString()}. ${exceptions[pkg]?.reason ?? ''}`.trim() };
  return { pkg, chosen: chosen.raw, suggested: candidates.at(-1).raw, profile, cutoff: cutoff.toISOString(),
    rule: options.version ? `override: ${options.reason}` : profile === 'current' && current?.raw === chosen.raw ? 'Preserve working pin; upgrades require validation.' : 'Newest eligible stable compatible candidate; audit and tests required.',
    maintenanceRisk: evaluation - stable.at(-1).published > 730 * 86400000,
    security: 'Requires complete-tree audit; release age is not security approval.' };
}

function currentDependencyVersions() {
  const pkgJson = JSON.parse(readFileSync(packageJsonPath, 'utf8'));
  const lock = JSON.parse(readFileSync(path.join(rootDir, 'package-lock.json'), 'utf8'));
  return Object.fromEntries(Object.entries({ ...pkgJson.dependencies, ...pkgJson.devDependencies }).map(([name,range]) => [name,range.startsWith('file:') ? range : lock.packages[`node_modules/${name}`]?.version ?? range]));
}

function stripCaret(v) {
  return v.replace(/^[\^~]/, '');
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const dependencies = currentDependencyVersions();
  const registry = args.profile === 'mirror' ? process.env.MARGINALIA_NPM_MIRROR : 'https://registry.npmjs.org/';
  if (!registry) throw new Error('Mirror npm endpoint not configured; no public fallback.');
  if (args.profile === 'mirror' && (new URL(registry).protocol !== 'https:' || new URL(registry).hostname === 'registry.npmjs.org')) throw new Error('Mirror requires its own HTTPS registry; no public substitution.');
  const targets = args.packages.length ? args.packages : Object.keys(dependencies).filter(n => !dependencies[n].startsWith('file:'));
  const results = await Promise.all(targets.map(async pkg => {
    try { return decideVersion(pkg, await fetchRegistryData(pkg, registry), args.date ? new Date(args.date) : new Date(), {
      profile: args.profile, cutoff: args.cutoff, current: stripCaret(dependencies[pkg] ?? ''),
      upgrade: args.upgrade, ...args.overrides.get(pkg),
    }); } catch (err) { return { pkg, error: err.message }; }
  }));
  console.log(JSON.stringify(results, null, 2));
  if (results.some(r => r.error)) process.exitCode = 1;
  if (!args.dryRun) {
    if (results.some(r => r.error)) throw new Error('Unresolved packages; no proposal written.');
    const dir = path.join(rootDir, 'dependency-profiles', args.profile);
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, 'proposals.json'), JSON.stringify({ evaluatedAt: new Date().toISOString(), results }, null, 2) + '\n');
    console.log('Proposal only: working manifests and locks unchanged. Resolve and validate in an isolated workspace before promotion.');
  }
}

// Only run as a CLI when executed directly — test/versionPolicy.test.mjs
// imports decideVersion() from this same file, and importing it must not
// also fire off live `npm view` registry calls as a side effect.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
