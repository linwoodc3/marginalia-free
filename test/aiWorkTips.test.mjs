import test from 'node:test';import assert from 'node:assert/strict';import {mkdtemp,rm} from 'node:fs/promises';import path from 'node:path';import os from 'node:os';import {createRequire} from 'node:module';import esbuild from 'esbuild';
const dir=await mkdtemp(path.join(os.tmpdir(),'ai-work-tips-'));await esbuild.build({entryPoints:['src/services/aiWorkTips.ts'],bundle:true,platform:'node',format:'cjs',outfile:path.join(dir,'tips.cjs')});const {WorkTipSchedule,WORK_TIPS}=createRequire(import.meta.url)(path.join(dir,'tips.cjs'));test.after(()=>rm(dir,{recursive:true,force:true}));
const minute=60_000,start=new Date('2026-11-06T12:00:00Z').getTime();
const context=(now,extra={})=>({active:true,busy:false,obstructed:false,lastActivityAt:now,lastInputAt:now-minute,...extra});
function use(schedule,from,minutes,prefs={},extra={}){let result=null;for(let tick=1;tick<=minutes*2;tick++){const now=from+tick*30_000;result=schedule.poll(now,context(now,extra),prefs);}return result;}
test('no startup reminder; timing counts active use and defers while busy, typing or obstructed',()=>{
 const scheduler=new WorkTipSchedule(start,()=>0);assert.equal(scheduler.poll(start,context(start),{}),null);
 assert.equal(use(scheduler,start,44,{}, {busy:true}),null);const now=start+45*minute;
 assert.equal(scheduler.poll(now,context(now,{busy:true}),{}),null);assert.equal(scheduler.poll(now+30_000,context(now+30_000,{obstructed:true}),{}),null);assert.equal(scheduler.poll(now+minute,context(now+minute,{lastInputAt:now+minute}),{}),null);
 assert.equal(scheduler.poll(now+2*minute,context(now+2*minute),{}).id,'data');
 const idle=new WorkTipSchedule(start,()=>0);assert.equal(use(idle,start,100,{}, {active:false}),null);assert.equal(idle.poll(start+101*minute,context(start+101*minute),{}),null);
 const oldActivity=new WorkTipSchedule(start,()=>0);assert.equal(use(oldActivity,start,100,{}, {lastActivityAt:start}),null);
});
test('global cooldown, two-per-day cap and off switch survive persisted preference state',()=>{
 const scheduler=new WorkTipSchedule(start,()=>0),first=use(scheduler,start,45);let prefs=scheduler.shown(start+45*minute,first,{},context(start+45*minute));
 assert.equal(use(scheduler,start+45*minute,89,prefs),null);
 const second=scheduler.poll(start+135*minute,context(start+135*minute),prefs);assert.equal(second.id,'rules');prefs=scheduler.shown(start+135*minute,second,prefs,context(start+135*minute));
 assert.equal(use(scheduler,start+135*minute,100,prefs),null);
 const reloaded=new WorkTipSchedule(start+240*minute,()=>0);assert.equal(use(reloaded,start+240*minute,100,prefs),null);assert.equal(use(reloaded,start+340*minute,100,{...prefs,enabled:false}),null);
});
test('long-chat reminder is contextual, rate limited and once per conversation; no exact context-limit claim',()=>{
 const scheduler=new WorkTipSchedule(start,()=>0),chat={id:'chat-a',messages:40,characters:1000};assert.equal(use(scheduler,start,9,{}, {chat}),null);scheduler.poll(start+9.5*minute,context(start+9.5*minute,{chat}),{});const tip=scheduler.poll(start+10*minute,context(start+10*minute,{chat}),{});assert.equal(tip.kind,'long-chat');assert(!/token limit|context limit/i.test(tip.body));
 const prefs=scheduler.shown(start+10*minute,tip,{},context(start+10*minute,{chat}));assert.deepEqual(prefs.remindedChats,['chat-a']);assert.equal(use(scheduler,start+10*minute,89,prefs,{chat}),null);assert.notEqual(scheduler.poll(start+100*minute,context(start+100*minute,{chat}),prefs)?.kind,'long-chat');
 const reload=new WorkTipSchedule(start+100*minute,()=>0);assert.equal(use(reload,start+100*minute,10,prefs,{chat}),null);
 const other={id:'chat-b',messages:12,characters:80_000};assert.equal(reload.poll(start+111*minute,context(start+111*minute,{chat:other}),prefs).kind,'long-chat');
});
test('periodic tips rotate and jitter stays in a bounded interval',()=>{
 const slow=new WorkTipSchedule(start,()=>1);assert.equal(use(slow,start,74),null);slow.poll(start+74.5*minute,context(start+74.5*minute),{});assert.equal(slow.poll(start+75*minute,context(start+75*minute),{}).id,WORK_TIPS[0].id);
});
