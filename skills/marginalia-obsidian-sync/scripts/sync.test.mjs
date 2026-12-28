import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, writeFile, readFile, rm, readdir, symlink, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import JSZip from 'jszip';
import { stageReleaseZip } from './release-zip.mjs';
const script=fileURLToPath(new URL('./sync.mjs',import.meta.url));
const root=await mkdtemp(path.join(os.tmpdir(),'marginalia-sync-test-'));
const runtime=['main.js','styles.css','doc-tools.cjs','marginalia-analysis-mcp.cjs','marginalia-research-mcp.cjs','marginalia-tool-shim.cjs','pdf.worker.mjs','sql-wasm.wasm','fonts/MarginaliaSans.ttf',...['Regular','Medium','Italic','MediumItalic'].map(s=>`fonts/Roboto/Roboto-${s}.ttf`),'assets/fonts/report.txt'];
async function fixture(name,version='0.3.0'){
 const source=path.join(root,name);await mkdir(source,{recursive:true});
 for(const file of runtime){await mkdir(path.dirname(path.join(source,file)),{recursive:true});await writeFile(path.join(source,file),'new '+file);}
 await mkdir(path.join(source,'knowledge-work-suite/knowledge-work/skills/kw'),{recursive:true});
 await writeFile(path.join(source,'knowledge-work-suite/registry.json'),JSON.stringify({plugins:[{id:'knowledge-work',path:'knowledge-work'}]}));
 await writeFile(path.join(source,'knowledge-work-suite/knowledge-work/skills/kw/SKILL.md'),'bundled KW');
 await writeFile(path.join(source,'manifest.json'),JSON.stringify({id:'marginalia',version}));return source;
}
async function vault(name,version='0.2.0'){
 const dir=path.join(root,name);const plugin=path.join(dir,'.obsidian/plugins/marginalia');await mkdir(plugin,{recursive:true});
 await writeFile(path.join(plugin,'manifest.json'),JSON.stringify({id:'marginalia',version}));await writeFile(path.join(plugin,'main.js'),'old main');
 await writeFile(path.join(plugin,'data.json'),'my settings');await mkdir(path.join(plugin,'agent-sessions'));await writeFile(path.join(plugin,'agent-sessions/history.json'),'my history');
 return {dir,plugin};
}
function run(source,vault,extra=[]){return spawnSync(process.execPath,[script,'--release','--source',source,'--vault',vault,...extra],{encoding:'utf8'});}
test('prebuilt update keeps settings/history and snapshots old runtime; no package.json or build is needed',async()=>{
 const source=await fixture('release with spaces');await writeFile(path.join(source,'data.json'),'do not import');const {dir,plugin}=await vault('vault with spaces');
 const result=run(source,dir);assert.equal(result.status,0,result.stderr);assert.match(result.stdout,/Verified .* SHA-256/);
 assert.equal(await readFile(path.join(plugin,'main.js'),'utf8'),'new main.js');assert.equal(await readFile(path.join(plugin,'data.json'),'utf8'),'my settings');assert.equal(await readFile(path.join(plugin,'agent-sessions/history.json'),'utf8'),'my history');
 const backups=path.join(dir,'.obsidian/marginalia-update-backups');const entries=await readdir(backups);assert.equal(entries.length,1);assert.equal(await readFile(path.join(backups,entries[0],'main.js'),'utf8'),'old main');
});
test('a later update retires only previously shipped files and keeps user additions',async()=>{
 const source=await fixture('managed-release');
 await writeFile(path.join(source,'assets/old.txt'),'old shipped asset');
 const {dir,plugin}=await vault('managed-vault');
 assert.equal(run(source,dir).status,0);
 await writeFile(path.join(plugin,'assets/my-notes.txt'),'my asset');
 await writeFile(path.join(plugin,'analysis-runtime.yaml'),'my runtime setting');
 await rm(path.join(source,'assets/old.txt'));
 const update=run(source,dir);assert.equal(update.status,0,update.stderr);
 assert.equal((await readdir(path.join(plugin,'assets'))).includes('old.txt'),false);
 assert.equal(await readFile(path.join(plugin,'assets/my-notes.txt'),'utf8'),'my asset');
 assert.equal(await readFile(path.join(plugin,'analysis-runtime.yaml'),'utf8'),'my runtime setting');
 assert.equal(await readFile(path.join(plugin,'data.json'),'utf8'),'my settings');
 assert.match(update.stdout,/Retired 1 superseded runtime file/);
});
test('developer sync includes the built Python runtime and preserves personal files',async()=>{
 const source=await fixture('developer-source');await writeFile(path.join(source,'package.json'),JSON.stringify({name:'marginalia'}));await writeFile(path.join(source,'versions.json'),'{}');
 await mkdir(path.join(source,'.marginalia-python/bin'),{recursive:true});await writeFile(path.join(source,'.marginalia-python/bin/python'),'built runtime');
 const {dir,plugin}=await vault('developer-vault');
 const result=spawnSync(process.execPath,[script,'--source',source,'--vault',dir,'--no-build','--no-suite','--no-toolkit'],{encoding:'utf8'});
 assert.equal(result.status,0,result.stderr);
 assert.equal(await readFile(path.join(plugin,'.marginalia-python/bin/python'),'utf8'),'built runtime');
 assert.equal(await readFile(path.join(plugin,'data.json'),'utf8'),'my settings');
 assert.equal(await readFile(path.join(plugin,'agent-sessions/history.json'),'utf8'),'my history');
});
test('dry run makes no runtime changes or backups, and incomplete releases fail before writes',async()=>{
 const source=await fixture('dry-release');const {dir,plugin}=await vault('dry-vault');
 assert.equal(run(source,dir,['--dry-run']).status,0);
 assert.equal(await readFile(path.join(plugin,'main.js'),'utf8'),'old main');assert.equal((await readdir(path.join(dir,'.obsidian'))).includes('marginalia-update-backups'),false);
 await rm(path.join(source,'pdf.worker.mjs'));assert.notEqual(run(source,dir).status,0);assert.equal(await readFile(path.join(plugin,'main.js'),'utf8'),'old main');
});
test('older release needs an explicit downgrade choice',async()=>{
 const source=await fixture('older-release','0.1.0');const {dir,plugin}=await vault('newer-vault');
 const result=run(source,dir);assert.notEqual(result.status,0);assert.match(result.stderr,/older/);assert.equal(await readFile(path.join(plugin,'main.js'),'utf8'),'old main');
 assert.equal(run(source,dir,['--allow-downgrade']).status,0);
});
test('out-of-vault linked installations require the exact declared target and preserve their link and source files',async()=>{
 const source=await fixture('linked-release');const {dir,plugin}=await vault('linked-vault');
 const target=path.join(root,'installed-checkout');await mkdir(target);await writeFile(path.join(target,'manifest.json'),JSON.stringify({id:'marginalia',version:'0.2.0'}));await writeFile(path.join(target,'main.js'),'old linked');await writeFile(path.join(target,'source.ts'),'keep source');
 await rm(plugin,{recursive:true});await symlink(target,plugin);
 assert.notEqual(run(source,dir).status,0);assert.equal(await readFile(path.join(target,'main.js'),'utf8'),'old linked');
 const result=run(source,dir,['--linked-target',target]);assert.equal(result.status,0,result.stderr);assert.equal(await readFile(path.join(target,'source.ts'),'utf8'),'keep source');assert.equal(await readFile(path.join(target,'main.js'),'utf8'),'new main.js');
});
test('downloaded ZIP stages and updates a vault end to end', async () => {
 const source=await fixture('zip-release');const archive=path.join(root,'downloaded-release.zip');const {dir,plugin}=await vault('zip-vault');
 const zipped=spawnSync('python3',['-c','import sys, zipfile; from pathlib import Path; root=Path(sys.argv[1]); archive=zipfile.ZipFile(sys.argv[2], "w"); [(archive.write(p, "marginalia/"+str(p.relative_to(root)))) for p in root.rglob("*") if p.is_file()]; archive.close()',source,archive],{encoding:'utf8'});
 assert.equal(zipped.status,0,zipped.stderr);
 const prepared=spawnSync('python3',[fileURLToPath(new URL('./prepare-release.py',import.meta.url)),archive,'--output-parent',root],{encoding:'utf8'});
 assert.equal(prepared.status,0,prepared.stderr);const staged=JSON.parse(prepared.stdout).source;
 const result=run(staged,dir);assert.equal(result.status,0,result.stderr);assert.equal(await readFile(path.join(plugin,'main.js'),'utf8'),'new main.js');assert.equal(await readFile(path.join(plugin,'data.json'),'utf8'),'my settings');
});
test('a ZIP without a release manifest is rejected before replacing the installed plugin', async () => {
 const source=await fixture('win-release');const archive=path.join(root,'win-release.zip');const {dir,plugin}=await vault('win-vault');
 await mkdir(path.join(source,'knowledge-work-suite/productivity/skills/team-journal'),{recursive:true});
 await writeFile(path.join(source,'knowledge-work-suite/registry.json'),'{"plugins":[]}');
 await writeFile(path.join(source,'knowledge-work-suite/productivity/skills/team-journal/SKILL.md'),'Team journal bundle proof');
 const zipped=spawnSync('python3',['-c','import sys, zipfile; from pathlib import Path; root=Path(sys.argv[1]); archive=zipfile.ZipFile(sys.argv[2], "w", zipfile.ZIP_DEFLATED); [(archive.write(p, "marginalia/"+str(p.relative_to(root)))) for p in root.rglob("*") if p.is_file()]; archive.close()',source,archive],{encoding:'utf8'});
 assert.equal(zipped.status,0,zipped.stderr);
 const result=spawnSync(process.execPath,[fileURLToPath(new URL('./sync.mjs',import.meta.url)),'--source',archive,'--vault',dir],{encoding:'utf8',env:{...process.env,MARGINALIA_SYNC_NO_RSYNC:'1'}});
 assert.notEqual(result.status,0);assert.match(result.stderr,/no release manifest/);
 assert.equal(await readFile(path.join(plugin,'main.js'),'utf8'),'old main');assert.equal(await readFile(path.join(plugin,'data.json'),'utf8'),'my settings');
});
test('complete platform release verifies hashes and keeps executable runtime files',async()=>{
 const files=Object.fromEntries([...runtime,'manifest.json','.marginalia-python/bin/python','video-toolkit/render.mjs','video-toolkit/node_modules/@remotion/renderer/index.js','knowledge-work-suite/registry.json'].map(name=>[name, name==='manifest.json'?JSON.stringify({id:'marginalia',version:'0.3.0'}):`built ${name}`]));
 const hashes=Object.fromEntries(Object.entries(files).map(([name,content])=>[name,createHash('sha256').update(content).digest('hex')]));
 const zip=new JSZip();for(const [name,content] of Object.entries(files)) zip.file(`marginalia/${name}`,content,{unixPermissions:name.endsWith('/python')?0o100755:0o100644});
 zip.file('marginalia/RELEASE_MANIFEST.json',JSON.stringify({schema:1,platform:`${process.platform}-${process.arch}`,version:'0.3.0',files:hashes}));
 const archive=path.join(root,'complete-platform.zip');await writeFile(archive,await zip.generateAsync({type:'nodebuffer',platform:'UNIX'}));
 const staged=await stageReleaseZip(archive,root);
 try{assert.equal(await readFile(path.join(staged,'.marginalia-python/bin/python'),'utf8'),'built .marginalia-python/bin/python');
  if(process.platform!=='win32') assert.ok((await stat(path.join(staged,'.marginalia-python/bin/python'))).mode&0o111);
  const {dir,plugin}=await vault('complete-platform-vault');const result=spawnSync(process.execPath,[script,'--release','--source',archive,'--vault',dir],{encoding:'utf8',env:{...process.env,MARGINALIA_SYNC_NO_RSYNC:'1'}});assert.equal(result.status,0,result.stderr);
  assert.equal(await readFile(path.join(plugin,'video-toolkit/node_modules/@remotion/renderer/index.js'),'utf8'),'built video-toolkit/node_modules/@remotion/renderer/index.js');
 }finally{await rm(staged,{recursive:true,force:true});}
});
test('a release that installs Python from lock lists (no bundled .marginalia-python) is complete; one with neither is refused',async()=>{
 const make=async(name,extra)=>{const files=Object.fromEntries([...runtime,'manifest.json',...extra,'video-toolkit/render.mjs','video-toolkit/node_modules/@remotion/renderer/index.js','knowledge-work-suite/registry.json'].map(n=>[n, n==='manifest.json'?JSON.stringify({id:'marginalia',version:'0.3.0'}):`built ${n}`]));
  const hashes=Object.fromEntries(Object.entries(files).map(([n,c])=>[n,createHash('sha256').update(c).digest('hex')]));
  const zip=new JSZip();for(const [n,c] of Object.entries(files)) zip.file(`marginalia/${n}`,c);
  zip.file('marginalia/RELEASE_MANIFEST.json',JSON.stringify({schema:1,platform:`${process.platform}-${process.arch}`,version:'0.3.0',files:hashes}));
  const archive=path.join(root,name);await writeFile(archive,await zip.generateAsync({type:'nodebuffer',platform:'UNIX'}));return archive;};
 const ok=await make('locked-runtime.zip',['skills/marginalia-obsidian-sync/scripts/runtimes.mjs','skills/marginalia-obsidian-sync/runtimes/python-linux-64.lock.txt']);
 const staged=await stageReleaseZip(ok,root);await rm(staged,{recursive:true,force:true});
 const bad=await make('no-python.zip',[]);
 await assert.rejects(stageReleaseZip(bad,root),/lacks Python/);
});
test.after(()=>rm(root,{recursive:true,force:true}));
test('a linked knowledge-work suite is refused before update; required folders still may not be links',async()=>{
 const source=await fixture('linked-suite-release');await mkdir(path.join(source,'knowledge-work-suite'),{recursive:true});await writeFile(path.join(source,'knowledge-work-suite/manifest.json'),'bundled suite');
 const {dir,plugin}=await vault('linked-suite-vault');const own=path.join(root,'my-suite');await mkdir(own,{recursive:true});await writeFile(path.join(own,'manifest.json'),'my suite');
 await symlink(own,path.join(plugin,'knowledge-work-suite'));
 const result=run(source,dir);assert.notEqual(result.status,0);assert.match(result.stderr,/must travel inside Marginalia/);
 assert.equal(await readFile(path.join(plugin,'main.js'),'utf8'),'old main');
 assert.equal(await readFile(path.join(own,'manifest.json'),'utf8'),'my suite','the linked folder is not written through');
 const {dir:dir2,plugin:plugin2}=await vault('linked-fonts-vault');const fonts=path.join(root,'my-fonts');await mkdir(fonts,{recursive:true});await symlink(fonts,path.join(plugin2,'fonts'));
 const refused=run(source,dir2);assert.notEqual(refused.status,0);assert.match(refused.stderr,/Managed destination directory is a symlink/);
});

