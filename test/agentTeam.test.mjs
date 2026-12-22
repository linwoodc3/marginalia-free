import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
import { rm } from 'node:fs/promises';
import path from 'node:path';
import esbuild from 'esbuild';
const bundle = path.resolve('.agentTeam.test.cjs');
await esbuild.build({ stdin: { contents: "export * from './src/research/team'; export * from './src/agent/team'; export * from './src/agent/openCodeBridge';", resolveDir: process.cwd(), loader: 'ts' }, bundle: true, platform: 'node', format: 'cjs', outfile: bundle });
const { modelFamily, teamForCoordinator, agentToolPermissions, agentTeamSettings, agentRuntimeName, agentPrompt, validateAgentTools, selectAgentServers, resolveAgentTeam, selectResearchServers, validateResearchTools, agentTeamRunKey, buildOpenCodeConfig, envVarNameFor } = createRequire(import.meta.url)(bundle);
test.after(() => rm(bundle, { force: true }));
const primary = { id: 'primary', displayName: 'Primary', baseUrl: 'http://127.0.0.1:1/v1', apiKey: 'PRIMARY_SECRET', models: ['gpt-test'] };
const other = { id: 'other', displayName: 'Other', baseUrl: 'http://127.0.0.1:2/v1', apiKey: 'OTHER_SECRET', models: ['claude-test'], agentApiType: 'anthropic-messages' };
const servers = { library: { type: 'remote', enabled: true, url: 'http://127.0.0.1:3/mcp' }, unrelated: { type: 'remote', url: 'http://127.0.0.1:4/mcp' } };
const profile = { id: 'sources', name: 'Source researcher', instructions: 'Research sources and test counterevidence', providerId: other.id, model: 'claude-test', tools: ['library_search', 'library_fetch'], steps: 10 };
function settings(overrides={}) { return { providers: [primary, other], researchTeam: { enabled: true, decision: 'automatic', agents: [{ ...profile }] }, ...overrides }; }
function config(s=settings(), policy) { return JSON.parse(buildOpenCodeConfig(primary, 'gpt-test', 'readOnly', undefined, '/private/tmp', false, undefined, servers, [], [], undefined, policy, true, true, resolveAgentTeam(s, servers)).configJson); }
test('disabled and legacy settings preserve single-model behavior', () => {
 assert.equal(resolveAgentTeam({}, {}), undefined);
 assert.equal(resolveAgentTeam(settings({researchTeam:{enabled:false,agents:[{}]}}), {}), undefined);
 const c = JSON.parse(buildOpenCodeConfig(primary,'gpt-test','readOnly',undefined,'/private/tmp',false).configJson);
 assert.equal(c.agent, undefined); assert.deepEqual(Object.keys(c.provider),['primary']);
});
test('research agent model is pinned to a separately registered provider; secrets stay out of config', () => {
 const c=config(); const a=c.agent['marginalia-research-sources'];
 assert.equal(a.model,'other/claude-test'); assert.equal(a.mode,'subagent'); assert.equal(a.steps,10);
 assert.equal(c.provider.other.options.apiKey,`{env:${envVarNameFor('other')}}`);
 assert.equal(JSON.stringify(c).includes('OTHER_SECRET'),false); assert.equal(JSON.stringify(c).includes('PRIMARY_SECRET'),false);
 assert.equal(a.permission['*'],'deny'); assert.equal(a.permission.library_search,'allow'); assert.equal(a.permission.library_delete,undefined);
 assert.equal(c.permission.task['marginalia-research-sources'],'allow');
});
test('ask mode gates the named research agents',()=>{
 const s=settings(); s.researchTeam.decision='ask'; assert.equal(config(s).permission.task['marginalia-research-sources'],'ask');
});
test('unavailable models and connectors fail instead of inheriting another model',()=>{
 const s=settings();s.researchTeam.agents[0].model='removed'; assert.throws(()=>resolveAgentTeam(s,servers),/available agent model/);
 assert.throws(()=>resolveAgentTeam(settings(),{}),/enabled connector/);
 assert.throws(()=>selectResearchServers(['library_search'],{library:{enabled:false}}),/enabled connector/);
});
test('tool grants reject wildcards, internal tools and malformed names',()=>{
 for(const tool of ['library_*','*','research_submit_report','marginalia_run_python','library search','task']) assert.throws(()=>validateResearchTools([tool]),/exact external/);
 assert.deepEqual(Object.keys(selectResearchServers(['library_search'],servers)),['library']);
 assert.deepEqual(Object.keys(selectResearchServers(['a_b_search'],{a:{},a_b:{}})),['a_b']);
});
test('isolated research permits only selected external tools and retains delegation denial',()=>{
 const c=config(settings(),{python:false,tools:['library_search']});
 assert.equal(c.agent,undefined); assert.equal(c.permission['*'],'deny'); assert.equal(c.permission.task,'deny');
 assert.equal(c.permission.library_search,'allow');assert.equal(c.permission.library_fetch,undefined);assert.equal(c.permission.research_register_external_source,'allow');
 assert.equal(c.permission.research_inspect_source,'allow');assert.equal(c.permission.research_submit_report,'allow');
 assert.equal(c.permission['library_*'],undefined);
 assert.equal(c.permission.bash,'deny');assert.equal(c.permission.webfetch,'deny');
});
test('provider credential environment collisions fail visibly',()=>{
 const s=settings();s.providers[1]={...other,id:'PRIMARY'};s.researchTeam.agents[0].providerId='PRIMARY';assert.throws(()=>config(s),/conflicting credential/);
});

