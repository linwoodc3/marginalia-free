/** Local timing and counts only. No message text is stored or sent by this feature. */
export interface WorkTipPreferences { enabled?: boolean; lastShownAt?: number; shownDay?: string; shownToday?: number; nextTipIndex?: number; remindedChats?: string[] }
export interface WorkTipContext { active: boolean; busy: boolean; obstructed: boolean; lastActivityAt: number; lastInputAt: number; chat?: { id: string; messages: number; characters: number } }
export interface WorkTip { id: string; title: string; body: string; kind: 'periodic'|'long-chat' }
const MINUTE=60_000;
export const WORK_TIPS: readonly WorkTip[] = [
 {id:'data',title:'Before sharing work material',body:'Check that this tool and the information you include are allowed under your organization’s rules. Share only the details the task needs.',kind:'periodic'},
 {id:'rules',title:'Know the rules for this task',body:'Use your organization’s current guidance for approved tools, sensitive information and required review. If a rule is unclear, check it before proceeding.',kind:'periodic'},
 {id:'sources',title:'Open the evidence',body:'For a claim that matters, open the cited source and check that it supports the wording, numbers and date. A confident answer is not a verification.',kind:'periodic'},
 {id:'frame',title:'Make the next request concrete',body:'Tell the assistant who the work is for, what you need to do with it, and what a useful result must include. A small example can help.',kind:'periodic'},
 {id:'judgment',title:'Keep the final judgment yours',body:'Ask what is uncertain and what evidence could change the answer. Review important decisions and external messages before acting on them.',kind:'periodic'},
 {id:'attachments',title:'Check the context you are sharing',body:'Attachments and earlier messages can contain details beyond the immediate task. Check what is included and remove information that is unnecessary or not permitted.',kind:'periodic'},
];
const LONG_CHAT: WorkTip={id:'long-chat',title:'This chat has covered a lot',body:'If the task is changing direction, ask for a short handoff with decisions, sources and open work before starting a fresh chat. Keep the original chat for reference.',kind:'long-chat'};
const day=(now:number)=>{const d=new Date(now);return `${d.getFullYear()}-${d.getMonth()+1}-${d.getDate()}`;};
export class WorkTipSchedule {
 private activeMs=0;
 private nextPeriodicMs:number;
 private lastTick:number;
 constructor(now:number,private random:()=>number=Math.random){this.lastTick=now;this.nextPeriodicMs=this.interval();}
 private interval(){return (45+Math.max(0,Math.min(1,this.random()))*30)*MINUTE;}
 poll(now:number,context:WorkTipContext,preferences:WorkTipPreferences):WorkTip|null {
  const elapsed=Math.max(0,Math.min(30_000,now-this.lastTick));this.lastTick=now;
  if(preferences.enabled===false){this.activeMs=0;this.nextPeriodicMs=this.interval();return null;}
  if(!context.active||now-context.lastActivityAt>2*MINUTE)return null;
  this.activeMs+=elapsed;
  if(context.busy||context.obstructed||now-context.lastInputAt<45_000)return null;
  if(preferences.lastShownAt!=null&&now-preferences.lastShownAt<90*MINUTE)return null;
  if(preferences.shownDay===day(now)&&(preferences.shownToday??0)>=2)return null;
  const chat=context.chat,long=chat&&(chat.messages>=40||(chat.messages>=12&&chat.characters>=80_000));
  if(long&&this.activeMs>=10*MINUTE&&!preferences.remindedChats?.includes(chat.id))return LONG_CHAT;
  if(this.activeMs<this.nextPeriodicMs)return null;
  return WORK_TIPS[(preferences.nextTipIndex??0)%WORK_TIPS.length];
 }
 shown(now:number,tip:WorkTip,preferences:WorkTipPreferences,context:WorkTipContext):WorkTipPreferences {
  this.nextPeriodicMs=this.activeMs+this.interval();
  return {...preferences,lastShownAt:now,shownDay:day(now),shownToday:preferences.shownDay===day(now)?(preferences.shownToday??0)+1:1,nextTipIndex:(preferences.nextTipIndex??0)+(tip.kind==='periodic'?1:0),remindedChats:tip.kind==='long-chat'&&context.chat?[...(preferences.remindedChats??[]).filter(id=>id!==context.chat!.id),context.chat.id].slice(-30):preferences.remindedChats};
 }
}