test('a release without bundled KW is refused before replacing the installed plugin',async()=>{
 const source=await fixture('missing-suite-release');await rm(path.join(source,'knowledge-work-suite'),{recursive:true,force:true});
 const {dir,plugin}=await vault('missing-suite-vault');
 const result=run(source,dir);assert.notEqual(result.status,0);assert.match(result.stderr,/missing knowledge-work-suite\/registry.json/);
 assert.equal(await readFile(path.join(plugin,'main.js'),'utf8'),'old main');
});

test('toolkit files sync and verify; node_modules is never touched; a dependency change says to run npm ci', async () => {
  const source = await fixture('toolkit-release');
  await mkdir(path.join(source, 'video-toolkit/src'), { recursive: true });
  await writeFile(path.join(source, 'video-toolkit/render.mjs'), 'new render');
  await writeFile(path.join(source, 'video-toolkit/package-lock.json'), '{"v":2}');
  await writeFile(path.join(source, 'video-toolkit/src/compositions.generated.js'), 'new compositions');
  const { dir, plugin } = await vault('toolkit-vault');
  await mkdir(path.join(plugin, 'video-toolkit/node_modules/@remotion/renderer'), { recursive: true });
  await writeFile(path.join(plugin, 'video-toolkit/node_modules/@remotion/renderer/index.js'), 'installed dep');
  await writeFile(path.join(plugin, 'video-toolkit/render.mjs'), 'old render');
  await writeFile(path.join(plugin, 'video-toolkit/package-lock.json'), '{"v":1}');
  const result = run(source, dir);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(await readFile(path.join(plugin, 'video-toolkit/render.mjs'), 'utf8'), 'new render');
  assert.equal(await readFile(path.join(plugin, 'video-toolkit/src/compositions.generated.js'), 'utf8'), 'new compositions');
  assert.equal(await readFile(path.join(plugin, 'video-toolkit/node_modules/@remotion/renderer/index.js'), 'utf8'), 'installed dep');
  assert.match(result.stdout, /Video toolkit: 3 of 3 files updated.*npm --prefix .* ci/s);
});
test('developer toolkit sync copies built dependencies and keeps installed extras', async () => {
  const source = await fixture('toolkit-developer');
  await writeFile(path.join(source,'package.json'),JSON.stringify({name:'marginalia'}));await writeFile(path.join(source,'versions.json'),'{}');
  await mkdir(path.join(source,'.marginalia-python/bin'),{recursive:true});await writeFile(path.join(source,'.marginalia-python/bin/python'),'runtime');
  await mkdir(path.join(source,'video-toolkit/node_modules/@remotion/renderer'),{recursive:true});
  await writeFile(path.join(source,'video-toolkit/render.mjs'),'render');
  await writeFile(path.join(source,'video-toolkit/node_modules/@remotion/renderer/index.js'),'built renderer');
  const {dir,plugin}=await vault('toolkit-developer-vault');
  await mkdir(path.join(plugin,'video-toolkit/node_modules/local-package'),{recursive:true});
  await writeFile(path.join(plugin,'video-toolkit/node_modules/local-package/keep.txt'),'mine');
  const result=spawnSync(process.execPath,[script,'--source',source,'--vault',dir,'--no-build','--no-suite'],{encoding:'utf8'});
  assert.equal(result.status,0,result.stderr);
  assert.equal(await readFile(path.join(plugin,'video-toolkit/node_modules/@remotion/renderer/index.js'),'utf8'),'built renderer');
  assert.equal(await readFile(path.join(plugin,'video-toolkit/node_modules/local-package/keep.txt'),'utf8'),'mine');
});

