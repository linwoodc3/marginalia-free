/** Isolated, fail-closed dependency profiles; no manifest/lock swapping in the working tree. */
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { cutoffDate, decideVersion, exceptions, isStable } from './version-policy.mjs';

export const repo = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const json = file => JSON.parse(readFileSync(file, 'utf8'));
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const exact = v => /^\d+\.\d+\.\d+(?:-[\w.-]+)?$/.test(v);
const publicHosts = new Set(['registry.npmjs.org', 'pypi.org', 'files.pythonhosted.org', 'github.com', 'raw.githubusercontent.com', 'nodejs.org']);

export function profileSettings(profile, { now = new Date(), cutoff, npmMirror, pythonMirror, assetMirror } = {}) {
  if (!['current', 'mirror'].includes(profile)) throw new Error('Profile must be current or mirror');
  const sources = profile === 'current' ? {
    npm: 'https://registry.npmjs.org/', python: 'https://pypi.org/simple/', assets: null,
  } : { npm: npmMirror ?? process.env.MARGINALIA_NPM_MIRROR,
    python: pythonMirror ?? process.env.MARGINALIA_PYTHON_MIRROR,
    assets: assetMirror ?? process.env.MARGINALIA_ASSET_MIRROR };
  if (profile === 'mirror') {
    for (const [kind, value] of Object.entries(sources)) {
      if (!value) throw new Error(`Mirror ${kind} endpoint not configured; no public fallback`);
      const url = new URL(value);
      if (url.protocol !== 'https:' || url.username || url.password || publicHosts.has(url.hostname)) throw new Error(`Mirror ${kind} requires an explicit private HTTPS endpoint without embedded credentials`);
    }
  }
  return { profile, evaluatedAt: new Date(now).toISOString(), cutoff: profile === 'mirror' ? cutoffDate(now, cutoff).toISOString() : null, sources };
}

export function assertProfileReady(marker) {
  if (marker?.status && marker.status!=='ready') throw new Error('Dependency profile preparation is incomplete; do not build or substitute another profile');
}

export function lockedSettings(name, config, options = {}) {
  const fixed = config.cutoff?.slice(0,10);
  if (name==='mirror' && !fixed) throw new Error('Mirror profile has no locked cutoff; resolve it first');
  if (fixed && options.cutoff && fixed!==options.cutoff) throw new Error('Cannot change an installed profile cutoff; resolve a new candidate');
  return profileSettings(name,{...options,cutoff:fixed??options.cutoff});
}

export function verifyIntegrity(bytes, integrity) {
  const match = /^(sha256|sha384|sha512)-([A-Za-z0-9+/=]+)$/.exec(integrity ?? '');
  if (!match || createHash(match[1]).update(bytes).digest('base64') !== match[2]) throw new Error('Missing or mismatched strong integrity hash');
}

export async function sourceFetch(url, allowedOrigins, fetcher = fetch) {
  for (let n = 0; n < 6; n++) {
    const target = new URL(url);
    if (target.protocol !== 'https:' || !allowedOrigins.includes(target.origin) || target.username || target.password) throw new Error(`Disallowed dependency source: ${target.origin}`);
    const response = await fetcher(target.href, { redirect: 'manual' });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) throw new Error('Redirect without a location');
      url = new URL(location, target).href;
      continue;
    }
    if (!response.ok) throw new Error(`Dependency unavailable (${response.status}): ${target.pathname}`);
    return response;
  }
  throw new Error('Too many dependency redirects');
}

