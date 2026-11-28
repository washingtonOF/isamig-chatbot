import test from 'node:test';
import assert from 'node:assert/strict';
import {respond} from '../lib/response-engine.js';
test('rejects invalid messages',()=>{for(const value of [null,'',' '.repeat(3),'a'.repeat(2001)])assert.throws(()=>respond(value),TypeError)});
test('human handoff overrides rules',()=>assert.equal(respond('Quero um atendente',{rules:[{a:'atendente',b:'automatic'}]}).handoff,true));
test('disabled agent hands off',()=>assert.equal(respond('Olá',{enabled:false}).handoff,true));
test('rules precede knowledge and ignore accents',()=>assert.equal(respond('Informação',{rules:[{a:'informacao',b:'rule'}],knowledge:[{a:'informação',b:'knowledge'}]}).reply,'rule'));
test('knowledge fallback',()=>assert.equal(respond('Qual o horário?',{knowledge:[{a:'horário',b:'9h'}]}).source,'knowledge'));
test('generic fallback',()=>assert.equal(respond('Olá').source,'fallback'));
