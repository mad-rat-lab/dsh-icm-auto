import test from 'node:test';
import assert from 'node:assert/strict';
import { acceptItems, areasOf, failureOf, namesProject, topicOf } from '../lib/text.js';
const out = 'Traceback\nKeyError: name\n[exit code: 1]';
const lesson = quote => JSON.stringify({ kind: 'lesson', mistake: 'Read row["name"] without a check', correction: 'row.get("name")', rule: 'Use .get() for optional columns', quote });
test('a failed command is recognised by its exit code', () => {
  assert.match(failureOf(out), /KeyError/);
  assert.equal(failureOf('done\n[exit code: 0]'), '');
  assert.equal(failureOf('[exit code: 1]'), ''); // grep without a match
  assert.equal(failureOf('all good'), '');
  assert.equal(failureOf('Refused', true), 'Refused');
});
test('a lesson must quote a real failure or the user', () => {
  const chat = `No, optional columns can be missing. ${out} I think this could be nicer.`, user = 'No, optional columns can be missing.', failureText = out;
  const kept = quote => acceptItems(lesson(quote), chat, user, { failureText }).kept.length;
  assert.equal(kept('KeyError: name'), 1);
  assert.equal(kept('optional columns can be missing'), 1);
  assert.equal(kept('I think this could be nicer'), 0);
});
test('a practice must quote the user', () => {
  const p = quote => JSON.stringify({ kind: 'practice', area: 'Video', applies: 'general', practice: 'Cut on the beat', reason: 'It feels tighter', quote });
  const chat = 'I love the cuts on the beat. Assistant: the pacing is perfect now.', user = 'I love the cuts on the beat.';
  const r = acceptItems([p('love the cuts on the beat'), p('the pacing is perfect now')].join('\n'), chat, user);
  assert.equal(r.kept.length, 1);
  assert.equal(topicOf('practice', 'App', r.kept[0].data), 'general-video');
});
test('only notes without project details are shared', () => {
  const one = o => acceptItems(JSON.stringify({ ...JSON.parse(lesson('KeyError: name')), area: 'coding', ...o }), out, '', { failureText: out, project: 'parcel-tracker' }).kept[0].data.applies;
  assert.equal(one({ applies: 'general' }), 'general');
  assert.equal(one({}), 'project');
  assert.equal(one({ applies: 'general', rule: 'Check columns in Parcel Tracker' }), 'project');
  assert.equal(namesProject('Cache calls in video_api', 'video-api'), true); // a project named after an area
  for (const t of ['Edit C:\\work\\a', 'Fix src/db.js first', 'See /home/me/x']) assert.equal(namesProject(t, ''), true, t);
  for (const t of ['Use .get() for optional columns', 'Keep read/write apart', 'Cut on the beat']) assert.equal(namesProject(t, 'video'), false, t);
  assert.equal(topicOf('lesson', 'App', { applies: 'project', area: 'coding' }), 'lessons-app');
});
test('areas of a prompt', () => {
  assert.deepEqual(areasOf('make a short video with captions'), ['video']);
  assert.ok(areasOf('fix the bug in app.py').includes('coding'));
  assert.deepEqual(areasOf('hello there'), []);
  assert.deepEqual(areasOf('help with my cooking', ['cooking']), ['cooking']);
});
