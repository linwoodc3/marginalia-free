import { App, Modal, Setting, Notice } from 'obsidian';
import { TASKS, taskRequest, normalizeTaskExperience, type TaskDefinition, type TaskExperience, type TaskBrief } from '../services/taskExperience';
import type { RoleProfile } from '../services/roleProfile';

import { t as i18nT } from '../i18n/t';
/** A short brief prepares a request; the person reviews it in the composer before sending. */
export class TaskWorkflowModal extends Modal {
 constructor(app:App, private task:TaskDefinition, private profile:RoleProfile|null, private experience:TaskExperience, private prepare:(request:{shown:string;instructions:string;requiresReview:boolean})=>void) { super(app); }
 onOpen():void {
  this.modalEl.addClass('marginalia-task-modal');
  this.contentEl.createEl('h2',{text:i18nT(this.task.label)});
  this.contentEl.createEl('p',{text:i18nT(this.task.hint)});
  this.contentEl.createEl('p',{text:i18nT('Describe the work. Your attachments stay in chat. The next screen lets you review the request before sending.')});
  const brief:TaskBrief={goal:'',sources:'',audience:'',context:'',consequence:this.task.id==='decide'||this.profile?.derived_role==='executive'?'decision':'routine'};
  let goal!:HTMLTextAreaElement;
  let meetingStage = this.task.id === 'meeting' ? i18nT('Prepare for the meeting.') : ''; 
  new Setting(this.contentEl).setName(i18nT('What do you need?')).addTextArea(t=>{goal=t.inputEl;t.inputEl.rows=3;t.inputEl.setAttribute('aria-label',i18nT('What do you need?'));t.onChange(v=>brief.goal=v);});
  new Setting(this.contentEl).setName(i18nT('Sources or file locations')).setDesc(i18nT('Optional. Attach files in chat, paste notes, or name the files or connected sources to read.')).addTextArea(t=>t.onChange(v=>brief.sources=v));
  new Setting(this.contentEl).setName(i18nT('Audience and purpose')).addText(t=>t.onChange(v=>brief.audience=v));
  if(this.task.id==='meeting') new Setting(this.contentEl).setName(i18nT('Meeting stage')).addDropdown(d=>d.addOptions({before:i18nT('Prepare for a meeting'),after:i18nT('Follow through after a meeting')}).onChange(v=>meetingStage=v==='after'?i18nT('Use meeting notes to close the meeting: record actual decisions and commitments; leave missing owners and dates unknown.'):i18nT('Prepare a meeting brief, agenda and decisions needed.')));
  const details=this.contentEl.createEl('details');details.createEl('summary',{text:i18nT('Context and output template')});
  new Setting(details).setName(i18nT('Period, deadline, constraints or template')).addTextArea(t=>t.onChange(v=>brief.context=v));
  details.createEl('p',{text:i18nT('The report will include:')});
  const sections=details.createEl('ul');for(const section of this.task.sections)sections.createEl('li',{text:i18nT(section)});
  new Setting(this.contentEl).setName(i18nT('How will the result be used?')).setDesc(i18nT('Anyone can choose a higher review level. Your role sets a default, not a restriction.')).addDropdown(d=>d.addOptions({routine:i18nT('Routine working material'),decision:i18nT('Support a consequential decision'),release:i18nT('Prepare something for release')}).setValue(brief.consequence).onChange(v=>brief.consequence=v as TaskBrief['consequence']));
  const review=this.contentEl.createEl('p',{text:i18nT('Decision and release tasks use Ask First unless your access is already read-only. The output stays a draft for human review; this request does not send or publish anything.')});review.setAttribute('role','note');
  new Setting(this.contentEl).addButton(b=>b.setButtonText(i18nT('Prepare request')).setCta().onClick(()=>{
   if(!brief.goal.trim()){new Notice(i18nT('Describe the result you need first.'));goal.focus();return;}
   try{this.prepare(taskRequest(this.task,{...brief,context:[meetingStage,brief.context].filter(Boolean).join('\n')},this.profile,this.experience));this.close();}catch(error){new Notice(i18nT((error as Error).message));}
  })).addButton(b=>b.setButtonText(i18nT('Cancel')).onClick(()=>this.close()));
 }
 onClose():void{this.contentEl.empty();}
}

/** Optional, device-local customization based on responsibilities rather than inferred rank. */
export class TaskPersonalizationModal extends Modal {
 constructor(app:App,private current:TaskExperience,private save:(value:TaskExperience)=>void){super(app);}
 onOpen():void{
  this.modalEl.addClass('marginalia-task-modal');
  this.contentEl.createEl('h2',{text:i18nT('Fit tasks to your work')});
  this.contentEl.createEl('p',{text:i18nT('Optional. Choose what you do regularly. All tasks remain available, regardless of your role. Saved on this device; included in guided task requests sent to your AI service.')});
  const value=normalizeTaskExperience(this.current);
  const priorities=new Set(value.priorities);
  const choices=this.contentEl.createEl('details');choices.open=true;choices.createEl('summary',{text:i18nT('Tasks to put first')});
  for(const task of TASKS)new Setting(choices).setName(i18nT(task.label)).addToggle(t=>t.setValue(priorities.has(task.id)).onChange(on=>{on?priorities.add(task.id):priorities.delete(task.id);}));
  for(const [key,label] of [['produce',i18nT('What do you regularly produce?')],['coordinate',i18nT('What work or people do you coordinate?')],['decisions',i18nT('What decisions do you support?')],['timeCosts',i18nT('What consumes time or repeatedly gets stuck?')]] as const)new Setting(this.contentEl).setName(i18nT(label)).addTextArea(t=>t.setValue(value[key]).onChange(v=>value[key]=v));
  new Setting(this.contentEl).addButton(b=>b.setButtonText(i18nT('Save preferences')).setCta().onClick(()=>{this.save(normalizeTaskExperience({...value,priorities:[...priorities]}));this.close();})).addButton(b=>b.setButtonText(i18nT('Use role defaults')).onClick(()=>{this.save(normalizeTaskExperience(undefined));this.close();})).addButton(b=>b.setButtonText(i18nT('Not now')).onClick(()=>this.close()));
 }
 onClose():void{this.contentEl.empty();}
}

export class TaskChooserModal extends Modal {
 constructor(app:App,private choose:(task:TaskDefinition)=>void,private customize:()=>void){super(app);}
 onOpen():void{
  this.contentEl.createEl('h2',{text:i18nT('Start a work task')});
  for(const task of TASKS)new Setting(this.contentEl).setName(i18nT(task.label)).setDesc(i18nT(task.hint)).addButton(b=>b.setButtonText(i18nT('Start')).onClick(()=>{this.close();this.choose(task);}));
  new Setting(this.contentEl).addButton(b=>b.setButtonText(i18nT('Fit tasks to my work')).onClick(()=>{this.close();this.customize();}));
 }
 onClose():void{this.contentEl.empty();}
}
