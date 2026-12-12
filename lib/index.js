/**
 * Automatic ICM memory.
 *  - Lookup: before the first step of every prompt (and after a failed tool call) the plugin searches ICM
 *    itself and adds the few matching notes, each at most once per chat.
 *  - Save: every few prompts or steps the cached conversation is sent again with one extra instruction.
 *    The answer goes to ICM only. Nothing is appended to the session, so the chat's context does not grow,
 *    and as the request extends the chat's own prefix, the server's cache of the chat stays useful.
 */
import { appendFileSync, mkdirSync } from 'node:fs';
import { basename, join } from 'node:path';
import { homedir } from 'node:os';
import { BlockAssembler, createUserMessage } from '@deepseek-ai/dsh-llm';
import { createApi, serve } from './api.js';
import { createIcm } from './icm.js';
import { createStores, scopeOf } from './stores.js';
import { FORMATS, SAVE_INSTRUCTION, acceptItems, areasOf, currentOnly, duplicate, failureOf, hasSecret, relevant, renderNotes, topicOf } from './text.js';

export const name = 'icm-auto';
export const inject = ['agents', 'llm'];
const SOURCE = 'icm-auto';
const DEFAULTS = { savePrompts: 5, saveSteps: 15, recallLimit: 4, lessonLimit: 5, recallChars: 2400, saveMaxTokens: 8000, saveTimeoutMs: 120000, idleDelayMs: 1500, binary: undefined, scope: 'workspace', sharedPreferences: true, sharedLessons: true, cleanupDays: 14, db: '' };
const PREFERENCES = { id: 'preferences', kind: 'preferences', label: 'all workspaces' };
const GENERAL = { id: 'general', kind: 'general', label: 'all workspaces' };

const textOf = content => (Array.isArray(content) ? content : []).map(b => (b?.type === 'text' ? b.text ?? '' : b?.type === 'tool-result' || b?.type === 'tool_result' ? (typeof b.content === 'string' ? b.content : textOf(b.content)) : '')).filter(Boolean).join('\n');