export function validateLock(manifest, lock, settings, metadata = {}, assets = []) {
  const errors = [];
  if (lock.lockfileVersion !== 3 || !lock.packages?.['']) errors.push('npm lockfile v3 required');
  for (const field of ['dependencies', 'devDependencies']) for (const [name, version] of Object.entries(manifest[field] ?? {})) {
    if (!exact(version) && !version.startsWith('file:')) errors.push(`${name}: direct dependency is not exactly pinned`);
    if (lock.packages?.['']?.[field]?.[name] !== version) errors.push(`${name}: manifest/lock mismatch`);
  }
  for (const [location, p] of Object.entries(lock.packages ?? {})) {
    if (!location) continue;
    const name = p.name ?? location.split('node_modules/').at(-1);
    if (p.link || !exact(p.version)) errors.push(`${location}: non-exact or linked dependency`);
    if (!/^(sha256|sha384|sha512)-[A-Za-z0-9+/=]+$/.test(p.integrity ?? '')) errors.push(`${location}: strong integrity missing`);
    const restriction = exceptions[name];
    if (restriction && compareVersions(p.version, restriction.minimum) < 0) errors.push(`${name}@${p.version}: ${restriction.reason}`);
    if (p.resolved?.startsWith('file:')) {
      const artifact = assets.find(a => a.path === p.resolved.slice(5));
      if (!artifact) errors.push(`${name}: local artifact absent from asset lock`);
      if (settings.profile === 'mirror' && (!artifact?.publishedAt || Date.parse(artifact.publishedAt) > Date.parse(settings.cutoff))) errors.push(`${name}: vendored artifact cutoff provenance missing or too recent`);
    } else {
      let origin;
      try { origin = new URL(p.resolved).origin; } catch { errors.push(`${location}: resolved source missing`); }
      if (origin && origin !== new URL(settings.sources.npm).origin) errors.push(`${location}: public or cross-profile resolved source`);
      const info = metadata[name];
      if (settings.profile === 'mirror') {
        const publication = info?.time?.[p.version];
        if (!publication || !Number.isFinite(Date.parse(publication)) || Date.parse(publication) > Date.parse(settings.cutoff)) errors.push(`${name}@${p.version}: missing or ineligible publication date (includes optional/native/transitive packages)`);
        const dist = info?.versions?.[p.version]?.dist;
        if (!dist || dist.integrity !== p.integrity || dist.tarball !== p.resolved) errors.push(`${name}@${p.version}: mirror artifact metadata/integrity mismatch`);
      }
    }
  }
  const version = name => lock.packages?.[`node_modules/${name}`]?.version;
  if (version('react') !== version('react-dom')) errors.push('React/React DOM versions must match');
  const remotion = Object.entries(lock.packages ?? {}).filter(([k]) => /^node_modules\/(?:remotion$|@remotion\/)/.test(k)).map(([,p]) => p.version);
  if (new Set(remotion).size > 1) errors.push('Remotion/Player/renderer/native package versions must match');
  return errors;
}
function compareVersions(a, b) {
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
}

export function validateAssets(assets, settings, base) {
  const errors = [];
  for (const a of assets) {
    if (settings.profile === 'mirror' && a.url && new URL(a.url).origin !== new URL(settings.sources.assets).origin) errors.push(`${a.id ?? a.path}: asset source is not the mirror`);
    if (!/^[0-9a-f]{64}$/.test(a.sha256 ?? '')) errors.push(`${a.id ?? a.path}: SHA256 missing`);
    if (settings.profile === 'mirror' && (!a.publishedAt || !Number.isFinite(Date.parse(a.publishedAt)) || Date.parse(a.publishedAt) > Date.parse(settings.cutoff))) errors.push(`${a.id ?? a.path}: publication/availability cutoff not established`);
    if (a.path) {
      const file = path.resolve(base, a.path);
      if (!file.startsWith(path.resolve(base) + path.sep) || !existsSync(file) || sha(readFileSync(file)) !== a.sha256) errors.push(`${a.path}: vendored bytes do not match asset lock`);
    }
  }
  return errors;
}

export function validatePythonLock(requirements, wheels, settings) {
  const errors = [], pins = new Map();
  for (const line of requirements.split(/\r?\n/).filter(l => l.trim() && !l.startsWith('#'))) {
    const m = /^([A-Za-z0-9_.-]+)==([^\s]+) --hash=sha256:([a-f0-9]{64})$/.exec(line);
    if (!m) { errors.push('Python lock requires exact pins and SHA256 on every line; index options/URLs are forbidden'); continue; }
    pins.set(m[1].toLowerCase().replace(/[-_.]+/g,'-'), { version:m[2],hash:m[3] });
  }
  for (const w of wheels) {
    const key = w.name.toLowerCase().replace(/[-_.]+/g,'-');
    const pin = pins.get(key);
    if (!pin || pin.version !== w.version || pin.hash !== w.sha256 || !w.file?.endsWith('.whl')) errors.push(`${w.name}: wheel/pin/hash mismatch`);
    if (settings.profile === 'mirror') {
      if (!w.publishedAt || !Number.isFinite(Date.parse(w.publishedAt)) || Date.parse(w.publishedAt) > Date.parse(settings.cutoff)) errors.push(`${w.name}: wheel published after cutoff or date unknown`);
      try { if (new URL(w.url).origin !== new URL(settings.sources.python).origin) errors.push(`${w.name}: wheel source is not the mirror`); } catch { errors.push(`${w.name}: invalid wheel source`); }
    }
    pins.delete(key);
  }
  if (pins.size || !wheels.length) errors.push('Complete Python wheel closure is missing');
  return errors;
}