test('resume keys change with team assignments and remain unchanged when disabled',()=>{
 const s=settings();const before=agentTeamRunKey(s);s.researchTeam.agents[0].steps=40;assert.notEqual(agentTeamRunKey(s),before);s.researchTeam.enabled=false;assert.equal(agentTeamRunKey(s),'');
});
test('unattended commands do not grant an entire research connector',()=>{
 const team=resolveAgentTeam(settings(),servers);team.restrictConnectorTools=true;const c=JSON.parse(buildOpenCodeConfig(primary,'gpt-test','readOnly',undefined,'/private/tmp',false,undefined,servers,[],[],undefined,undefined,true,true,team).configJson);assert.equal(c.permission['library_*'],'deny');assert.equal(c.permission.library_search,'allow');assert.equal(c.agent['marginalia-research-sources'].permission['*'],'deny');
});

test('general teams support many roles and keep legacy research profiles',()=>{
 const s=settings();s.agentTeam={...s.researchTeam,agents:[{...profile,purpose:'writing',tools:[]}]};
 const team=resolveAgentTeam(s,servers);assert.equal(agentTeamSettings(s),s.agentTeam);assert.equal(agentRuntimeName(team.agents[0]),'marginalia-agent-sources');assert.match(agentPrompt(team.agents[0]),/specialist/);assert.doesNotMatch(agentPrompt(team.agents[0]),/Do not delegate further or change files/);
 assert.equal(agentRuntimeName(profile),'marginalia-research-sources');
 for(const purpose of ['research','analysis','writing','review','coding','custom']) {s.agentTeam.agents[0].purpose=purpose;assert.equal(resolveAgentTeam(s,servers).agents[0].purpose,purpose);}
});
test('general tool grants allow file and analysis tools while refusing recursive delegation',()=>{
 validateAgentTools(['read','edit','bash','skill','marginalia_analyze_data','library_search']);assert.deepEqual(Object.keys(selectAgentServers(['read','marginalia_analyze_data','library_search'],servers)),['library']);
 for(const tool of ['task','research_submit_report','library_*'])assert.throws(()=>validateAgentTools([tool]),/exact tool/);
});
test('writer and coder grants cannot override Read Only, Ask First, or shell hard denies',()=>{
 const s=settings();s.agentTeam={...s.researchTeam,agents:[{...profile,purpose:'coding',tools:['read','edit','bash','skill']}]};
 const readOnly=config(s).agent['marginalia-agent-sources'].permission;assert.equal(readOnly.edit,'deny');assert.equal(readOnly.bash,'deny');
 const team=resolveAgentTeam(s,servers);const ask=JSON.parse(buildOpenCodeConfig(primary,'gpt-test','askFirst',undefined,'/private/tmp',false,undefined,servers,[],[],{allowedSkillNames:['review'],blockedSkillDirs:['/off']},undefined,true,true,team).configJson).agent['marginalia-agent-sources'].permission;
 assert.equal(ask.edit,'ask');assert.equal(ask.bash['*'],'ask');assert.ok(Object.values(ask.bash).includes('deny'));assert.equal(ask.read['/off/*'],'deny');assert.equal(ask.skill.review,'allow');assert.equal(ask.skill['*'],'deny');
 const vault=JSON.parse(buildOpenCodeConfig(primary,'gpt-test','vault',undefined,'/private/tmp',false,undefined,servers,[],[],undefined,undefined,true,true,team).configJson).agent['marginalia-agent-sources'].permission;assert.equal(vault.edit,'allow');assert.equal(vault.bash,'deny');
 assert.equal(agentToolPermissions({...profile,tools:['marginalia_run_python']},{marginalia_run_python:'deny'}).marginalia_run_python,'deny');
});
test('disinterested judge is optional, neutral, and cannot edit candidates through native tools',()=>{
 const judge={...profile,purpose:'judge',tools:['read','edit','bash']};
 assert.match(agentPrompt(judge),/disinterested judge/);assert.match(agentPrompt(judge),/Do not manufacture disagreement or force consensus/);assert.match(agentPrompt(judge),/disclose that conflict/);
 const permissions=agentToolPermissions(judge,{read:'allow',edit:'allow',bash:'allow',marginalia_forum_read:'allow'});assert.equal(permissions.edit,'deny');assert.equal(permissions.bash,'deny');assert.equal(permissions.marginalia_forum_read,'allow');
});

