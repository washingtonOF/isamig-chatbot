import test from 'node:test';
import assert from 'node:assert/strict';
import {classify} from '../lib/commercial-flow.js';
test('consulta avança etapa inicial',()=>assert.equal(classify('Qual o valor?').stage,'Consulta'));
test('contratação exige humano',()=>assert.deepEqual(classify('Quero contratar'),{intent:'contratacao',stage:'Fechamento',handoff:true,optOut:false}));
test('descadastro tem prioridade',()=>assert.equal(classify('Não quero receber mensagens sobre valor').optOut,true));
test('não regride proposta',()=>assert.equal(classify('Qual a taxa?','Proposta').stage,'Proposta'));
test('não confirma venda',()=>assert.notEqual(classify('Quero contratar').stage,'Fechado'));
