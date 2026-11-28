import {test} from 'node:test';
import assert from 'node:assert/strict';
import {inspectBackup} from '../lib/backup-validation.js';
const backup=()=>({format:'isamig-lab-backup',version:1,createdAt:'2026-11-28T00:00:00.000Z',documents:{'settings/agent':{name:'Agente',instructions:'Teste',enabled:true},'lab/contacts':{contacts:[{id:'a',a:'Cliente fictício',b:'Etiqueta'}],revision:1},'lab/conversations':null,'lab/campaigns':null,'lab/knowledge':null,'lab/rules':null}});
test('accepts compatible backup and counts records',()=>{const b=backup();const before=JSON.stringify(b);assert.equal(inspectBackup(b).documents['lab/contacts'].count,1);assert.equal(JSON.stringify(b),before)});
test('rejects unknown version and document paths',()=>{const b=backup();b.version=2;assert.equal(inspectBackup(b),null);b.version=1;b.documents['private/credentials']={};assert.equal(inspectBackup(b),null)});
test('rejects duplicate contact identifiers',()=>{const b=backup();b.documents['lab/contacts'].contacts.push({...b.documents['lab/contacts'].contacts[0]});assert.equal(inspectBackup(b),null)});
test('rejects invalid conversation stage',()=>{const b=backup();b.documents['lab/conversations']={revision:1,threads:[{id:1,name:'Teste',mode:'Humano',stage:'Inválida',messages:[]}]};assert.equal(inspectBackup(b),null)});
test('rejects invalid revision and malformed agent',()=>{const b=backup();b.documents['lab/contacts'].revision=-1;assert.equal(inspectBackup(b),null);b.documents['lab/contacts'].revision=1;b.documents['settings/agent'].enabled='true';assert.equal(inspectBackup(b),null)});
test('rejects mismatched campaign recipients',()=>{const b=backup();b.documents['lab/campaigns']={revision:1,campaigns:[{name:'Teste',message:'Olá',date:b.createdAt,count:2,recipients:[]}]};assert.equal(inspectBackup(b),null)});

test('mantém compatibilidade com carteiras legadas e valida vínculos no backup',()=>{
 const data=backup(), book=data.documents['lab/contacts'];
 assert.equal(inspectBackup(data).documents['lab/contacts'].mailingCount,undefined);
 book.mailings=[{id:'m',name:'Retornos',contactIds:['a']}];
 assert.equal(inspectBackup(data).documents['lab/contacts'].mailingCount,1);
 book.mailings[0].contactIds=['ausente'];
 assert.equal(inspectBackup(data),null);
});

test('backup preserva resumo booleano do agente por conversa e rejeita valores inválidos', async () => {
 const {prepareRestore}=await import('../lib/backup-validation.js');
 const data=backup();
 const thread={id:'t',name:'Cliente fictício',mode:'Automático',stage:'Consulta',messages:[],
  agentState:{objectiveKnown:true,introduced:true,timingKnown:false,askedObjective:true,askedTiming:false,private:'omitido'}};
 data.documents['lab/conversations']={revision:1,threads:[thread]};
 const restored=prepareRestore(data).documents['lab/conversations'].threads[0];
 assert.equal(restored.agentState.objectiveKnown,true);
 assert.equal(restored.agentState.private,undefined);
 thread.agentState.timingKnown='sim';
 assert.equal(inspectBackup(data),null);
});
