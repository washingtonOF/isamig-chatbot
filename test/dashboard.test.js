import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Script} from 'node:vm';
const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
test('scripts inline do painel possuem sintaxe JavaScript válida',()=>{
 const scripts=[...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)];
 assert.ok(scripts.length>0);
 for(const [i,m] of scripts.entries()) assert.doesNotThrow(()=>new Script(m[1],{filename:'painel-'+i+'.js'}));
});
test('painel preserva controles comerciais essenciais',()=>{
 for(const id of ['customerStage','filterMode','filterPriority','internalNote','followup','quickReply','tagForm']) assert.ok(html.includes('id="'+id+'"'),id);
});

test('painel registra Mailing e Campanhas na navegação',()=>{
 for(const page of ['Mailing','Campanhas'])assert.ok(html.includes("pages['"+page+"']="),page);
});
