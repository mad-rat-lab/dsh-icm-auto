import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createStores, scopeOf } from '../lib/stores.js';
const base = mkdtempSync(join(tmpdir(), 'ia-'));
const ws = (name, o = {}) => ({ path: join(base, name), title: name, sessionIds: [], ...o });
const day = 86_400_000;
test('scope: workspace, nested workspace, default workspace, no workspace', () => {
  const workspaces = [ws('app', { sessionIds: ['s1'] }), ws(join('app', 'inner')), ws('default-workspace', { title: 'Renamed' })];
  const of = (sessionId, dir) => scopeOf({ sessionId, cwd: join(base, dir), workspaces });
  assert.equal(of('s1', 'elsewhere').id, of('s2', 'app').id);
  assert.notEqual(of('s2', join('app', 'inner')).id, of('s2', 'app').id);
  assert.equal(of('s2', 'app-two').kind, 'chat'); // a similar name is not inside
  assert.equal(of('s3', 'default-workspace').kind, 'chat');
  assert.notEqual(of('s3', 'default-workspace').id, of('s4', 'default-workspace').id);
  assert.equal(scopeOf({ sessionId: 'x', cwd: join(base, 'app') }).id, of('s2', 'app').id); // headless
});
test('cleanup deletes only old, recognised, unused stores', () => {
  const root = join(base, 'stores'), st = createStores(root), now = Date.now();
  const scope = n => scopeOf({ sessionId: n, cwd: '', workspaces: [] });
  const [old, recent, live] = ['old', 'recent', 'live'].map(scope);
  st.touch(old, now - 15 * day); st.touch(recent, now - 13 * day); st.touch(live, now - 40 * day);
  writeFileSync(st.db(old.id), 'x'); writeFileSync(`${st.db(old.id)}.backup-1`, 'x');
  st.touch({ id: 'preferences', kind: 'preferences', label: '' }, now - 90 * day);
  mkdirSync(join(root, 'my-own-folder'));
  mkdirSync(join(root, 'chat-0000000000000000')); // no store.json
  const outside = join(base, 'outside'); mkdirSync(outside);
  writeFileSync(join(outside, 'store.json'), JSON.stringify({ lastUsed: new Date(0).toISOString() }));
  symlinkSync(outside, join(root, 'chat-1111111111111111'), 'junction');
  assert.deepEqual(st.clean(0, new Set(), now), []);
  assert.deepEqual(st.clean(14, new Set([live.id]), now).map(r => r.id), [old.id]);
  assert.equal(existsSync(join(root, old.id)), false);
  for (const id of [recent.id, live.id, 'preferences', 'my-own-folder', 'chat-0000000000000000', 'chat-1111111111111111']) assert.ok(existsSync(join(root, id)), id);
  assert.ok(existsSync(join(outside, 'store.json')));
  st.touch(recent, now); // using a store again resets its clock
  assert.deepEqual(st.clean(14, new Set([live.id]), now + 10 * day), []);
});
