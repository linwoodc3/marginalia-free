import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {createRequire} from 'node:module';
import esbuild from 'esbuild';
const require=createRequire(import.meta.url);
let JSDOM;try{({JSDOM}=require(process.env.MARGINALIA_JSDOM_MODULE||'jsdom'));}catch{}
test('conversation landmarks: previews, scrolling, keyboard, replay, clearing and disposal',{skip:!JSDOM},async()=>{
 const tmp=await mkdtemp(path.join(os.tmpdir(),'conversation-navigation-'));
 await esbuild.build({entryPoints:['src/ui/conversationNavigator.ts'],bundle:true,platform:'node',format:'cjs',outfile:path.join(tmp,'nav.cjs')});
 const {ConversationNavigator}=require(path.join(tmp,'nav.cjs'));
 const dom=new JSDOM('<div id="area"><div id="messages"></div></div>',{pretendToBeVisual:true});const {window}=dom;const {document}=window;
 const previous=new Map();for(const key of ['document','MutationObserver','requestAnimationFrame','cancelAnimationFrame','matchMedia'])previous.set(key,globalThis[key]);
 Object.assign(globalThis,{document,MutationObserver:window.MutationObserver,requestAnimationFrame:window.requestAnimationFrame.bind(window),cancelAnimationFrame:window.cancelAnimationFrame.bind(window),matchMedia:()=>({matches:true})});
 const area=document.getElementById('area'),messages=document.getElementById('messages');Object.defineProperty(area,'clientHeight',{value:600});area.getBoundingClientRect=()=>({top:0});messages.getBoundingClientRect=()=>({top:0});let lastScroll;
 messages.scrollTo=options=>{lastScroll=options;messages.scrollTop=options.top;messages.dispatchEvent(new window.Event('scroll'));};
 const tick=()=>new Promise(r=>setTimeout(r,140));
 const add=i=>{const row=document.createElement('div');row.className='marginalia-chat-row marginalia-chat-row-user';row.innerHTML='<div class="marginalia-chat-bubble-text"></div>';row.firstChild.textContent=`Question ${i} <img src=x>`;row.getBoundingClientRect=()=>({top:(i-1)*500-messages.scrollTop});messages.append(row);const reply=document.createElement('div');reply.className='marginalia-chat-row marginalia-chat-row-assistant';reply.innerHTML='<div class="marginalia-chat-text"></div>';reply.firstChild.textContent=`Answer ${i}: useful explanation`;messages.append(reply);return row;};
 let nav;
 try{
  nav=new ConversationNavigator(area,messages);assert.equal(area.querySelector('nav').hidden,true);
  add(1);await tick();assert.equal(area.querySelector('nav').hidden,true);
  add(2);const third=add(3);await tick();const buttons=area.querySelectorAll('nav button');assert.equal(buttons.length,3);assert.equal(area.querySelector('nav').hidden,false);
  assert.deepEqual([...buttons].map(b=>b.dataset.near),[undefined,undefined,undefined]);
  assert.equal(buttons[2].hasAttribute('aria-label'),false);assert.equal(buttons[2].hasAttribute('title'),false);assert.match(buttons[2].textContent,/^Message 3: Question 3/);
  buttons[2].focus();assert.deepEqual([...buttons].map(b=>b.dataset.near),['2','1','0']);
  area.querySelector('nav').dispatchEvent(new window.Event('pointerleave'));assert.deepEqual([...buttons].map(b=>b.dataset.near),[undefined,undefined,undefined]);buttons[2].focus();assert.match(area.querySelector('.marginalia-conversation-nav-preview').textContent,/Question 3.*Answer 3/);assert.equal(area.querySelectorAll('img').length,0);
  buttons[2].click();await tick();assert.equal(lastScroll.top,984);assert.equal(lastScroll.behavior,'auto');assert.equal(document.activeElement,third);assert.equal(buttons[2].getAttribute('aria-current'),'location');
  buttons[0].focus();buttons[0].dispatchEvent(new window.KeyboardEvent('keydown',{key:'End',bubbles:true}));assert.equal(document.activeElement,buttons[2]);buttons[2].dispatchEvent(new window.KeyboardEvent('keydown',{key:'Home',bubbles:true}));assert.equal(document.activeElement,buttons[0]);buttons[0].dispatchEvent(new window.KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}));assert.equal(document.activeElement,buttons[1]);buttons[1].dispatchEvent(new window.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));assert.equal(area.querySelector('.marginalia-conversation-nav-preview').hidden,true);
  messages.replaceChildren();await tick();assert.equal(area.querySelector('nav').hidden,true);assert(!area.classList.contains('has-conversation-nav'));add(1);add(2);await tick();assert.equal(area.querySelectorAll('nav button').length,2);
  nav.dispose();nav=null;assert.equal(area.querySelector('nav'),null);add(3);await tick();assert.equal(area.querySelector('nav'),null);
 }finally{nav?.dispose();window.close();for(const [key,value]of previous){if(value===undefined)delete globalThis[key];else globalThis[key]=value;}await rm(tmp,{recursive:true,force:true});}
});
