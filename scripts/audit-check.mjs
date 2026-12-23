// Fails on any high or critical npm advisory that scripts/audit-allowlist.json doesn't accept,
// or that it accepts past its review date. Moderate and low advisories are reported only.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const allow = JSON.parse(readFileSync(new URL('./audit-allowlist.json', import.meta.url), 'utf8')).accepted;
let raw;
// On Windows npm is npm[.]cmd, which Node runs only through a shell.
try { raw = execFileSync('npm', ['audit', '--json'], { encoding: 'utf8', maxBuffer: 64 << 20, shell: process.platform === 'win32' }); }
catch (error) { raw = error.stdout; } // npm audit exits non-zero when it finds anything
if (!raw) { console.error('npm audit did not run: no output.'); process.exit(1); }
const report = JSON.parse(raw);
if (!report.vulnerabilities || !report.metadata?.vulnerabilities) {
  console.error('npm audit did not return a vulnerability report:', report.error?.summary ?? report.error?.message ?? 'unknown error');
  process.exit(1);
}
const today = new Date().toISOString().slice(0, 10);
const problems = [];
const advisories = new Map();
for (const vuln of Object.values(report.vulnerabilities ?? {})) {
  for (const via of vuln.via ?? []) {
    if (typeof via !== 'object' || !['high', 'critical'].includes(via.severity)) continue;
    const id = String(via.url ?? '').split('/').pop();
    advisories.set(id, { id, name: via.name, severity: via.severity, title: via.title });
  }
}
for (const a of advisories.values()) {
  const ok = allow.find((x) => x.advisory === a.id && x.package === a.name);
  if (!ok) problems.push(`${a.severity}: ${a.name} ${a.id} (${a.title}) is not accepted in scripts/audit-allowlist.json`);
  else if (ok.review_by < today) problems.push(`${a.name} ${a.id} was accepted until ${ok.review_by}; review it again`);
  else console.log(`accepted until ${ok.review_by}: ${a.name} ${a.id}`);
}
const counts = report.metadata?.vulnerabilities ?? {};
console.log(`npm audit: ${counts.critical ?? 0} critical, ${counts.high ?? 0} high, ${counts.moderate ?? 0} moderate, ${counts.low ?? 0} low`);
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