test('automatic mixes choose families across gateways and exclude the coordinator at runtime', () => {
 const s=settings({agentTeam:{enabled:true,selection:'automatic',decision:'automatic',agents:[]}});
 s.providers.push({...primary,id:'gateway',models:['openai/gpt-6.1']});
 const team=resolveAgentTeam(s,{});
 assert.equal(team.agents.length,3);
 const filtered=teamForCoordinator(team,primary,'gpt-test');
 assert.equal(filtered.agents.length,1);assert.equal(filtered.agents[0].model,'claude-test');
 assert.equal(filtered.agents[0].purpose,'review');
 assert.equal(modelFamily(primary,'openai/gpt-6.1'),'openai');
 assert.equal(modelFamily(primary,'o3'),'openai');
 assert.equal(modelFamily(primary,'custom-local'),'unknown');
 assert.ok(teamForCoordinator(team,primary,'custom-local').agents.length > 0);
 const one=resolveAgentTeam({...s,providers:[primary]},{});
 assert.equal(teamForCoordinator(one,primary,'gpt-test'),undefined);
 assert.equal(teamForCoordinator(resolveAgentTeam(settings(),servers),primary,'gpt-test').agents[0].id,profile.id);
});
test('automatic mixes include subscription identity and invalidate checkpoints when availability changes',()=>{
 const s=settings({agentTeam:{enabled:true,selection:'automatic',decision:'ask',agents:[]},agentRuntime:{selectedRuntime:'codex'}});
 s.providers=[other];
 const team=resolveAgentTeam(s,{});
 assert.equal(team.agents.length,2);assert.equal(team.decision,'ask');
 assert.equal(teamForCoordinator(team,{runtime:'codex'},'default').agents[0].providerId,'other');
 const before=agentTeamRunKey(s);s.providers=[];assert.notEqual(agentTeamRunKey(s),before);
});

test('one provider can mix families; same-family models are the automatic fallback and people can override',()=>{
 const multi={...primary,models:['gpt-test','gpt-other','claude-test','gemini-test']};
 const s=settings({providers:[multi],agentTeam:{enabled:true,selection:'automatic',decision:'automatic',agents:[]}});
 const team=resolveAgentTeam(s,{});
 assert.deepEqual(teamForCoordinator(team,multi,'gpt-test').agents.map(a=>a.model),['claude-test','gemini-test']);
 multi.models=['gpt-test','gpt-other'];
 assert.deepEqual(teamForCoordinator(resolveAgentTeam(s,{}),multi,'gpt-test').agents.map(a=>a.model),['gpt-other']);
 s.agentTeam.mixPreference='any';
 assert.deepEqual(teamForCoordinator(resolveAgentTeam(s,{}),multi,'gpt-test').agents.map(a=>a.model),['gpt-test','gpt-other']);
 s.agentTeam.mixPreference='models';multi.models.push('claude-test');
 assert.deepEqual(teamForCoordinator(resolveAgentTeam(s,{}),multi,'gpt-test').agents.map(a=>a.model),['gpt-other','claude-test']);
});

test('generated cross-provider teams choose smaller models and preserve family diversity',()=>{
 const s=settings({providers:[primary,
  {...other,models:['claude-opus-test','claude-haiku-test']},
  {...primary,id:'google',models:['gemini-pro-test','gemini-flash-test']},
  {...primary,id:'gateway',models:['openai/gpt-mini-test']}],
  agentTeam:{enabled:true,selection:'automatic',decision:'automatic',mixPreference:'providers',agents:[]}});
 const selected=teamForCoordinator(resolveAgentTeam(s,{}),primary,'gpt-test');
 assert.deepEqual(selected.agents.map(a=>a.model),['claude-haiku-test','gemini-flash-test']);
 assert.equal(new Set(selected.agents.map(a=>a.providerId)).size,2);
 assert.equal(selected.decision,'automatic');
});
test('cross-provider requirement does not silently substitute same-provider or unknown-family reviewers',()=>{
 const multi={...primary,models:['gpt-test','claude-haiku-test']};
 const s=settings({providers:[multi,{...other,models:['custom-small']}],agentTeam:{enabled:true,selection:'automatic',decision:'automatic',mixPreference:'providers',agents:[]}});
 assert.equal(teamForCoordinator(resolveAgentTeam(s,{}),multi,'gpt-test'),undefined);
});
