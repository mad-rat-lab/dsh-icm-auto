import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createApi } from '../lib/api.js';
import { createIcm, defaultBinary } from '../lib/icm.js';
import { createStores, scopeOf } from '../lib/stores.js';
import { duplicate, layout, topicOf } from '../lib/text.js';

let hasIcm = true;
try { execFileSync(defaultBinary(), ['--version']); } catch { hasIcm = false; }

test('read, edit, delete and undo with the real ICM', { skip: !hasIcm && 'ICM is not installed' }, async () => {
  const stores = createStores(mkdtempSync(join(tmpdir(), 'ia-api-'))), icm = createIcm();
  const scope = scopeOf({ sessionId: 's', cwd: join(tmpdir(), 'app') });
  const api = createApi({ icm, stores, places: () => ({ places: [], used: [] }) });
  assert.deepEqual(await api.stores(), []);
  assert.deepEqual(await api.notes({ store: scope.id }), []);
  const add = async (s, data, keywords = ['k']) => { stores.touch(s); await icm.store(stores.db(s.id), { topic: topicOf(data.kind, 'app', data), note: layout(data.kind, data), importance: 'high', keywords, data }); };
  await add(scope, { kind: 'fact', source: 'user', fact: 'The API listens on port 5432' });
  await add({ id: 'general', kind: 'general', label: '' }, { kind: 'lesson', area: 'coding', applies: 'general', mistake: 'a', correction: 'b', rule: 'c' });
  assert.deepEqual((await api.stores()).map(s => s.kind).sort(), ['general', 'workspace']);
  assert.ok((await api.stores()).every(s => !('db' in s)));

  const [n] = await api.notes({ store: scope.id });
  assert.equal(n.data.fact, 'The API listens on port 5432');
  await assert.rejects(api.edit({ store: scope.id, id: n.id, fields: { source: 'user', fact: ' ' } }), /needs some text/);
  await assert.rejects(api.edit({ store: scope.id, id: n.id, fields: { source: 'user', fact: 'password: hunter2' } }), /password/);
  assert.equal((await api.notes({ store: scope.id }))[0].id, n.id); // a refused edit changes nothing
  await api.edit({ store: scope.id, id: n.id, fields: { source: 'user', fact: 'The "API" listens\non port 6000 & -x' }, keywords: ['port', 'a,b'] });
  const after = await api.notes({ store: scope.id });
  assert.equal(after.length, 1);
  assert.equal(after[0].data.fact, 'The "API" listens\non port 6000 & -x');
  assert.equal(after[0].data.editedBy, 'user');
  assert.deepEqual(after[0].keywords, ['port', 'a b']);
  assert.equal(after[0].topic, n.topic); assert.equal(after[0].importance, 'high');
  await assert.rejects(api.edit({ store: scope.id, id: n.id, fields: {} }), /changed or deleted/);
  // The corrected text is not saved again from the old conversation.
  assert.ok(stores.rejected(scope.id).some(t => duplicate(t, n.text)));

  await api.remove({ store: scope.id, id: after[0].id });
  assert.equal((await api.notes({ store: scope.id })).length, 0);
  assert.equal(stores.rejected(scope.id).length, 2);
  await api.undo({ id: after[0].id });
  assert.equal((await api.notes({ store: scope.id }))[0].data.fact, after[0].data.fact);
  assert.equal(stores.rejected(scope.id).length, 1);
  await assert.rejects(api.undo({ id: after[0].id }), /no longer/);

  const [g] = await api.notes({ store: 'general' });
  await api.edit({ store: 'general', id: g.id, fields: { mistake: 'a', correction: 'b', rule: 'c', area: 'Video' } });
  assert.equal((await api.notes({ store: 'general' }))[0].topic, 'general-video');
});
test('only known databases can be opened', async () => {
  const stores = createStores(mkdtempSync(join(tmpdir(), 'ia-known-')));
  for (const id of ['../x', '..', 'C:\\x', 'chat-0000000000000000', '', null, {}]) assert.equal(stores.known(id), undefined);
  const api = createApi({ icm: createIcm(), stores, places: () => ({}) });
  await assert.rejects(api.remove({ store: '../x', id: '1' }), /no longer exists/);
});
test('a changed number is not a duplicate', () => {
  const long = n => `Source: src/server.js | Fact: The public API server of the project listens on local port ${n} by default`;
  assert.equal(duplicate(long(5432), long(6000)), false);
  assert.equal(duplicate(long(5432), long(5432)), true);
});
