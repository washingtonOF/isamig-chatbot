import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseContacts } from '../public/contact-import.js';
import { parseExcel } from '../lib/excel-import.js';
import { planImport, segmentContacts } from '../public/mailing.js';
import { validateContacts, validateMailings, preservesOptOuts } from '../lib/storage-validation.js';

const header = 'nome,telefone,autorizacao,data_autorizacao\r\n';
const contacts = [
  { id: 'a', a: 'Pessoa A', b: '(85) 90000-0001', tag: 'Consulta', consentDate: '2020-01-01' },
  { id: 'b', a: 'Pessoa B', b: '5585900000002', tag: 'Consulta', consentDate: '2020-01-01', optOut: true },
  { id: 'c', a: 'Pessoa C', b: '5585900000003', tag: 'Retorno', consentDate: '2020-01-01' },
];
const mailing = { id: 'm', name: 'Carteira', contactIds: ['a', 'b'] };

test('CSV preserva aspas, delimitadores e quebras dentro de uma célula', () => {
  const result = parseContacts('\uFEFF' + header + '"Pessoa; ""A""\r\nTeste",85900000001,sim,2020-01-01\r\n' +
    'Duplicado,5585900000001,sim,2020-01-01');
  assert.equal(result.accepted[0].name, 'Pessoa; "A"\r\nTeste');
  assert.equal(result.rejected[0].line, 4);
  assert.equal(result.rejected[0].duplicate, true);
});

test('Excel aceita telefone numérico e célula de data na primeira aba', async () => {
  const result = await parseExcel(await readFile(new URL('./fixtures/contatos.xlsx', import.meta.url)));
  assert.deepEqual(result.accepted, [{ name: 'Pessoa fictícia Excel', phone: '5585900000001', date: '2020-01-01' }]);
  assert.equal(result.rejected.length, 2);
  assert.equal(result.rejected[0].duplicate, true);
  await assert.rejects(parseExcel(Buffer.from('arquivo inválido')), /Arquivo Excel inválido/);
});

test('importação vincula contatos existentes sem substituir consentimento ou cadastro', () => {
  const rows = [{ name: 'Alterado', phone: '5585900000002', date: '2025-01-01' },
    { name: 'Novo', phone: '5585900000004', date: '2020-01-01' }];
  const plan = planImport(contacts, rows, 'Retorno', () => 'd');
  assert.equal(plan.existing, 1);
  assert.deepEqual(plan.contactIds, ['b', 'd']);
  assert.deepEqual(plan.added, [{ id: 'd', a: 'Novo', b: '5585900000004', tag: 'Retorno', optOut: false, consentDate: '2020-01-01' }]);
  assert.equal(contacts[1].optOut, true);
});

test('segmentação combina mailing e etiqueta e bloqueia descadastro por conversa ou telefone', () => {
  const segment = (all, list, tag, threads = []) => segmentContacts(all, list, tag, threads, () => false).map(contact => contact.id);
  assert.deepEqual(segment(contacts, mailing, 'Consulta'), ['a']);
  assert.deepEqual(segment(contacts, mailing, 'Retorno'), []);
  assert.deepEqual(segment(contacts, null, 'Retorno'), ['c']);
  assert.deepEqual(segment(contacts, mailing, '', [{ id: 'mailing:a', optOut: true }]), []);
  assert.deepEqual(segment([...contacts, { ...contacts[1], id: 'd', b: '85900000002', optOut: false }], null, 'Consulta'), ['a']);
});

test('validação remota rejeita telefones duplicados, vínculos inválidos e remoção de descadastro', () => {
  assert.equal(validateContacts([...contacts, { ...contacts[0], id: 'd', b: '5585900000001' }], 1), null);
  assert.deepEqual(validateMailings([mailing], contacts), [mailing]);
  assert.equal(validateMailings([{ ...mailing, contactIds: ['desconhecido'] }], contacts), null);
  assert.equal(validateMailings([mailing, { ...mailing, id: 'n', name: 'carteira' }], contacts), null);
  assert.equal(preservesOptOuts(contacts, contacts.filter(contact => contact.id !== 'b')), false);
  assert.equal(preservesOptOuts(contacts, contacts.map(contact => ({ ...contact, optOut: false }))), false);
  assert.equal(preservesOptOuts(contacts, contacts), true);
});
