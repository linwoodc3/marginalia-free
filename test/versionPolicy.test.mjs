import assert from 'node:assert/strict';
import test from 'node:test';
import { cutoffDate, decideVersion } from '../scripts/version-policy.mjs';
import { validateLock, validateAssets, validatePythonLock, profileSettings, verifyIntegrity, sourceFetch, isolatedEnv } from '../scripts/dependency-profile.mjs';
import { createHash } from 'node:crypto';
import { FREE_SOURCE } from './helpers/edition.mjs';
const NOW = new Date('2026-10-17T12:00:00Z');
const registry = { time: { '1.0.0':'2025-01-01', '1.1.0':'2026-04-17T23:59:59.999Z', '1.2.0':'2026-04-18', '2.0.0':'2026-10-16', '3.0.0-beta.1':'2026-10-16' } };
const mirror = { profile:'mirror', cutoff:cutoffDate(NOW).toISOString(), sources:{npm:'https://mirror.example/npm/',python:'https://mirror.example/python/',assets:'https://mirror.example/assets/'} };
const current = profileSettings('current',{now:NOW});
const digest = 'sha512-' + Buffer.alloc(64,1).toString('base64');
function tree() { return { lockfileVersion:3, packages:{'':{dependencies:{top:'1.0.0'}},'node_modules/top':{version:'1.0.0',resolved:'https://mirror.example/npm/top.tgz',integrity:digest},'node_modules/top/node_modules/native':{version:'1.0.0',resolved:'https://mirror.example/npm/native.tgz',integrity:digest,optional:true}} }; }
function metadata(lock) { return Object.fromEntries(Object.entries(lock.packages).filter(([k])=>k).map(([k,v])=>[k.split('node_modules/').at(-1),{time:{[v.version]:'2026-01-01'},versions:{[v.version]:{dist:{tarball:v.resolved,integrity:v.integrity}}}}])); }
const manifest={dependencies:{top:'1.0.0'}};
test('six calendar months clamp month end and leap day',()=>{
 assert.equal(cutoffDate('2026-08-31').toISOString(),'2026-02-28T23:59:59.999Z');
 assert.equal(cutoffDate('2024-08-31').toISOString(),'2024-02-29T23:59:59.999Z');
 assert.equal(cutoffDate(NOW).toISOString(),'2026-04-17T23:59:59.999Z');
});
test('fixed cutoff is reproducible and invalid/future dates fail',()=>{
 assert.equal(cutoffDate(NOW,'2026-03-31').toISOString(),'2026-03-31T23:59:59.999Z');
 for(const bad of ['2026-02-30','yesterday','2027-01-01']) assert.throws(()=>cutoffDate(NOW,bad));
});
test('Current retains working pins, proposes newer stable candidates, and upgrades explicitly',()=>{
 assert.equal(decideVersion('pkg',registry,NOW,{current:'1.0.0'}).chosen,'1.0.0');
 assert.equal(decideVersion('pkg',registry,NOW,{current:'1.0.0'}).suggested,'1.2.0');
 assert.equal(decideVersion('pkg',registry,NOW,{current:'1.0.0',upgrade:true}).chosen,'1.2.0');
 assert.equal(decideVersion('pkg',registry,NOW).chosen,'2.0.0');
});
test('Mirror selects newest compatible release at inclusive cutoff, not a newer public release',()=>{
 assert.equal(decideVersion('pkg',registry,NOW,{profile:'mirror',current:'1.2.0'}).chosen,'1.1.0');
});
test('known unsafe or unavailable candidates never become fallback selections',()=>{
 assert.ok(decideVersion('pkg',{time:{}},NOW).error);
 assert.ok(decideVersion('pkg',registry,NOW,{compatibleVersions:['9.0.0']}).error);
 assert.equal(decideVersion('pkg',registry,NOW,{profile:'mirror',unsafeVersions:['1.1.0']}).chosen,'1.0.0');
});
test('overrides require a reason and cannot bypass availability, cutoff or a security floor',()=>{
 assert.ok(decideVersion('pkg',registry,NOW,{version:'1.0.0'}).error);
 assert.ok(decideVersion('pkg',registry,NOW,{profile:'mirror',version:'2.0.0',reason:'want newer'}).error);
 const marked={time:{'18.0.1':'2026-01-01','18.0.14':'2026-09-22'}};
 assert.ok(decideVersion('marked',marked,NOW,{profile:'mirror',version:'18.0.1',reason:'mirror has it'}).error);
 assert.equal(decideVersion('marked',marked,NOW).chosen,'18.0.14');
 const pdf={time:{'6.2.108':'2026-01-01','6.3.289':'2026-08-29'}};
 assert.ok(decideVersion('pdfjs-dist',pdf,NOW,{profile:'mirror'}).error);
});
test('no prerelease is selected and stale candidates are flagged',()=>{
 assert.equal(decideVersion('pkg',registry,NOW).chosen,'2.0.0');
 assert.equal(decideVersion('pkg',{time:{'1.0.0':'2020-01-01'}},NOW).maintenanceRisk,true);
});
test('every transitive and optional native package needs eligible metadata',()=>{
 const lock=tree();const data=metadata(lock);
 assert.deepEqual(validateLock(manifest,lock,mirror,data),[]);
 data.native.time['1.0.0']='2026-10-01';
 assert.match(validateLock(manifest,lock,mirror,data).join('\n'),/native.*publication/);
 delete data.native;
 assert.match(validateLock(manifest,lock,mirror,data).join('\n'),/native.*missing/);
});
test('profile isolation rejects public mirror URLs, mirror URLs in Current, and missing SRI',()=>{
 const lock=tree();lock.packages['node_modules/top'].resolved='https://registry.npmjs.org/top.tgz';
 assert.match(validateLock(manifest,lock,mirror,metadata(lock)).join('\n'),/cross-profile/);
 assert.match(validateLock(manifest,tree(),current).join('\n'),/cross-profile/);
 delete lock.packages['node_modules/top'].integrity;
 assert.match(validateLock(manifest,lock,mirror,metadata(lock)).join('\n'),/integrity/);
 assert.throws(()=>profileSettings('mirror',{now:NOW,npmMirror:'https://registry.npmjs.org/'}));
 assert.equal(isolatedEnv(mirror,'/tmp/cache').PIP_NO_INDEX,'1');
});
test('peer-family mismatch is blocked',()=>{
 const lock=tree();for(const [name,v]of Object.entries({react:'19.0.0','react-dom':'18.0.0',remotion:'4.0.1','@remotion/player':'4.0.2'})) lock.packages['node_modules/'+name]={version:v,resolved:'https://mirror.example/'+name,integrity:digest};
 const errors=validateLock(manifest,lock,mirror,metadata(lock)).join('\n');
 assert.match(errors,/React\/React DOM/);assert.match(errors,/Remotion\/Player/);
});
test('binary/runtime/build assets need exact hashes and cutoff provenance',()=>{
 assert.match(validateAssets([{id:'runtime',sha256:'a'.repeat(64),publishedAt:'2026-10-01'}],mirror,'.').join('\n'),/cutoff/);
 assert.match(validateAssets([{id:'font'}],mirror,'.').join('\n'),/SHA256/);
});
test('Python complete locks require wheel hashes and mirror-only eligible wheel sources',()=>{
 const hash='a'.repeat(64),text=`a==1.0.0 --hash=sha256:${hash}`;
 const wheel={name:'a',version:'1.0.0',file:'a.whl',sha256:hash,url:'https://mirror.example/python/a.whl',publishedAt:'2026-01-01'};
 assert.deepEqual(validatePythonLock(text,[wheel],mirror),[]);
 assert.match(validatePythonLock(text,[{...wheel,url:'https://files.pythonhosted.org/a.whl'}],mirror).join('\n'),/source/);
 assert.match(validatePythonLock(text,[{...wheel,publishedAt:'2026-10-01'}],mirror).join('\n'),/cutoff/);
 assert.ok(validatePythonLock('a>=1.0.0',[],mirror).length);
 assert.ok(validatePythonLock(text+'\nb==2.0.0 --hash=sha256:'+hash,[wheel],mirror).length);
});
test('download sources fail closed for missing packages and cross-origin redirects',async()=>{
 let calls=0;
 await assert.rejects(sourceFetch('https://mirror.example/a',['https://mirror.example'],async()=>{calls++;return new Response('',{status:302,headers:{location:'https://registry.npmjs.org/a'}});}),/Disallowed/);
 assert.equal(calls,1);
 await assert.rejects(sourceFetch('https://mirror.example/a',['https://mirror.example'],async()=>new Response('',{status:404})),/unavailable/);
});
test('tampered tarballs fail integrity verification',()=>{
 const b=Buffer.from('real');const integrity='sha512-'+createHash('sha512').update(b).digest('base64');
 verifyIntegrity(b,integrity);assert.throws(()=>verifyIntegrity(Buffer.from('changed'),integrity));
});

