import test from 'node:test';
import assert from 'node:assert/strict';
import {simulate} from '../lib/simulation.js';
const stage='Atendimento inicial';
test('descadastro precede automação',()=>{const r=simulate('Não quero receber mensagens',stage,{rules:[{a:'mensagens',b:'oferta'}]});assert.equal(r.optOut,true);assert.equal(r.handoff,true);assert.equal(r.source,'handoff');assert.notEqual(r.reply,'oferta')});
test('agente desativado preserva etapa',()=>{const r=simulate('Qual o valor?',stage,{enabled:false});assert.equal(r.stage,stage);assert.equal(r.handoff,true)});
test('regra salva tem precedência sobre conhecimento',()=>{const r=simulate('Qual o valor?',stage,{rules:[{a:'valor',b:'regra'}],knowledge:[{a:'valor',b:'base'}]},'firestore');assert.equal(r.reply,'regra');assert.equal(r.stage,'Consulta');assert.equal(r.configurationSource,'firestore')});
test('contratação exige humano',()=>{const r=simulate('Quero contratar',stage,{rules:[{a:'contratar',b:'aprovado'}]});assert.equal(r.handoff,true);assert.equal(r.stage,'Fechamento');assert.notEqual(r.reply,'aprovado')});
