/** Convert a pip --dry-run --ignore-installed --report resolution into hashed wheel locks.
 * The pip resolver supplies dependency/marker compatibility; this script verifies
 * release metadata, sources and hashes. Never resolves or substitutes packages.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { profileSettings, sourceFetch, validatePythonLock } from './dependency-profile.mjs';
const options = Object.fromEntries(process.argv.slice(2).map(a => { const i=a.indexOf('='); if(i<0) throw new Error('Use --option=value'); return [a.slice(2,i),a.slice(i+1)]; }));
if (!options.report || !options.platform || !options.out) throw new Error('--report, --platform and a candidate --out directory are required');
const settings = profileSettings(options.profile ?? 'current', { cutoff:options.cutoff });
const report = JSON.parse(readFileSync(options.report,'utf8'));
const supplied = options.metadata ? JSON.parse(readFileSync(options.metadata,'utf8')) : {};
const wheels=[], vulnerabilities=[];
for (const item of report.install) {
  const name=item.metadata.name, version=item.metadata.version;
  const url=item.download_info.url, file=decodeURIComponent(new URL(url).pathname.split('/').pop());
  const hash=item.download_info.archive_info.hashes.sha256;
  if (!file.endsWith('.whl') || !/^[a-f0-9]{64}$/.test(hash)) throw new Error(`${name}: wheel and strong hash required`);
  const data = supplied[`${name}==${version}`] ?? (settings.profile === 'current' ? await (await sourceFetch(`https://pypi.org/pypi/${encodeURIComponent(name)}/${encodeURIComponent(version)}/json`,['https://pypi.org'])).json() : null);
  if (!data) throw new Error(`${name}: mirror publication/advisory metadata not supplied; no public fallback`);
  const entry=data.urls?.find(f=>f.filename===file);
  if (!entry || entry.digests?.sha256 !== hash || entry.url !== url) throw new Error(`${name}: source/hash differs from release metadata`);
  if (!Array.isArray(data.vulnerabilities)) throw new Error(`${name}: advisory coverage unknown`);
  for (const advisory of data.vulnerabilities.filter(v=>!v.withdrawn)) vulnerabilities.push({name,version,...advisory});
  wheels.push({ name,version,file,url,sha256:hash,publishedAt:entry.upload_time_iso_8601 });
}
const requirements = '# Complete pip-resolved wheel closure; never add index directives.\n'+wheels.map(w=>`${w.name}==${w.version} --hash=sha256:${w.sha256}`).sort().join('\n')+'\n';
const errors=validatePythonLock(requirements,wheels,settings);
if(errors.length) throw new Error(errors.join('\n'));
const out=path.resolve(options.out);
const outputs = {[`requirements-${options.platform}.lock.txt`]:requirements,[`wheels-${options.platform}.json`]:JSON.stringify(wheels,null,2)+'\n',[`audit-${options.platform}.json`]:JSON.stringify({source:settings.profile==='current'?'PyPI per-version advisory metadata':'Supplied mirror release/advisory metadata',evaluatedAt:new Date().toISOString(),vulnerabilities},null,2)+'\n'};
for(const [name,text] of Object.entries(outputs)) {
  const dest=path.join(out,name);
  if(existsSync(dest)&&readFileSync(dest,'utf8')!==text) throw new Error(`Candidate already exists: ${dest}; use a fresh output directory`);
}
mkdirSync(out,{recursive:true});
for (const [name,text] of Object.entries(outputs)) { const dest=path.join(out,name); if(!existsSync(dest)) writeFileSync(dest,text); }
console.log(`Locked ${wheels.length} wheels; ${vulnerabilities.length} known advisories. This does not establish runtime/build compatibility.`);
if(vulnerabilities.length) process.exitCode=1;
