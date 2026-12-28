import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import ts from 'typescript';
import esbuild from 'esbuild';

const bundleDir = await mkdtemp(path.join(tmpdir(), 'marginalia-project-session-'));
const shareBundle = path.join(bundleDir, 'sessionShare.cjs');
await esbuild.build({ entryPoints: ['src/agent/sessionShare.ts'], bundle: true, platform: 'node', format: 'cjs', outfile: shareBundle, logLevel: 'silent' });
const { exportSessionBundle, importSessionBundle } = createRequire(import.meta.url)(shareBundle);
test.after(() => rm(bundleDir, { recursive: true, force: true }));

const source = await readFile('src/view.ts', 'utf8');
const parsed = ts.createSourceFile('view.ts', source, ts.ScriptTarget.Latest, true);
const cls = parsed.statements.find((node) =>
  ts.isClassDeclaration(node) && node.members.some((member) => member.name?.getText(parsed) === 'connectToSession'));
if (!cls || !ts.isClassDeclaration(cls)) throw new Error('MarginaliaView.connectToSession was not found.');
const method = cls.members.find((member) => member.name?.getText(parsed) === 'connectToSession');
if (!method) throw new Error('MarginaliaView.connectToSession was not found.');
const { code } = await esbuild.transform(`class ProjectSession {${method.getText(parsed)}}; return ProjectSession;`, { loader: 'ts' });
const ProjectSession = new Function('taskById', code)(() => null);
const restoreMethod = cls.members.find((member) => member.name?.getText(parsed) === 'restoreProjectForSession');
if (!restoreMethod) throw new Error('MarginaliaView.restoreProjectForSession was not found.');
const setTabMethod = cls.members.find((member) => member.name?.getText(parsed) === 'setTabProject');
if (!setTabMethod) throw new Error('MarginaliaView.setTabProject was not found.');
const { code: restoreCode } = await esbuild.transform(`class ProjectRestore {${restoreMethod.getText(parsed)}\n${setTabMethod.getText(parsed)}}; return ProjectRestore;`, { loader: 'ts' });
const saved = [];
// The chat tab in use (by its leaf); null when none has been used yet.
let lastActiveChat = null;
const ProjectRestore = new Function('listProjects', 'saveDeviceValue', 'ACTIVE_PROJECT_KEY', 'activeChat', `const lastActiveChat = activeChat(); ${restoreCode}`);
const makeRestore = () => ProjectRestore(
  (app) => app.projects,
  (_app, key, value) => saved.push([key, value]),
  'marginalia-active-project',
  () => lastActiveChat,
);

test('reconnecting a saved conversation restores its project before runtime registration', async () => {
  const view = new ProjectSession();
  const events = [];
  view.restoreProjectForSession = (record) => events.push(`project:${record.project}`);
  view.discardWarmStart = () => {};
  view.registerStoredSession = async () => {
    events.push('register');
    return true;
  };
  view.sessionConnection = null;
  view.guidedTask = null;

  const connected = await view.connectToSession({
    marginaliaSessionId: 'session-a',
    project: 'Quarterly report',
  }, '/vault');

  assert.equal(connected, true);
  assert.deepEqual(events, ['project:Quarterly report', 'register']);
});

test('saved project state distinguishes assigned, no-project, missing and legacy conversations', () => {
  saved.length = 0;
  lastActiveChat = null;
  const view = new (makeRestore())();
  view.app = { projects: ['Quarterly report'] };
  let refreshes = 0;
  view.refreshProjectLabel = () => { refreshes += 1; };

  view.restoreProjectForSession({ project: 'Quarterly report' });
  view.restoreProjectForSession({ project: null });
  view.restoreProjectForSession({ project: 'Deleted project' });
  view.restoreProjectForSession({});

  assert.deepEqual(saved, [
    ['marginalia-active-project', 'Quarterly report'],
    ['marginalia-active-project', null],
    ['marginalia-active-project', null],
  ]);
  assert.equal(refreshes, 3, 'legacy records leave the current project unchanged');
});

test('new and imported conversation records persist project identity', () => {
  assert.match(source, /activeSkillNames: skills\.map\(\(s\) => s\.name\),\s*project: this\.activeProject\(\),/);
  assert.match(source, /activeSkillNames: \[\],\s*project: imported\.project,/);
});