export function apply(ctx, config = {}) {
  const cfg = { ...DEFAULTS, ...config };
  const icm = createIcm(cfg);
  const states = new WeakMap(); // session -> state
  const running = new Set();
  const home = join(process.env.DSH_HOME || join(homedir(), '.dsh'), 'icm-auto');
  const logFile = join(home, 'log.jsonl');
  const stores = createStores(join(home, 'stores'), cfg.scope === 'shared' ? cfg.db : undefined);
  const open = new Map(); // live session -> scope id: never cleaned
  const log = (event, data) => {
    try { mkdirSync(join(logFile, '..'), { recursive: true }); appendFileSync(logFile, `${JSON.stringify({ time: new Date().toISOString(), event, ...data })}\n`); } catch { /* the log is optional */ }
  };
  const stateOf = session => {
    let s = states.get(session);
    if (!s) states.set(session, s = { prompts: 0, steps: 0, shown: new Set(), failed: '', failedTool: '', learned: false, greeted: false, areas: new Set(), saving: null, timer: null });
    return s;
  };
  /** The databases of a chat: `main`, and the shared `prefs` and `general` (lessons and practices for any project). scope 'shared' = one database for everything. */
  function placesOf(session) {
    if (cfg.scope === 'shared') return { main: { id: 'shared', kind: 'shared', label: '', db: cfg.db, ready: () => true, use() {} } };
    let workspaces;
    try { workspaces = ctx.get('workspaceRegistry')?.list(); } catch { /* no workspaces in this profile */ }
    const at = scope => ({ ...scope, db: stores.db(scope.id), ready: () => stores.exists(scope.id), use: () => stores.touch(scope) });
    const scope = scopeOf({ sessionId: session.id, cwd: session.header?.cwd, workspaces });
    if (session.header) open.set(session, scope.id);
    return { main: at(scope), ...(cfg.sharedPreferences ? { prefs: at(PREFERENCES) } : {}), ...(cfg.sharedLessons ? { general: at(GENERAL) } : {}) };
  }
  const isMain = agent => agent?.session && agent.session.header?.origin !== 'subagent' && !agent.session.header?.parentSession;
  const due = s => s.learned || s.prompts >= cfg.savePrompts || s.steps >= cfg.saveSteps;

  async function lookup(session, s, query, afterFailure) {
    const found = [], places = placesOf(session);
    // The first prompt of a chat also brings the lessons of this workspace, whether or not its words match.
    let lessons = [];
    if (!s.greeted) {
      s.greeted = true;
      if (places.main.ready()) lessons = (await icm.list(places.main.db, topicOf('lesson', basename(session.header?.cwd ?? '') || 'general'), cfg.lessonLimit)).filter(m => !s.shown.has(m.id) && !hasSecret(m.summary));
    }
    // The first time a chat touches an area (coding, video, ...) it gets the general lessons of that area.
    const general = [], know = places.general ?? places.main;
    if (!afterFailure && know.ready()) {
      const saved = (await icm.topics(know.db)).filter(t => t.startsWith('general-')).map(t => t.slice(8));
      for (const area of areasOf(query, saved)) {
        if (s.areas.has(area)) continue;
        s.areas.add(area);
        if (saved.includes(area)) general.push(...(await icm.list(know.db, `general-${area}`, cfg.lessonLimit)).filter(m => !s.shown.has(m.id) && !hasSecret(m.summary)));
      }
    }
    for (const place of Object.values(places)) if (place.ready()) { place.use(); found.push(...await icm.recall(place.db, query)); }
    const fresh = currentOnly(found).filter(m => !s.shown.has(m.id) && relevant(query, m) && !hasSecret(m.summary)).slice(0, cfg.recallLimit);
    // A failure that an earlier note already explains is a repeated mistake: the log shows whether these become rarer.
    if (afterFailure) { const known = found.filter(m => /^(Code|Mistake): /.test(m.summary) && relevant(query, m)).map(m => m.id); if (known.length) log('repeated-mistake', { session: session.id, notes: known }); }
    const matched = fresh.filter(m => ![...lessons, ...general].some(l => l.id === m.id));
    const text = [renderNotes(lessons, cfg.recallChars, 'Lessons from your own earlier mistakes in this workspace. Follow these rules unless the user says otherwise.'),
      renderNotes(general, cfg.recallChars, 'General lessons and good practices from earlier work, in any workspace. Follow them unless the user or this project says otherwise.'), renderNotes(matched, cfg.recallChars)].filter(Boolean).join('\n');
    if (!text) return null;
    for (const m of [...lessons, ...general, ...matched]) s.shown.add(m.id);
    log('lookup', { session: session.id, notes: matched.map(m => m.id), lessons: lessons.map(m => m.id), general: general.map(m => m.id) });
    return createUserMessage({ content: [{ type: 'text', text }], source: { kind: SOURCE, form: 'instructions' } });
  }

  /** One side request. Resolves when finished, failed or cancelled; never throws, never touches the session. */
  function save(agent, reason) {
    const { session } = agent;
    const s = stateOf(session);
    if (s.saving) return s.saving.done;
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(new Error('timeout')), cfg.saveTimeoutMs);
    const started = Date.now(), counted = { prompts: s.prompts, steps: s.steps };
    const done = (async () => {
      const header = session.requestHeader();
      if (!header) return;
      const history = session.deriveMessages();
      const assembler = new BlockAssembler();
      for await (const chunk of ctx.llm.stream({
        ...header.config, maxTokens: cfg.saveMaxTokens,
        messages: [...history, { role: 'user', content: [{ type: 'text', text: SAVE_INSTRUCTION }] }],
        toolHistory: session.toolHistory(), ...(header.tools ? { tools: [...header.tools] } : {}),
        sessionId: session.id, purpose: SOURCE, signal: ac.signal,
      })) { ac.signal.throwIfAborted(); assembler.push(chunk); }
      ac.signal.throwIfAborted();
      const finish = assembler.finish?.kind;
      if (finish === 'error' || finish === 'aborted') throw new Error(assembler.finish.failure?.message ?? finish);
      // Tool calls in the answer are ignored: only its text is read. Notes shown earlier are not evidence.
      const transcript = history.filter(m => m.role !== 'system' && m.source?.kind !== SOURCE).map(m => textOf(m.content)).join('\n').replace(/<saved-notes>[\s\S]*?<\/saved-notes>/g, '');
      const failureText = history.filter(m => m.role === 'tool').map(m => failureOf(textOf(m.content), m.isError === true)).join('\n');
      const project = basename(session.header?.cwd ?? '') || 'general', stored = [], places = placesOf(session);
      const userText = history.filter(m => m.source?.kind === 'user').map(m => textOf(m.content)).join('\n');
      const { kept, dropped } = acceptItems(textOf(assembler.blocks()), transcript, userText, { failureText, project });
      for (const it of kept) {
        const place = (it.kind === 'preference' && places.prefs) || (it.data.applies === 'general' && places.general) || places.main;
        place.use();
        if (Object.values(places).some(p => stores.rejected(p.id).some(text => duplicate(text, it.note)))) { dropped.push({ why: 'deleted or corrected by the user', note: it.note }); continue; }
        if (place.ready() && (await icm.recall(place.db, it.note)).some(m => duplicate(m.summary, it.note))) { dropped.push({ why: 'already saved', note: it.note }); continue; }
        await icm.store(place.db, { topic: topicOf(it.kind, project, it.data), note: it.note, importance: FORMATS[it.kind].importance, keywords: it.keywords, data: { kind: it.kind, ...it.data } });
        stored.push(it.note);
      }
      s.learned = false;
      s.prompts = Math.max(0, s.prompts - counted.prompts); s.steps = Math.max(0, s.steps - counted.steps);
      log('save', { session: session.id, reason, ms: Date.now() - started, finish, usage: assembler.usage, stored, dropped });
    })().catch(e => {
      // Cancelled by a new message: the counters stay, so it is tried again at the next pause.
      log('save-skipped', { session: session.id, reason, ms: Date.now() - started, why: String(ac.signal.reason?.message ?? e?.message ?? e).slice(0, 300) });
      if (!ac.signal.aborted || ac.signal.reason?.message === 'timeout') { s.prompts = 0; s.steps = 0; s.learned = false; } // a failing server is not retried on every pause
    }).finally(() => { clearTimeout(timer); running.delete(ac); s.saving = null; });
    s.saving = { ac, done };
    running.add(ac);
    return done;
  }

  ctx.on('agent/pre-step', async (payload, next) => {
    const { agent } = payload;
    if (!isMain(agent)) return next();
    const { session } = agent, s = stateOf(session);
    clearTimeout(s.timer);
    if (s.saving) { s.saving.ac.abort(new Error('new message')); await s.saving.done; } // the user comes first
    const prompt = (payload.messages ?? []).filter(m => m.source?.kind === 'user' || m.source === undefined).map(m => textOf(m.content)).join('\n').trim();
    if (prompt) s.prompts += 1;
    s.steps += 1;
    // A long run without a pause: save between two steps, while the model is not generating.
    if (!prompt && s.steps >= cfg.saveSteps) await Promise.race([save(agent, 'long run'), new Promise(r => payload.signal.addEventListener('abort', () => { s.saving?.ac.abort(new Error('stopped')); r(); }, { once: true }))]);
    const decision = await next();
    if (decision.kind !== 'enter') return decision;
    const query = prompt || s.failed, afterFailure = !prompt && !!s.failed;
    s.failed = '';
    if (!query) return decision;
    try {
      const note = await lookup(session, s, query, afterFailure);
      return note ? { ...decision, messages: [...decision.messages, note] } : decision;
    } catch (e) { log('lookup-failed', { session: session.id, why: String(e?.message ?? e).slice(0, 300) }); return decision; }
  });

  ctx.on('tools/result', (exec, result) => {
    if (!isMain(exec.agent)) return;
    const s = stateOf(exec.agent.session), failure = failureOf(textOf(result?.content), result?.isError === true);
    if (failure) { s.failed = failure.slice(-600); s.failedTool = exec.name; } // the end of the output names the error
    else if (s.failedTool === exec.name) { s.failedTool = ''; s.learned = true; } // failed, then worked: save at the next pause
  });

  ctx.on('agent/status', ({ agent, status }) => {
    if (!isMain(agent)) return;
    const s = stateOf(agent.session);
    clearTimeout(s.timer);
    if (status === 'idle' && due(s)) s.timer = setTimeout(() => { if (agent.status === 'idle') save(agent, 'pause'); }, cfg.idleDelayMs);
  });
  ctx.on('agent/disposed', ({ agent }) => { const s = agent?.session && states.get(agent.session); open.delete(agent?.session); if (s) { clearTimeout(s.timer); s.saving?.ac.abort(new Error('chat closed')); } });
  // The Memory page and the chat panel. Skipped where dsh has no web server (headless).
  ctx.inject?.(['connection', 'webServer'], web => {
    const api = createApi({ icm, stores, log, places: sessionId => {
      const session = ctx.agents?.get(sessionId)?.session;
      const list = Object.values(placesOf(session ?? { id: sessionId })).map(({ id, kind, label }) => ({ id, kind, label }));
      return { places: list, used: [...(session && states.get(session)?.shown) ?? []] };
    } });
    web.effect(() => serve(web, '/icm-auto-api', api), 'icm-auto: channel');
  });
  // Old stores: checked shortly after dsh starts, then once a day.
  ctx.effect(() => {
    const clean = () => { for (const r of stores.clean(cfg.cleanupDays, new Set(open.values()))) log('cleanup', r); };
    const first = setTimeout(clean, 60_000), daily = setInterval(clean, 86_400_000);
    first.unref?.(); daily.unref?.();
    return () => { clearTimeout(first); clearInterval(daily); };
  }, 'icm-auto: cleanup');
  ctx.effect(() => () => { for (const ac of running) ac.abort(new Error('plugin unloaded')); }, 'icm-auto: cancel saves');
}