export function validateCoverage(assets, requiredPaths, pins, platform, nodeVersion) {
  const errors = [];
  for (const required of requiredPaths) if (!assets.some(a=>a.path===required)) errors.push(`${required}: missing build-asset coverage`);
  const nodePlatform = platform.replace(/^win32-/,'win-');
  if (!assets.some(a=>a.id?.startsWith('node-')&&a.version===nodeVersion&&a.file?.includes('-'+nodePlatform+'.'))) errors.push('Pinned Node runtime artifact is missing');
  for (const [target,build] of Object.entries(pins.builds)) if (!assets.some(a=>a.id===`python-${target}`&&a.sha256===build.sha256&&a.version===pins.python)) errors.push(`Python runtime asset missing: ${target}`);
  for(const [name,spec] of Object.entries(pins.nltkData).filter(([k])=>!k.startsWith('$'))) if(!assets.some(a=>a.id===`nltk-${name}`&&a.sha256===spec.sha256)) errors.push(`NLTK asset missing: ${name}`);
  if (!assets.some(a=>a.id===`movie-browser-${platform}`&&a.path)) errors.push('Pinned profile movie browser is missing');
  return errors;
}

export function isolatedEnv(settings, cache) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(npm_config_|pip_|python|conda_|virtual_env)/i.test(k)));
  return { ...env, NPM_CONFIG_USERCONFIG: path.join(cache, 'empty.npmrc'), NPM_CONFIG_GLOBALCONFIG: path.join(cache, 'global.npmrc'),
    NPM_CONFIG_REGISTRY: settings.sources.npm, NPM_CONFIG_CACHE: cache, NPM_CONFIG_AUDIT: 'false', NPM_CONFIG_FUND: 'false',
    PIP_CONFIG_FILE: process.platform === 'win32' ? 'NUL' : '/dev/null', PIP_NO_INDEX: '1',
    MARGINALIA_DEPENDENCY_PROFILE: settings.profile };
}

