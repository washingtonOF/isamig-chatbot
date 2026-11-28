import {validateContacts,validateThreads,validateCampaigns,validateLibrary} from './storage-validation.js';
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
  summary[path]={present:true,count:clean.length};
 }
 return {createdAt:data.createdAt,documents:summary};
}
