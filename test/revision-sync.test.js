import test from 'node:test';
import assert from 'node:assert/strict';
import { createRevisionSync } from '../public/revision-sync.js';

test('sincroniza alterações, recarrega o vínculo e preserva o rascunho em conflito', async t => {
  const saved = new Map();
  let local = { items: ['local'] };
  let remote = { revision: 0, items: [] };
  let lastStatus, writes = 0;
  t.mock.method(globalThis, 'fetch', async (_, options) => {
    if (options.method !== 'PUT') return Response.json(remote);
    const { revision, items } = JSON.parse(options.body);
    assert.equal(revision, remote.revision);
    remote = { revision: revision + 1, items };
    writes++;
    return Response.json({ revision: remote.revision });
  });
  globalThis.document = { body: { classList: { contains: () => true } } };
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true, value: { getItem: key => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, value) },
  });
  t.after(() => { delete globalThis.document; delete globalThis.localStorage; });
  const create = () => createRevisionSync({
    path: '/test', key: 'test', read: () => local, apply: value => { local = value; },
    empty: value => !value.items.length, validate: value => Array.isArray(value.items),
    status: message => { lastStatus = message; }, refresh() {},
  });
  await create().sync();
  assert.deepEqual(remote, { revision: 1, items: ['local'] });
  local = { items: ['editado'] };
  const next = create();
  await next.sync();
  assert.deepEqual(remote, { revision: 2, items: ['editado'] });
  await next.sync();
  assert.equal(writes, 2);
  remote = { revision: 3, items: ['outro navegador'] };
  local = { items: ['rascunho'] };
  await next.sync();
  assert.match(lastStatus, /divergem/);
  assert.deepEqual(local.items, ['rascunho']);
  assert.equal(writes, 2);
  await next.sync('load');
  assert.deepEqual(local.items, ['outro navegador']);
});