test('Current snapshots preserve the entire existing npm graph and exactly pin direct versions',async()=>{
 const {readFile}=await import('node:fs/promises');
 // video-toolkit is a Pro download: the Free source leaves it out.
 for(const folder of ['.','video-toolkit'].filter((f)=>!FREE_SOURCE||f!=='video-toolkit')) {
  const base=new URL('../',import.meta.url);
  const read=async rel=>JSON.parse(await readFile(new URL(rel,base),'utf8'));
  const original=await read(`${folder}/package-lock.json`);
  const selected=await read(`dependency-profiles/current/${folder}/package-lock.json`);
  const pinned=await read(`dependency-profiles/current/${folder}/package.json`);
  assert.deepEqual(Object.fromEntries(Object.entries(selected.packages).filter(([k])=>k)),Object.fromEntries(Object.entries(original.packages).filter(([k])=>k)));
  for(const field of ['dependencies','devDependencies']) for(const [name,v]of Object.entries(pinned[field]??{})) {
   if(!v.startsWith('file:')) assert.equal(v,original.packages[`node_modules/${name}`].version);
  }
 }
});

test('resolution uses newest common eligible family, not independently drifting React/Remotion pins',async()=>{
 const {alignSynchronized}=await import('../scripts/dependency-profile.mjs');
 const m=[{dependencies:{react:'19.3.1','react-dom':'19.3.1',remotion:'4.0.535','@remotion/player':'4.0.535'}},{dependencies:{react:'19.3.1','react-dom':'19.3.1',remotion:'4.0.535','@remotion/renderer':'4.0.535','@remotion/bundler':'4.0.535'}}];
 const data={react:{time:{'19.1.0':'2026-01-01','19.2.0':'2026-04-01'}},'react-dom':{time:{'19.1.0':'2026-01-01','19.2.0':'2026-06-01'}}};
 for(const pkg of ['remotion','@remotion/player','@remotion/renderer','@remotion/bundler'])data[pkg]={time:{'4.0.400':'2026-01-01','4.0.401':pkg==='@remotion/player'?'2026-05-01':'2026-04-01'}};
 alignSynchronized(m,data,{...mirror,evaluatedAt:NOW.toISOString()});
 for(const manifest of m)for(const [pkg,v]of Object.entries(manifest.dependencies)) assert.equal(v,pkg.startsWith('react')?'19.1.0':'4.0.400');
 delete data['react-dom'].time['19.1.0'];
 assert.throws(()=>alignSynchronized(m,data,{...mirror,evaluatedAt:NOW.toISOString()}),/No eligible synchronized/);
});