test('skills the sync shipped before but no longer does are retired to a backup; the person\'s own skills stay', async () => {
  const source = await fixture('skills-release');
  for (const name of ['video-creation', 'editorial-output-system']) { await mkdir(path.join(source, 'skills', name), { recursive: true }); await writeFile(path.join(source, 'skills', name, 'SKILL.md'), `new ${name}`); }
  const { dir, plugin } = await vault('skills-vault');
  for (const name of ['video-creation', 'old-skill', 'my-own']) { await mkdir(path.join(plugin, 'skills', name), { recursive: true }); await writeFile(path.join(plugin, 'skills', name, 'SKILL.md'), `old ${name}`); }
  await writeFile(path.join(plugin, 'skills/video-creation/stale.md'), 'removed upstream');
  await writeFile(path.join(plugin, 'skills/.marginalia-managed.json'), JSON.stringify({ skills: ['video-creation', 'old-skill'] }));
  const result = run(source, dir);
  assert.equal(result.status, 0, result.stderr);
  const installed = await readdir(path.join(plugin, 'skills'));
  assert.ok(installed.includes('editorial-output-system') && installed.includes('my-own'));
  assert.ok(!installed.includes('old-skill'), 'a retired managed skill is moved out');
  assert.ok(!(await readdir(path.join(plugin, 'skills/video-creation'))).includes('stale.md'), 'a file removed upstream is moved out');
  assert.match(result.stdout, /Retired 1 skill\(s\) and 1 stale file\(s\).*Kept your own: my-own/s);
  const backups = (await readdir(path.join(dir, '.obsidian/marginalia-update-backups'))).filter((n) => n.startsWith('skills-retired-'));
  assert.equal(backups.length, 1);
  assert.equal(await readFile(path.join(dir, '.obsidian/marginalia-update-backups', backups[0], 'old-skill/SKILL.md'), 'utf8'), 'old old-skill');
  assert.deepEqual(JSON.parse(await readFile(path.join(plugin, 'skills/.marginalia-managed.json'), 'utf8')).skills, ['editorial-output-system', 'video-creation']);
});

