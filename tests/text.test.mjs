import test from 'node:test';
import assert from 'node:assert/strict';
import { acceptItems, currentOnly, duplicate, hasSecret, relevant, renderNotes, topicOf } from '../lib/text.js';
const fact = o => JSON.stringify({ kind: 'fact', source: 'user', fact: 'The project uses PostgreSQL 16', quote: 'we use PostgreSQL 16', keywords: ['db'], ...o });
const adr = o => JSON.stringify({ kind: 'decision', title: 'Database', status: 'accepted', context: 'SQLite or PostgreSQL', decision: 'PostgreSQL, for concurrency', consequences: 'Needs a server', quote: 'we use PostgreSQL 16', ...o });
const fix = o => JSON.stringify({ kind: 'fix', code: 'src/db.js connect()', error: 'ECONNREFUSED 5432', fix: 'Start the server first', reason_trace: 'Refused port -> no listener -> server was down', quote: 'ECONNREFUSED 5432', ...o });
const user = 'we use PostgreSQL 16 here. Please keep replies short.';
const chat = `${user} Assistant: you love verbose logs. src/db.js failed with ECONNREFUSED 5432. key sk-abcdefghijklmnop1234`;
const whys = (...lines) => acceptItems(lines.join('\n'), chat, user).dropped.map(d => d.why);
test('each kind is written in its fixed format', () => {
  const r = acceptItems([adr(), fix(), fact({ source: 'src/db.js', fact: 'It opens the pool' })].join('\n'), chat, user);
  assert.deepEqual(r.kept.map(k => k.note), [
    'ADR: Database | Status: accepted | Context: SQLite or PostgreSQL | Decision: PostgreSQL, for concurrency | Consequences: Needs a server',
    'Code: src/db.js connect() | Error: ECONNREFUSED 5432 | Fix: Start the server first | Reason trace: Refused port -> no listener -> server was down',
    'Source: src/db.js | Fact: It opens the pool']);
});
test('no limit on the number of items, and a cut-off answer loses only its last line', () => {
  const words = 'alpha bravo carbon delta echo foxtrot golf hotel india juliet kilo lima'.split(' ');
  const r = acceptItems(`${words.map((w, i) => fact({ fact: `${w} ${w}x ${w}y listens on ${9000 + i}` })).join('\n')}\n{"kind":"fact","source":"us`, chat, user);
  assert.equal(r.kept.length, 12); assert.deepEqual(r.dropped.map(d => d.why), ['not JSON']);
});
test('incomplete, unproven, unsafe and repeated items are dropped', () => {
  assert.deepEqual(whys(fact(), fact({ fact: 'The project uses postgresql 16.' })), ['duplicate']);
  assert.deepEqual(whys(fact({ quote: 'we use MySQL 8 now' })), ['quote not in the chat']);
  assert.deepEqual(whys(fact({ source: 'config/prod.yml' })), ['source not in the chat']);
  assert.deepEqual(whys(fix({ reason_trace: '' })), ['missing reason_trace']);
  assert.deepEqual(whys(adr({ status: 'proposed' })), ['decision not accepted']);
  assert.deepEqual(whys(fact({ kind: 'opinion' })), ['unknown kind']);
  const r = acceptItems(fix({ fix: 'Use sk-abcdefghijklmnop1234' }), chat, user);
  assert.equal(r.kept.length, 0); assert.ok(!JSON.stringify(r).includes('sk-abc'));
  assert.equal(acceptItems('NONE', chat).kept.length, 0);
});
test('a preference needs the user\'s own words', () => {
  const p = (preference, quote) => JSON.stringify({ kind: 'preference', preference, quote });
  assert.deepEqual(whys(p('Verbose logs', 'you love verbose logs')), ["not in the user's words"]);
  assert.equal(acceptItems(p('Short replies', 'keep replies short'), chat, user).kept.length, 1);
});
test('only the newest decision under a title is shown', () => {
  const m = (id, title, created_at) => ({ id, created_at, raw_excerpt: JSON.stringify({ title }) });
  assert.deepEqual(currentOnly([m(1, 'Database', '2026-01-01'), m(2, 'database', '2026-02-01'), m(3, 'Cache', '2026-01-01'), { id: 4 }]).map(x => x.id), [2, 3, 4]);
});
test('secrets', () => {
  for (const s of ['password: hunter2', 'token=abc123', 'Bearer abcdefghijklmnop', 'ghp_abcdefghijklmnop1234']) assert.equal(hasSecret(s), true, s);
  for (const s of ['Tokens are cheap to count', 'The password page is at /login']) assert.equal(hasSecret(s), false, s);
});
test('relevance and duplicates', () => {
  const m = { summary: 'The test database is PostgreSQL', keywords: ['db'] };
  assert.equal(relevant('which database do we use?', m), true);
  assert.equal(relevant('what is the weather for the day', m), false);
  assert.equal(relevant('please refactor the login page header component to use the database styles from theme', m), false);
  assert.equal(duplicate('The test database is PostgreSQL', 'Test database is PostgreSQL.'), true);
  assert.equal(duplicate('The test database is PostgreSQL', 'The test database is MySQL'), false);
});
test('notes are bounded and topics named', () => {
  const ms = Array.from({ length: 9 }, (_, i) => ({ topic: 't', summary: `${i} ${'x'.repeat(300)}` }));
  assert.ok(renderNotes(ms, 1000).length < 1400);
  assert.equal(renderNotes([], 1000), '');
  assert.equal(topicOf('decision', 'My App'), 'decisions-my-app');
});
