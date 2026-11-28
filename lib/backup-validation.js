import {validateContacts,validateThreads,validateCampaigns,validateLibrary,validateMailings} from './storage-validation.js';
const schemas={'lab/contacts':['contacts',validateContacts],'lab/conversations':['threads',validateThreads],'lab/campaigns':['campaigns',validateCampaigns],'lab/knowledge':['items',validateLibrary],'lab/rules':['items',validateLibrary]};
export function inspectBackup(data){
 if(!data||data.format!=='isamig-lab-backup'||data.version!==1||typeof data.createdAt!=='string'||!Number.isFinite(Date.parse(data.createdAt))||!data.documents||typeof data.documents!=='object'||Array.isArray(data.documents))return null;
 const paths=['settings/agent',...Object.keys(schemas)];
 if(Object.keys(data.documents).length!==paths.length||paths.some(p=>!Object.hasOwn(data.documents,p)))return null;
 const summary={};
 for(const path of paths){
  const doc=data.documents[path];
  if(doc===null){summary[path]={present:false,count:0};continue}
  if(!doc||typeof doc!=='object'||Array.isArray(doc))return null;
  if(path==='settings/agent'){
   if(typeof doc.name!=='string'||!doc.name.trim()||doc.name.length>120||typeof doc.instructions!=='string'||doc.instructions.length>4000||typeof doc.enabled!=='boolean')return null;
   summary[path]={present:true,count:1};continue;
  }
  const [field,validate]=schemas[path];
  const clean=validate(doc[field],doc.revision);
  if(clean===null)return null;
  if(path==='lab/contacts' && doc.mailings!==undefined){
   const mailings=validateMailings(doc.mailings,clean);
   if(mailings===null)return null;
   summary[path]={present:true,count:clean.length,mailingCount:mailings.length};
   continue;
  }
  summary[path]={present:true,count:clean.length};
 }
 return {createdAt:data.createdAt,documents:summary};
}

export function prepareRestore(data){
 const summary=inspectBackup(data);
 if(!summary)return null;
 const documents={};
 for(const [path,info] of Object.entries(summary.documents)){
  if(!info.present)continue;
  const doc=data.documents[path];
  if(path==='settings/agent'){documents[path]={name:doc.name.trim(),instructions:doc.instructions,enabled:doc.enabled};continue}
  const [field,validate]=schemas[path];
  documents[path]={[field]:validate(doc[field],doc.revision)};
  if(path==='lab/contacts' && doc.mailings!==undefined)documents[path].mailings=validateMailings(doc.mailings,documents[path].contacts);
 }
 return {summary,documents};
}