test('shared conversation bundles preserve project identity', async () => {
  const outDir = path.join(bundleDir, 'exports');
  const zip = await exportSessionBundle({
    marginaliaSessionId: 'session-a', runtimeId: 'opencode', runtimeSessionId: null,
    providerId: 'provider', modelId: 'model', permissionProfile: 'vault', vaultPath: bundleDir,
    activeSkillNames: [], project: 'Quarterly report', operatingMode: 'learning', transcript: [],
    createdAt: '2026-10-29T00:00:00.000Z', updatedAt: '2026-10-29T00:00:00.000Z',
  }, outDir, 'project-chat', bundleDir, false);
  const imported = await importSessionBundle(zip, bundleDir, false);
  assert.equal(imported.project, 'Quarterly report');
  assert.equal(imported.operatingMode, 'learning');
});

const moveMethod = cls.members.find(member => member.name?.getText(parsed) === 'moveChatToProject');
const {code: moveCode} = await esbuild.transform(`class MarginaliaView {${moveMethod.getText(parsed)}}; return MarginaliaView;`, {loader:'ts'});
const notices=[];
const MoveView = new Function('Notice','listProjects','VIEW_TYPE_MARGINALIA','i18nT',moveCode)(class {constructor(text){notices.push(text);}},app=>app.projects,'marginalia',(text,...args)=>text.replace(/\{(\d+)\}/g,(_,i)=>String(args[i])));
function movingChat({busy=false,fail=false,open=true}={}) {
 const view=new MoveView(),events=[];
 const original={marginaliaSessionId:'chat',project:null,runtimeSessionId:'old-runtime',transcript:[{role:'user',text:'Keep this',attachments:[{name:'source.pdf'}]}],archived:false};
 const records=[original];
 view.app={projects:['Report'],workspace:{getLeavesOfType:()=>open?[{view}]:[]}};
 view.agentSessionId='chat';view.busy=busy;
 view.agentSessionStore={list:()=>records,upsert:async record=>{records[0]=record;if(fail)throw Error('disk full');events.push('save');}};
 view.plugin={agentRuntime:{dispose:async()=>events.push('dispose')}};
 view.discardWarmStart=()=>{};view.restoreProjectForSession=record=>events.push(record.project);
 view.refreshProjectContext=async()=>{};view.vaultBasePath=()=>'/vault';
 view.connectToSession=async()=>{events.push('connect');return true;};view.renderHistoryList=()=>{};
 return {view,original,records,events};
}
test('moving an existing chat preserves messages and attachments and reconnects with new project',async()=>{
 const {view,original,records,events}=movingChat();
 await view.moveChatToProject(original,'Report');
 assert.equal(records[0].project,'Report');assert.equal(records[0].runtimeSessionId,null);
 assert.deepEqual(records[0].transcript,original.transcript);
 assert.deepEqual(events,['save','dispose','Report','connect']);
 await view.moveChatToProject(records[0],null);assert.equal(records[0].project,null);
});
test('busy chats, missing projects and failed saves cannot silently move a chat',async()=>{
 for(const options of [{busy:true},{fail:true}]) {
  const {view,original,records,events}=movingChat(options);await view.moveChatToProject(original,'Report');
  assert.equal(records[0],original);assert.deepEqual(events,[]);
 }
 const {view,original,records}=movingChat();await view.moveChatToProject(original,'Missing');assert.equal(records[0],original);
});
test('history-only moves do not open the chat and reconnect failure reports saved state',async()=>{
 const a=movingChat({open:false});await a.view.moveChatToProject(a.original,'Report');assert.deepEqual(a.events,['save','dispose']);
 const b=movingChat();b.view.connectToSession=async()=>false;
 await b.view.moveChatToProject(b.original,'Report');assert.equal(b.records[0].project,'Report');assert.match(notices.at(-1),/saved, but reconnect failed/);
});

test('a chat tab loading in the background keeps its own project and leaves the device default alone', () => {
  saved.length = 0;
  lastActiveChat = { leaf: 'the tab in use' };
  const view = new (makeRestore())();
  view.app = { projects: ['Quarterly report', 'writing'] };
  view.leaf = { leaf: 'a background tab' };
  view.refreshProjectLabel = () => {};
  view.restoreProjectForSession({ project: 'Quarterly report' });
  assert.equal(view.tabProject, 'Quarterly report');
  assert.deepEqual(saved, [], 'only the tab in use writes the device-wide project');

  lastActiveChat = view.leaf;
  const active = new (makeRestore())();
  active.app = view.app;
  active.leaf = view.leaf;
  active.refreshProjectLabel = () => {};
  active.restoreProjectForSession({ project: 'writing' });
  assert.deepEqual(saved, [['marginalia-active-project', 'writing']]);
});
