import {test} from 'node:test';
import assert from 'node:assert/strict';
import {previewRestore,restoreTransaction} from '../lib/restore-transaction.js';
const backup=()=>({format:'isamig-lab-backup',version:1,createdAt:'2026-11-28T00:00:00Z',documents:{'settings/agent':null,'lab/contacts':{revision:1,contacts:[]},'lab/conversations':null,'lab/campaigns':null,'lab/knowledge':null,'lab/rules':null}});
function fakeDb(){
 const current={revision:7,contacts:[{id:'old',a:'Anterior',b:'Teste'}]};
 const writes=[];
 return {writes,current,doc:p=>p,async runTransaction(fn){const pending=[];const result=await fn({getAll:async(...refs)=>refs.map(()=>({exists:true,updateTime:{seconds:123,nanoseconds:456},data:()=>current})),create:(p,v)=>pending.push({p,v}),set:(p,v)=>pending.push({p,v})});writes.push(...pending);return result}};
}
test('preview is read only and captures version',async()=>{const db=fakeDb();const p=await previewRestore(db,backup());assert.deepEqual(p.expectedVersions,{'lab/contacts':'123:456'});assert.equal(db.writes.length,0)});
test('restore preserves previous data and increments current revision',async()=>{const db=fakeDb();const p=await previewRestore(db,backup());const result=await restoreTransaction(db,backup(),p.expectedVersions);assert.equal(db.writes.length,3);assert.deepEqual(db.writes[0].v,db.current);assert.equal(db.writes[1].v.revision,8);assert.deepEqual(db.writes[1].v.contacts,[]);assert.deepEqual(result.restored,['lab/contacts'])});
test('version conflict produces no writes',async()=>{const db=fakeDb();await assert.rejects(restoreTransaction(db,backup(),{'lab/contacts':'123:455'}),/RESTORE_CONFLICT/);assert.equal(db.writes.length,0)});
test('missing version is rejected',async()=>{const db=fakeDb();await assert.rejects(restoreTransaction(db,backup(),{}),/INVALID_BACKUP/);assert.equal(db.writes.length,0)});

test('recorded opt-out blocks restore without committing writes',async()=>{
 const db=fakeDb();
 db.current.contacts[0].optOut=true;
 const p=await previewRestore(db,backup());
 await assert.rejects(restoreTransaction(db,backup(),p.expectedVersions),/RESTORE_OPTOUT_REVIEW_REQUIRED/);
 assert.equal(db.writes.length,0);
});
