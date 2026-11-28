import test from 'node:test';
import assert from 'node:assert/strict';
import {parseContacts} from '../public/contact-import.js';
const header='nome;telefone;autorizacao;data_autorizacao\n';
test('normaliza telefone e rejeita duplicado',()=>{const r=parseContacts(header+'A;85900000001;sim;2020-01-01\nB;5585900000001;sim;2020-01-01');assert.equal(r.accepted.length,1);assert.equal(r.accepted[0].phone,'5585900000001');assert.equal(r.rejected.length,1)});
test('rejeita ausência de autorização',()=>assert.equal(parseContacts(header+'A;85900000001;nao;2020-01-01').accepted.length,0));
test('rejeita data impossível',()=>assert.equal(parseContacts(header+'A;85900000001;sim;2020-02-30').accepted.length,0));