function run(command, args, options) {
  const result = spawnSync(command, args, { stdio: 'inherit', ...options });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} failed (${result.status})`);
}
export function loadProfile(name, base = repo) {
  if (!['current','mirror'].includes(name)) throw new Error('Unknown dependency profile');
  const directory = path.join(base, 'dependency-profiles', name);
  const config = json(path.join(directory, 'profile.json'));
  if (config.name !== name) throw new Error('Cross-profile configuration');
  return { directory, config };
}

export async function prepareProfile(name, out, options = {}) {
  const { directory, config } = loadProfile(name, options.repo ?? repo);
  if (config.status === 'blocked') throw new Error(`Profile unresolved: ${config.blockers.join('; ')}`);
  const settings = lockedSettings(name, config, options);
  if (config.node !== process.version) throw new Error(`Run with pinned Node ${config.node}; found ${process.version}`);
  const npmVersion = spawnSync(process.platform==='win32'?'npm.cmd':'npm',['--version'],{encoding:'utf8',shell:process.platform==='win32'});
  if(npmVersion.status!==0||npmVersion.stdout.trim()!==config.npm) throw new Error(`Run with pinned npm ${config.npm}`);
  const cutoff = settings.cutoff;
  if (name === 'mirror' && config.cutoff !== cutoff) throw new Error('Mirror lock cutoff differs; resolve a new candidate, never reuse Current');
  if (existsSync(out)) throw new Error('Output must be new; working installs are never overwritten');
  const base = options.repo ?? repo;
  if (path.resolve(out).startsWith(path.resolve(base) + path.sep)) throw new Error('Use a workspace outside the source repository');
  const assets = json(path.join(directory, 'assets.lock.json'));
  const errors = validateAssets(assets, settings, base);
  if (name==='mirror') errors.push(...validateCoverage(assets,json(path.join(loadProfile('current').directory,'assets.lock.json')).filter(a=>a.path).map(a=>a.path),json(path.join(directory,'runtime/python-standalone.json')),`${process.platform}-${process.arch}`,config.node));
  const trees = [];
  for (const folder of ['.', 'video-toolkit']) {
    const manifest = json(path.join(directory, folder, 'package.json'));
    const lock = json(path.join(directory, folder, 'package-lock.json'));
    const metadata = {};
    if (name === 'mirror') {
      for (const [key,p] of Object.entries(lock.packages)) if (key && !p.resolved?.startsWith('file:')) {
        const pkg = p.name ?? key.split('node_modules/').at(-1);
        if (!metadata[pkg]) metadata[pkg] = await (await sourceFetch(new URL(encodeURIComponent(pkg), settings.sources.npm.endsWith('/') ? settings.sources.npm : settings.sources.npm + '/').href, [new URL(settings.sources.npm).origin])).json();
      }
    }
    errors.push(...validateLock(manifest, lock, settings, metadata, assets));
    trees.push({ folder, manifest, lock });
  }
  const main = trees[0].manifest, toolkit = trees[1].manifest;
  for (const pkg of ['react','react-dom','remotion']) if ((main.dependencies?.[pkg] ?? main.devDependencies?.[pkg]) !== toolkit.dependencies[pkg]) errors.push(`${pkg}: app/toolkit mismatch`);
  if (errors.length) throw new Error(errors.join('\n'));
  mkdirSync(out,{recursive:true});
  writeFileSync(path.join(out,'DEPENDENCY_PROFILE.json'),JSON.stringify({...settings,status:'preparing',configuration:config,assets},null,2)+'\n');
  cpSync(base, out, { recursive: true, filter: src => !path.relative(base, src).split(path.sep).some(p => ['node_modules','.git','.marginalia-python','tmp-artifacts'].includes(p)) && !['.npmrc'].includes(path.basename(src)) && path.relative(base,src)!=='DEPENDENCY_PROFILE.json' });
  mkdirSync(path.join(out, '.profile-npm-cache'), { recursive: true });
  const env = isolatedEnv(settings, path.join(out, '.profile-npm-cache'));
  writeFileSync(env.NPM_CONFIG_USERCONFIG, ''); writeFileSync(env.NPM_CONFIG_GLOBALCONFIG, '');
  for (const { folder, manifest, lock } of trees) {
    const working = path.resolve(out, folder);
    const downloads = path.join(working, '.profile-tarballs'); mkdirSync(downloads, { recursive: true });
    if (name === 'mirror') for (const [key,p] of Object.entries(lock.packages)) {
      if (!key || p.resolved.startsWith('file:')) continue;
      const bytes = Buffer.from(await (await sourceFetch(p.resolved, [new URL(settings.sources.npm).origin])).arrayBuffer());
      verifyIntegrity(bytes, p.integrity);
      const filename = sha(bytes) + '.tgz'; writeFileSync(path.join(downloads, filename), bytes);
      p.resolved = `file:.profile-tarballs/${filename}`;
    }
    writeFileSync(path.join(working, 'package.json'), JSON.stringify(manifest,null,2) + '\n');
    writeFileSync(path.join(working, 'package-lock.json'), JSON.stringify(lock,null,2) + '\n');
    run(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['ci', '--strict-peer-deps', '--ignore-scripts', '--audit=false', '--fund=false', ...(name === 'mirror' ? ['--offline'] : [] )], { cwd: working, env, shell: process.platform === 'win32' });
  }
  // Copy selected Python inputs before marking preparation complete.
  cpSync(path.join(directory, 'runtime'), path.join(out, 'runtime'), { recursive: true });
  writeFileSync(path.join(out, 'DEPENDENCY_PROFILE.json'), JSON.stringify({ ...settings, status:'ready', security: 'unverified; audit required', configuration: config, assets },null,2) + '\n');
  console.log(`Prepared ${name} workspace: ${out}. Installation is not security/build approval.`);
}

export function alignSynchronized(manifests, metadata, settings, upgrade = false) {
  for (const family of [['react','react-dom'],['remotion','@remotion/player','@remotion/bundler','@remotion/renderer']]) {
    const entries = manifests.flatMap(m => ['dependencies','devDependencies'].flatMap(field => Object.keys(m[field]??{}).filter(pkg=>family.includes(pkg)).map(pkg=>({m,field,pkg}))));
    if (!entries.length) continue;
    const names = [...new Set(entries.map(e=>e.pkg))];
    const first = entries[0], baseline=first.m[first.field][first.pkg];
    const cutoff = new Date(settings.cutoff??settings.evaluatedAt);
    const eligible = name => Object.keys(metadata[name]?.time??{}).filter(v=>isStable(v)&&v.split('.')[0]===baseline.split('.')[0]&&Number.isFinite(Date.parse(metadata[name].time[v]))&&Date.parse(metadata[name].time[v])<=+cutoff);
    const common=eligible(names[0]).filter(v=>names.every(n=>eligible(n).includes(v)));
    const result=decideVersion(first.pkg,metadata[first.pkg],new Date(settings.evaluatedAt),{profile:settings.profile,current:baseline,compatibleVersions:common,cutoff:settings.cutoff?.slice(0,10),upgrade});
    if(result.error) throw new Error(`No eligible synchronized ${names.join('/')} family: ${result.error}`);
    for(const e of entries) e.m[e.field][e.pkg]=result.chosen;
  }
}

/** npm owns peer/engine/tree resolution. Candidates are isolated and never promoted here. */
export async function resolveProfile(name, out, options = {}) {
  const settings = profileSettings(name, options);
  if (existsSync(out)) throw new Error('Candidate output must be new');
  if (name === 'mirror' && (!options.assets || !options.runtime)) throw new Error('Mirror requires its own --assets inventory and --runtime directory with hash-locked wheels/interpreter; Current inputs are never substituted');
  const seed = loadProfile('current');
  const assets = json(options.assets ?? path.join(seed.directory,'assets.lock.json'));
  const errors = validateAssets(assets,settings,repo);
  if(name==='mirror') errors.push(...validateCoverage(assets,json(path.join(seed.directory,'assets.lock.json')).filter(a=>a.path).map(a=>a.path),json(path.join(options.runtime,'python-standalone.json')),`${process.platform}-${process.arch}`,process.version));
  if (errors.length) throw new Error(errors.join('\n'));
  const temp = mkdtempSync(path.join(os.tmpdir(),'marginalia-profile-resolution-'));
  const env = isolatedEnv(settings,path.join(temp,'cache')); mkdirSync(env.NPM_CONFIG_CACHE);
  writeFileSync(env.NPM_CONFIG_USERCONFIG,'');writeFileSync(env.NPM_CONFIG_GLOBALCONFIG,'');
  const metadata = {};
  try {
    const manifests = ['.','video-toolkit'].map(folder=>json(path.join(seed.directory,folder,'package.json')));
    for (const manifest of manifests) {
      for (const field of ['dependencies','devDependencies']) for (const [pkg,pin] of Object.entries(manifest[field] ?? {})) {
        if (pin.startsWith('file:')) continue;
        if (!metadata[pkg]) metadata[pkg]=await (await sourceFetch(new URL(encodeURIComponent(pkg),settings.sources.npm.endsWith('/') ? settings.sources.npm : settings.sources.npm+'/').href,[new URL(settings.sources.npm).origin])).json();
        const selection=decideVersion(pkg,metadata[pkg],new Date(settings.evaluatedAt),{profile:name,current:pin,cutoff:options.cutoff,upgrade:options.upgrade});
        if (selection.error) throw new Error(selection.error);
        manifest[field][pkg]=selection.chosen;
      }
    }
    alignSynchronized(manifests,metadata,settings,options.upgrade);
    for (const [index,folder] of ['.','video-toolkit'].entries()) {
      const manifest = manifests[index];
      const dir=path.join(temp,folder);mkdirSync(dir,{recursive:true});
      if (folder === '.') cpSync(path.join(repo,'vendor'),path.join(dir,'vendor'),{recursive:true});
      writeFileSync(path.join(dir,'package.json'),JSON.stringify(manifest,null,2)+'\n');
      run(process.platform==='win32'?'npm.cmd':'npm',['install','--package-lock-only','--strict-peer-deps','--ignore-scripts','--audit=false','--fund=false', ...(settings.cutoff ? ['--before='+settings.cutoff] : [])],{cwd:dir,env,shell:process.platform==='win32'});
      const lock=json(path.join(dir,'package-lock.json'));
      for(const [key,p] of Object.entries(lock.packages)) if(key&&!p.resolved?.startsWith('file:')) {
        const pkg=p.name??key.split('node_modules/').at(-1);
        if (!metadata[pkg]) metadata[pkg]=await (await sourceFetch(new URL(encodeURIComponent(pkg),settings.sources.npm.endsWith('/')?settings.sources.npm:settings.sources.npm+'/').href,[new URL(settings.sources.npm).origin])).json();
      }
      const errors=validateLock(manifest,lock,settings,metadata,assets);
      if(errors.length)throw new Error(errors.join('\n'));
    }
    const app=json(path.join(temp,'package.json')),toolkit=json(path.join(temp,'video-toolkit/package.json'));
    for(const pkg of ['react','react-dom','remotion']) if((app.dependencies?.[pkg]??app.devDependencies?.[pkg])!==toolkit.dependencies[pkg]) throw new Error(`${pkg}: resolved app/toolkit family mismatch`);
    mkdirSync(out,{recursive:true});
    for(const folder of ['.','video-toolkit']) {mkdirSync(path.join(out,folder),{recursive:true});for(const file of ['package.json','package-lock.json']) cpSync(path.join(temp,folder,file),path.join(out,folder,file));}
    cpSync(options.runtime??path.join(seed.directory,'runtime'),path.join(out,'runtime'),{recursive:true});
    const selectedMetadata = {};
    for(const folder of ['.','video-toolkit']) for(const [key,p] of Object.entries(json(path.join(out,folder,'package-lock.json')).packages)) if(key && !p.resolved?.startsWith('file:')) {
      const pkg=p.name??key.split('node_modules/').at(-1), source=metadata[pkg];
      const record=selectedMetadata[pkg]??={time:{},versions:{}}; record.time[p.version]=source.time[p.version]; record.versions[p.version]={dist:source.versions[p.version].dist};
    }
    writeFileSync(path.join(out,'registry-metadata.json'),JSON.stringify(selectedMetadata,null,2)+'\n');
    writeFileSync(path.join(out,'assets.lock.json'),JSON.stringify(assets,null,2)+'\n');
    writeFileSync(path.join(out,'profile.json'),JSON.stringify({schema:1,name,status:'candidate-not-validated',cutoff:settings.cutoff,node:process.version,npm:seed.config.npm,blockers:['Candidate requires clean installs, npm/Python audits, typecheck, build, automated tests and runtime smoke validation before approval.']},null,2)+'\n');
    console.log(`Candidate written to ${out}; no working profile or lock was overwritten.`);
  } finally { rmSync(temp,{recursive:true,force:true}); }
}

async function main() {
  const command = process.argv[2] ?? 'check';
  const options = Object.fromEntries(process.argv.slice(3).map(a => { const i=a.indexOf('='); if (i<0 || !a.startsWith('--')) throw new Error('Use --option=value'); return [a.slice(2,i),a.slice(i+1)]; }));
  const name = options.profile ?? 'current';
  const settingsOptions = { cutoff: options.cutoff, now: options.date ? new Date(options.date) : new Date(), npmMirror: options['npm-mirror'], pythonMirror: options['python-mirror'], assetMirror: options['asset-mirror'] };
  if (command === 'resolve') {
    if (!options.out) throw new Error('A new --out candidate directory is required');
    await resolveProfile(name,path.resolve(options.out),{...settingsOptions,assets:options.assets,runtime:options.runtime,upgrade:options.upgrade==='true'});
  } else if (command === 'prepare') {
    if (!options.out) throw new Error('A new --out workspace is required');
    await prepareProfile(name, path.resolve(options.out), settingsOptions);
  } else if (command === 'check') {
    const { directory, config } = loadProfile(name);
    const settings = config.status === 'blocked' ? profileSettings(name,settingsOptions) : lockedSettings(name,config,settingsOptions);
    if (config.status === 'blocked') throw new Error(config.blockers.join('; '));
    const assets = json(path.join(directory,'assets.lock.json'));
    const errors = [...validateAssets(assets,settings,repo), ...(config.blockers ?? [])];
    const metadata = existsSync(path.join(directory,'registry-metadata.json')) ? json(path.join(directory,'registry-metadata.json')) : {};
    for (const folder of ['.','video-toolkit']) errors.push(...validateLock(json(path.join(directory,folder,'package.json')),json(path.join(directory,folder,'package-lock.json')),settings,metadata,assets));
    console.log(JSON.stringify({ profile:name, errors, security:config.blockers?.length ? 'failed: recorded security blockers' : 'unverified; audit required', availability:'Static checks do not establish availability; verify npm preparation and Python/runtime builds separately' },null,2));
    if (errors.length) process.exitCode = 1;
  } else throw new Error('Command must be check, prepare or resolve');
}
if (process.argv[1] === fileURLToPath(import.meta.url)) main().catch(e => { console.error(e.message); process.exitCode=1; });
