import {prepareRestore} from './backup-validation.js';
import {randomUUID} from 'node:crypto';
export async function restoreTransaction(db,backup,expectedVersions){
 const prepared=prepareRestore(backup);
 if(!prepared||!expectedVersions||typeof expectedVersions!=='object')throw new Error('INVALID_BACKUP');
 const paths=Object.keys(prepared.documents);
 if(!paths.length||paths.some(p=>!Object.hasOwn(expectedVersions,p)))throw new Error('INVALID_BACKUP');
 const refs=paths.map(p=>db.doc(p));
 const recoveryId=randomUUID();
 return db.runTransaction(async tx=>{
  const snaps=await tx.getAll(...refs);
  for(let i=0;i<paths.length;i++){
   const actual=documentVersion(snaps[i]);
   if(actual!==expectedVersions[paths[i]])throw new Error('RESTORE_CONFLICT');
  }
  const now=new Date().toISOString();
  for(let i=0;i<paths.length;i++){
   const path=paths[i],snap=snaps[i],previous=snap.exists?snap.data():null;
   if(snap.exists)tx.create(db.doc('recovery/'+recoveryId+'/documents/'+path.replace('/','_')),previous);
   const next={...prepared.documents[path],updatedAt:now};
   // Never silently restore over a collection containing recorded opt-outs.
   if(path==='lab/contacts'||path==='lab/conversations'){
    const field=path==='lab/contacts'?'contacts':'threads';
    if(previous?.[field]?.some(item=>item.optOut===true))throw new Error('RESTORE_OPTOUT_REVIEW_REQUIRED');
   }
   if(path!=='settings/agent'){
    const revision=previous?.revision??0;
    if(!Number.isSafeInteger(revision)||revision<0||revision>=Number.MAX_SAFE_INTEGER)throw new Error('INVALID_REVISION');
    next.revision=revision+1;
   }
   tx.set(refs[i],next);
  }
  tx.create(db.doc('recovery/'+recoveryId),{createdAt:now,paths,previouslyAbsent:paths.filter((p,i)=>!snaps[i].exists)});
  return {recoveryId,restored:paths};
 });
}

export function documentVersion(snap){
 if(!snap.exists)return null;
 return String(snap.updateTime.seconds)+':'+String(snap.updateTime.nanoseconds);
}
export async function previewRestore(db,backup){
 const prepared=prepareRestore(backup);
 if(!prepared)throw new Error('INVALID_BACKUP');
 const paths=Object.keys(prepared.documents);
 if(!paths.length)throw new Error('INVALID_BACKUP');
 return db.runTransaction(async tx=>{
  const snaps=await tx.getAll(...paths.map(p=>db.doc(p)));
  return {summary:prepared.summary,expectedVersions:Object.fromEntries(paths.map((p,i)=>[p,documentVersion(snaps[i])])),affectedPaths:paths};
 },{readOnly:true});
}
