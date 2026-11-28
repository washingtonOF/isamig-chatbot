import { validateConversationState } from './conversation-context.js';
import { normalizePhone, validConsentDate } from '../public/contact-import.js';

export function validateContacts(contacts,revision){if(!Array.isArray(contacts)||contacts.length>100||!Number.isSafeInteger(revision)||revision<0)return null;const ids=new Set(),phones=new Set(),clean=[];for(const c of contacts){if(!c||typeof c.id!=='string'||c.id.length>120||!c.id||ids.has(c.id)||typeof c.a!=='string'||!c.a.trim()||c.a.length>120||typeof c.b!=='string'||c.b.length>120)return null;ids.add(c.id);const phone=normalizePhone(c.b);if(phone){if(phones.has(phone))return null;phones.add(phone)}const row={id:c.id,a:c.a.trim(),b:c.b,tag:typeof c.tag==='string'?c.tag.slice(0,120):'',optOut:c.optOut===true};if(validConsentDate(c.consentDate))row.consentDate=c.consentDate;clean.push(row)}return clean}
export function validateThreads(threads,revision){if(!Array.isArray(threads)||threads.length<1||threads.length>103||!Number.isSafeInteger(revision)||revision<0)return null;const ids=new Set(),clean=[];for(const t of threads){if(!t||!(typeof t.id==='string'||Number.isSafeInteger(t.id))||String(t.id).length>150||ids.has(String(t.id))||typeof t.name!=='string'||!t.name.trim()||t.name.length>120||!['Automático','Humano','Encerrado'].includes(t.mode)||!['Atendimento inicial','Consulta','Proposta','Fechamento','Fechado'].includes(t.stage)||!Array.isArray(t.messages)||t.messages.length>100)return null;const agentState=t.agentState===undefined?undefined:validateConversationState(t.agentState);if(agentState===null)return null;ids.add(String(t.id));const messages=[];for(const m of t.messages){if(!m||typeof m.sent!=='boolean'||typeof m.text!=='string'||m.text.length>2000)return null;messages.push({sent:m.sent,text:m.text,...(typeof m.campaignKey==='string'&&m.campaignKey.length<=500?{campaignKey:m.campaignKey}:{})})}const notes=t.notes??[];if(!Array.isArray(notes)||notes.length>50||notes.some(n=>!n||typeof n.text!=='string'||!n.text.trim()||n.text.length>1000||typeof n.date!=='string'||n.date.length>40||!Number.isFinite(Date.parse(n.date))))return null;const stageHistory=t.stageHistory??[];const allowedStages=['Atendimento inicial','Consulta','Proposta','Fechamento','Fechado'];if(!Array.isArray(stageHistory)||stageHistory.length>100||stageHistory.some(e=>!e||!allowedStages.includes(e.from)||!allowedStages.includes(e.to)||typeof e.date!=='string'||e.date.length>40||!Number.isFinite(Date.parse(e.date))))return null;if(t.followupAt!=null&&(typeof t.followupAt!=='string'||t.followupAt.length>40||!Number.isFinite(Date.parse(t.followupAt))))return null;clean.push({id:t.id,name:t.name,mode:t.mode,stage:t.stage,optOut:t.optOut===true,...(agentState?{agentState}:{}),messages,notes:notes.map(n=>({text:n.text,date:n.date})),tags:Array.isArray(t.tags)?[...new Set(t.tags.filter(v=>typeof v==='string').map(v=>v.trim().slice(0,40)).filter(Boolean))].slice(0,10):[],priority:t.priority===true,followupAt:t.followupAt??null,stageHistory:stageHistory.map(e=>({from:e.from,to:e.to,date:e.date}))})}return clean}
export function validateCampaigns(campaigns,revision){if(!Array.isArray(campaigns)||campaigns.length>100||!Number.isSafeInteger(revision)||revision<0)return null;const valid=(v,n)=>typeof v==='string'&&v.length<=n;const clean=[];for(const c of campaigns){if(!c||!valid(c.name,120)||!valid(c.message,2000)||!valid(c.date,40)||!Number.isFinite(Date.parse(c.date))||!Number.isSafeInteger(c.count)||c.count<1||c.count>100)return null;const row={name:c.name,message:c.message,date:c.date,count:c.count};if(c.recipients!==undefined){if(!Array.isArray(c.recipients)||c.recipients.length!==c.count)return null;const ids=new Set();row.recipients=[];for(const r of c.recipients){if(!r||!valid(r.id,150)||!r.id||ids.has(r.id)||!valid(r.name,120)||!valid(r.message,2000))return null;ids.add(r.id);row.recipients.push({id:r.id,name:r.name,message:r.message,status:'simulado'})}}if(c.segment!==undefined){
 if(!c.segment||typeof c.segment!=='object'||!valid(c.segment.mailing,120)||!valid(c.segment.tag,120))return null;
 row.segment={mailing:c.segment.mailing,tag:c.segment.tag};
}clean.push(row)}return clean}
export function validateLibrary(items,revision){if(!Array.isArray(items)||items.length>100||!Number.isSafeInteger(revision)||revision<0)return null;const ids=new Set(),clean=[];for(const i of items){if(!i||typeof i.id!=='string'||!i.id||i.id.length>120||ids.has(i.id)||typeof i.a!=='string'||!i.a.trim()||i.a.length>120||typeof i.b!=='string'||!i.b.trim()||i.b.length>2000)return null;ids.add(i.id);clean.push({id:i.id,a:i.a.trim(),b:i.b.trim()})}return clean}

export function validateMailings(mailings, contacts) {
  if (!Array.isArray(mailings) || mailings.length > 30) return null;
  const known = new Set(contacts.map(contact => contact.id));
  const ids = new Set(), names = new Set(), clean = [];
  for (const mailing of mailings) {
    if (!mailing || typeof mailing.id !== 'string' || !mailing.id || mailing.id.length > 120 ||
        ids.has(mailing.id) || typeof mailing.name !== 'string' || !mailing.name.trim() ||
        mailing.name.length > 120 || !Array.isArray(mailing.contactIds) || mailing.contactIds.length > known.size) return null;
    const name = mailing.name.trim(), key = name.toLocaleLowerCase('pt-BR');
    const members = new Set(mailing.contactIds);
    if (names.has(key) || members.size !== mailing.contactIds.length ||
        [...members].some(id => !known.has(id))) return null;
    ids.add(mailing.id);
    names.add(key);
    clean.push({ id: mailing.id, name, contactIds: [...members] });
  }
  return clean;
}

export function preservesOptOuts(previous, next) {
  const retained = new Map(next.filter(contact => contact.optOut).map(contact => [contact.id, normalizePhone(contact.b)]));
  return previous.every(contact => !contact.optOut ||
    (retained.has(contact.id) && retained.get(contact.id) === normalizePhone(contact.b)));
}
