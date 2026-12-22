import { Notice } from 'obsidian';
import type { WorkTip } from './aiWorkTips';
import { t } from '../i18n/t';
/** Quiet, non-modal, and never takes keyboard focus. */
export function showWorkTip(tip:WorkTip,onDisable:()=>void):Notice {
 const fragment=document.createDocumentFragment(),root=document.createElement('div');root.className='marginalia-work-tip';
 const kicker=document.createElement('div');kicker.className='marginalia-work-tip-kicker';kicker.textContent=t('AI at work');
 const title=document.createElement('strong');title.textContent=tip.title;
 const body=document.createElement('p');body.textContent=tip.body;
 const actions=document.createElement('div');actions.className='marginalia-work-tip-actions';
 const dismiss=document.createElement('button');dismiss.textContent=t('Got it');dismiss.type='button';
 const disable=document.createElement('button');disable.textContent=t('Turn off tips');disable.type='button';
 actions.append(dismiss,disable);root.append(kicker,title,body,actions);fragment.append(root);
 const notice=new Notice(fragment,18_000);notice.noticeEl.setAttribute('aria-live','polite');notice.noticeEl.setAttribute('role','status');
 dismiss.onclick=()=>notice.hide();disable.onclick=()=>{onDisable();notice.hide();};
 return notice;
}