test('a knowledge-work suite link is rejected without touching its target', async () => {
  const source = await fixture('suite-release');
  await mkdir(path.join(source, 'knowledge-work-suite'), { recursive: true });
  await writeFile(path.join(source, 'knowledge-work-suite/registry.json'), '{"from":"release"}');
  const shared = path.join(root, 'shared-suite');
  await mkdir(shared, { recursive: true });
  await writeFile(path.join(shared, 'registry.json'), '{"from":"shared"}');
  await writeFile(path.join(shared, '_SYNC_RELEASE.json'), '{"release":"1.9.1-dev-test"}');
  const { dir, plugin } = await vault('suite-vault');
  await symlink(shared, path.join(plugin, 'knowledge-work-suite'));
  const result = run(source, dir);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /must travel inside Marginalia/);
  assert.equal(await readFile(path.join(plugin, 'main.js'), 'utf8'), 'old main');
  assert.equal(await readFile(path.join(shared, 'registry.json'), 'utf8'), '{"from":"shared"}');
});

test('four-part revisions install and cannot silently downgrade', async () => {
 const source=await fixture('revision-release','0.3.4.1');const {dir,plugin}=await vault('revision-vault');
 assert.equal(run(source,dir).status,0);
 assert.equal(JSON.parse(await readFile(path.join(plugin,'manifest.json'),'utf8')).version,'0.3.4.1');
 await writeFile(path.join(plugin,'manifest.json'),JSON.stringify({id:'marginalia',version:'0.3.4.2'}));
 const result=run(source,dir);assert.notEqual(result.status,0);assert.match(result.stderr,/older/);
});