test('installing a frozen Mirror lock does not advance its cutoff on a later day',async()=>{
 const {lockedSettings}=await import('../scripts/dependency-profile.mjs');
 const options={now:new Date('2027-01-17'),npmMirror:mirror.sources.npm,pythonMirror:mirror.sources.python,assetMirror:mirror.sources.assets};
 assert.equal(lockedSettings('mirror',{cutoff:mirror.cutoff},options).cutoff,mirror.cutoff);
 assert.throws(()=>lockedSettings('mirror',{cutoff:mirror.cutoff},{...options,cutoff:'2026-05-17'}),/Cannot change/);
 assert.throws(()=>lockedSettings('mirror',{},options),/no locked cutoff/);
});

test('partial preparation cannot be treated as a ready profile or silently fall back',async()=>{
 const {assertProfileReady}=await import('../scripts/dependency-profile.mjs');
 assertProfileReady(undefined);assertProfileReady({profile:'current',status:'ready'});
 for(const profile of ['current','mirror'])for(const status of ['preparing','failed'])assert.throws(()=>assertProfileReady({profile,status}),/incomplete/);
});

test('runtime coverage requires the correct Node platform and all declared native/build assets',async()=>{
 const {validateCoverage}=await import('../scripts/dependency-profile.mjs');
 const hash='a'.repeat(64),pins={python:'3.12.1',builds:{'darwin-x64':{sha256:hash}},nltkData:{}};
 assert.match(validateCoverage([],['fonts/a.ttf'],pins,'darwin-x64','v22.0.0').join('\n'),/build-asset coverage/);
 const assets=[{path:'fonts/a.ttf'},{id:'node-darwin',version:'v22.0.0',file:'node-v22.0.0-darwin-x64.tar.gz'},{id:'python-darwin-x64',version:'3.12.1',sha256:hash},{id:'movie-browser-darwin-x64',path:'browser/chrome'}];
 assert.deepEqual(validateCoverage(assets,['fonts/a.ttf'],pins,'darwin-x64','v22.0.0'),[]);
 assets[1].file='node-v22.0.0-win-x64.zip';
 assert.match(validateCoverage(assets,['fonts/a.ttf'],pins,'darwin-x64','v22.0.0').join('\n'),/Node runtime/);
});
