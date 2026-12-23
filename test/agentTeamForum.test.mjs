import assert from 'node:assert/strict';
import test from 'node:test';
import {createRequire} from 'node:module';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {tmpdir} from 'node:os';
import esbuild from 'esbuild';
const bundle=path.resolve('.agentTeamForum.test.cjs');
await esbuild.build({stdin:{contents:"export * from './src/agent/teamForum'; export * from './src/agent/workForum';",resolveDir:process.cwd(),loader:'ts'},bundle:true,platform:'node',format:'cjs',outfile:bundle});
const {AgentTeamForum,FORUM_FILE,forumRead,forumModerateTopic,teamTopicTitle}=createRequire(import.meta.url)(bundle);
test.after(()=>rm(bundle,{force:true}));
const writer={id:'writer',name:'Writer',purpose:'writing',providerId:'p',model:'model-a',tools:[],steps:5};
const judge={...writer,id:'judge',purpose:'judge',name:'Judge',model:'model-b'};
const team={decision:'automatic',agents:[writer,judge]};
async function fixture(fn){const root=await mkdtemp(path.join(tmpdir(),'marginalia-team-forum-'));try{await fn(root,await AgentTeamForum.open(root,'test-session',team));}finally{await rm(root,{recursive:true,force:true});}}
const started=(id,agent)=>({type:'toolStarted',toolName:'task',toolCallId:id,args:{subagent_type:`marginalia-agent-${agent}`,description:'Bounded assignment',prompt:'Use the forum topic, complete the requested work and return limitations.'}});
test('forum-backed assignment and judge assessment persist on Node alone',()=>fixture(async(root,log)=>{
 await log.beginTurn('Draft a note and compare two alternatives if needed.');
 log.capture(started('writer-call','writer'));log.capture({type:'toolCompleted',toolName:'task',toolCallId:'writer-call',resultText:'Draft A with evidence and limitations.'});
 log.capture(started('judge-call','judge'));log.capture({type:'toolCompleted',toolName:'task',toolCallId:'judge-call',resultText:'A is better supported on criterion 1; criterion 2 remains unresolved.'});await log.finish();
 const data=await forumRead(path.join(root,FORUM_FILE),{topic:log.topic});
 assert.equal(data.posts.filter(p=>p.kind==='task').length,2);assert.equal(data.posts.filter(p=>p.kind==='result').length,1);const review=data.posts.find(p=>p.kind==='review');assert.equal(review.author,'marginalia-agent-judge');assert.ok(review.replyTo);assert.equal(data.posts.some(p=>p.kind==='decision'),false);
 assert.ok(data.posts.filter(p=>p.kind==='task').every(p=>p.tracked.state==='done'));assert.match(log.guidance(),/do not require Python/);
}));
test('pending task inputs are captured once; failures and interruptions remain blocked',()=>fixture(async(root,log)=>{
 log.capture({type:'toolStarted',toolName:'task',toolCallId:'pending',args:{}});log.capture({...started('pending','writer'),type:'toolInput'});log.capture({...started('pending','writer'),type:'toolInput'});log.capture({type:'toolFailed',toolName:'task',toolCallId:'pending',errorText:'Provider unavailable'});
 log.capture(started('interrupted','judge'));await log.finish();const data=await forumRead(path.join(root,FORUM_FILE),{topic:log.topic});const tasks=data.posts.filter(p=>p.kind==='task');assert.equal(tasks.length,2);assert.ok(tasks.every(p=>p.tracked.state==='blocked'));assert.ok(data.posts.some(p=>p.kind==='handoff'&&p.body.includes('Provider unavailable')));
}));
test('forum persistence failure is surfaced, not replaced with success',()=>fixture(async(root,log)=>{
 await rm(path.join(root,'Marginalia'),{recursive:true,force:true});await writeFile(path.join(root,'Marginalia'),'not a directory');await assert.rejects(log.beginTurn('New request'));
}));
test('long specialist names still give titles within the forum limit, and later turns keep recording',async()=>{
 const longName={...writer,id:'general-purpose-helper-for-first-line-manager-weekly-rollups',purpose:'judge'};
 const root=await mkdtemp(path.join(tmpdir(),'marginalia-team-forum-'));
 try{
  const log=await AgentTeamForum.open(root,'long-session',{decision:'automatic',agents:[longName]});
  const call={type:'toolStarted',toolName:'task',toolCallId:'long',args:{subagent_type:`marginalia-agent-${longName.id}`,description:'Prepare the weekly roll-up for Angela with team progress, risks, decisions and escalations',prompt:'x'}};
  for(const turn of [1,2]){
   await log.beginTurn(`Turn ${turn}: prepare my weekly roll-up for Angela, including team progress, risks, decisions, escalations and my Job Jar.`);
   log.capture({...call,toolCallId:`long-${turn}`});log.capture({type:'toolFailed',toolName:'task',toolCallId:`long-${turn}`,errorText:'Specialist ended'});
   await log.finish();
  }
  const data=await forumRead(path.join(root,FORUM_FILE),{topic:log.topic});
  assert.ok(data.posts.every(p=>p.title.length<=120));
  assert.equal(data.posts.filter(p=>p.kind==='handoff').length,2,'both turns recorded their failed assignment');
 }finally{await rm(root,{recursive:true,force:true});}
});
test('host titles use the configured display name and end at a word boundary',async()=>{
 const helper={...writer,id:'general-purpose-helper-for-first-line-manager-weekly-rollups',name:'General-purpose helper'};
 const root=await mkdtemp(path.join(tmpdir(),'marginalia-team-forum-'));
 try{
  const log=await AgentTeamForum.open(root,'names-session',{decision:'automatic',agents:[helper]});
  log.capture({type:'toolStarted',toolName:'task',toolCallId:'n',args:{subagent_type:`marginalia-agent-${helper.id}`,description:'Prepare the weekly roll-up for Angela with team progress, risks, decisions and escalations',prompt:'x'}});
  log.capture({type:'toolCompleted',toolName:'task',toolCallId:'n',resultText:'Done.'});await log.finish();
  const data=await forumRead(path.join(root,FORUM_FILE),{topic:log.topic});
  const task=data.posts.find(p=>p.kind==='task');
  assert.equal(task.title,'Task for General-purpose helper: Prepare the weekly roll-up for Angela with team progress, risks,…');
  assert.equal(task.author,'coordinator');
  assert.equal(data.posts.find(p=>p.kind==='result').author,`marginalia-agent-${helper.id}`,'the stable role id stays the author');
 }finally{await rm(root,{recursive:true,force:true});}
});
test('an agent title or topic over the limit is shortened, not refused',async()=>{
 const root=await mkdtemp(path.join(tmpdir(),'marginalia-team-forum-'));
 try{
  const {forumPost}=createRequire(import.meta.url)(bundle);
  const {post}=await forumPost(path.join(root,FORUM_FILE),{topic:'Weekly roll-up '.repeat(20),author:'roll-up writer',kind:'note',title:'Summary of everything the team did this week, including progress, risks, decisions, escalations, coaching and the Job Jar for Angela',body:'b'});
  assert.ok(post.title.length<=120&&post.title.endsWith('…'));
  const {topic}=await forumRead(path.join(root,FORUM_FILE),{topic:post.topic});
  assert.ok(topic.title.length<=200&&topic.title.endsWith('…'));
 }finally{await rm(root,{recursive:true,force:true});}
});
test('each conversation gets its own topic, even when ids share a prefix',async()=>{
 const root=await mkdtemp(path.join(tmpdir(),'marginalia-team-forum-'));
 try{
  // Real ids are agent-<Date.now()>; their first 8 characters are the same for years.
  const a=await AgentTeamForum.open(root,'agent-1763768282001',team);const b=await AgentTeamForum.open(root,'agent-1763768999002',team);
  assert.notEqual(a.topic,b.topic);assert.equal((await forumRead(path.join(root,FORUM_FILE),{topic:a.topic})).topic.title,teamTopicTitle('agent-1763768282001'));
  const again=await AgentTeamForum.open(root,'agent-1763768282001',team);assert.equal(again.topic,a.topic,'resuming keeps the same record');
 }finally{await rm(root,{recursive:true,force:true});}
});
test('a closed conversation topic stops recording but never fails the turn',async()=>{
 const root=await mkdtemp(path.join(tmpdir(),'marginalia-team-forum-'));const file=path.join(root,FORUM_FILE);
 try{
  const first=await AgentTeamForum.open(root,'agent-1763768282001',team);
  const id=(await forumRead(file,{topic:first.topic})).topic.id;
  await forumModerateTopic(file,id,'closed');
  const closed=await AgentTeamForum.open(root,'agent-1763768282001',team);
  assert.equal(closed.recording,false);assert.match(closed.guidance(),/closed this topic/);
  await closed.beginTurn('Next request');closed.capture(started('c','writer'));closed.capture({type:'toolCompleted',toolName:'task',toolCallId:'c',resultText:'ok'});await closed.finish();
  const other=await AgentTeamForum.open(root,'agent-1763768999002',team);assert.equal(other.recording,true,'closing one conversation does not close another');
  // Closed while a conversation is running.
  const live=await AgentTeamForum.open(root,'agent-1763769000003',team);await live.beginTurn('First');
  await forumModerateTopic(file,(await forumRead(file,{topic:live.topic})).topic.id,'closed');
  await live.beginTurn('Second');live.capture(started('d','writer'));await live.finish();assert.equal(live.recording,false);
  const posts=(await forumRead(file,{topic:live.topic})).posts;assert.equal(posts.some(p=>p.title.includes('Second')),false);
 }finally{await rm(root,{recursive:true,force:true});}
});
