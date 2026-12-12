import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { mkdtempSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { defaultBinary } from '../lib/icm.js';
import { createStores, scopeOf } from '../lib/stores.js';

let hasIcm = true;
try { execFileSync(defaultBinary(), ['--version']); } catch { hasIcm = false; }

// The real plugin and the real ICM, with a scripted model in place of dsh's.
test('notes go to their own workspace, preferences to the shared store, the chat is untouched', { skip: !hasIcm && 'ICM is not installed' }, async () => {
  const home = process.env.DSH_HOME = mkdtempSync(join(tmpdir(), 'ia-home-'));
  const stub = `export class BlockAssembler{#b=[];push(c){this.#b.push(c)}blocks(){return this.#b}get finish(){return {kind:'stop'}}}export const createUserMessage=m=>({role:'user',...m});`;
  registerHooks({ resolve: (s, c, n) => (s === '@deepseek-ai/dsh-llm' ? { url: `data:text/javascript,${encodeURIComponent(stub)}`, shortCircuit: true } : n(s, c)) });
  const { apply } = await import('../lib/index.js');
  const on = {}, requests = [];
  const answer = [{ kind: 'preference', preference: 'The user wants short replies', quote: 'keep replies short' },
    { kind: 'decision', title: 'Database', status: 'accepted', context: 'A database was needed', decision: 'PostgreSQL', consequences: 'Needs a server', quote: 'use the PostgreSQL database' },
    { kind: 'lesson', mistake: 'Parsed dates by hand', correction: 'Used the library', rule: 'Use the date library for parsing', quote: 'RangeError: Invalid time value' },
    { kind: 'lesson', area: 'coding', applies: 'general', mistake: 'Trusted unchecked input', correction: 'Validated it', rule: 'Validate input at the boundary', quote: 'Invalid time value' },
    { kind: 'practice', area: 'video', applies: 'general', practice: 'Open with the strongest shot', reason: 'It holds attention', quote: 'keep replies short' }].map(o => JSON.stringify(o)).join('\n');
  const workspaces = ['app', 'other'].map(n => ({ path: join(home, n), title: n, sessionIds: [] }));
  apply({ on: (e, f) => { on[e] = f; }, effect: f => { f()(); }, get: () => ({ list: () => workspaces }),
    llm: { async* stream(r) { requests.push(r); yield { type: 'text', text: answer }; } } }, { idleDelayMs: 0 });
  const chat = (id, dir) => {
    const messages = [{ role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: 'Always keep replies short. Here we use the PostgreSQL database.' }] },
      { role: 'tool', content: [{ type: 'text', text: 'RangeError: Invalid time value\n[exit code: 1]' }] }];
    return { status: 'idle', session: { id, header: { cwd: join(home, dir) }, requestHeader: () => ({ config: { provider: 'p', model: 'm' } }), deriveMessages: () => messages, toolHistory: () => [] } };
  };
  const ask = async (agent, text) => {
    const messages = [{ source: { kind: 'user' }, content: [{ type: 'text', text }] }];
    const d = await on['agent/pre-step']({ agent, messages, signal: new AbortController().signal }, async () => ({ kind: 'enter', messages }));
    return d.messages.slice(1).map(m => m.content[0].text).join('\n');
  };
  const a = chat('s1', 'app');
  assert.equal(await ask(a, 'set up the database'), ''); // nothing saved yet
  const result = text => on['tools/result']({ agent: a, name: 'pwsh' }, { isError: false, content: [{ type: 'text', text }] });
  on['agent/status']({ agent: a, status: 'idle' });
  await new Promise(r => setTimeout(r, 100));
  assert.equal(requests.length, 0); // one prompt, nothing learned: no save yet
  result('RangeError: Invalid time value\n[exit code: 1]'); result('ok'); // failed, then worked
  on['agent/status']({ agent: a, status: 'idle' });
  const log = () => { try { return readFileSync(join(home, 'icm-auto', 'log.jsonl'), 'utf8'); } catch { return ''; } };
  for (let i = 0; i < 100 && !log().includes('"save"'); i++) await new Promise(r => setTimeout(r, 50));
  assert.match(log(), /"event":"save"/);
  assert.equal(a.session.deriveMessages().length, 2);
  assert.equal(requests[0].messages.length, 3); // the chat plus the instruction, only in the side request
  const q = 'which database, and how should replies be written?';
  const same = await ask(chat('s2', 'app'), q), other = await ask(chat('s3', 'other'), q), loose = await ask(chat('s4', 'nowhere'), q);
  assert.match(same, /ADR: Database \| Status: accepted \|.*Decision: PostgreSQL/); assert.match(same, /short replies/);
  for (const t of [other, loose]) { assert.doesNotMatch(t, /PostgreSQL/); assert.match(t, /short replies/); }
  // Lessons come with the first prompt of a chat even when no word matches, only in their workspace, and once.
  const next = chat('s5', 'app');
  assert.match(await ask(next, 'hello'), /Rule: Use the date library/);
  assert.doesNotMatch(await ask(next, 'hello'), /date library/);
  assert.doesNotMatch(await ask(chat('s6', 'other'), 'hello'), /date library/);
  // General lessons reach every workspace, only in chats about their area, and once.
  const coder = chat('s7', 'other'), first = await ask(coder, 'fix this python function');
  assert.match(first, /Rule: Validate input/); assert.doesNotMatch(first, /strongest shot|date library/);
  assert.doesNotMatch(await ask(coder, 'another python function'), /Validate input/);
  assert.match(await ask(coder, 'now make a video'), /strongest shot/);
  // The same failure again is found and counted.
  on['tools/result']({ agent: next, name: 'pwsh' }, { content: [{ type: 'text', text: 'RangeError: Invalid time value when parsing a date with the library\n[exit code: 1]' }] });
  await on['agent/pre-step']({ agent: next, messages: [], signal: new AbortController().signal }, async () => ({ kind: 'enter', messages: [] }));
  assert.match(log(), /repeated-mistake/);
  const st = createStores(join(home, 'icm-auto', 'stores'));
  // A note the user deleted is not saved again, although the old conversation still contains it.
  const { createIcm } = await import('../lib/icm.js');
  const icm = createIcm(), appId = scopeOf({ sessionId: 's1', cwd: join(home, 'app'), workspaces }).id, db = st.db(appId);
  const adr = (await icm.all(db)).find(m => m.summary.startsWith('ADR'));
  await icm.forget(db, adr.id); st.reject(appId, adr.summary);
  const saves = () => log().split('"event":"save"').length, before = saves();
  result('RangeError: Invalid time value\n[exit code: 1]'); result('ok');
  on['agent/status']({ agent: a, status: 'idle' });
  for (let i = 0; i < 100 && saves() === before; i++) await new Promise(r => setTimeout(r, 50));
  assert.match(log(), /deleted or corrected by the user/);
  assert.equal((await icm.all(db)).some(m => m.summary.startsWith('ADR')), false);
  assert.equal(st.exists('preferences'), true);
  assert.equal(st.exists(scopeOf({ sessionId: 's3', cwd: join(home, 'other'), workspaces }).id), false);
});
