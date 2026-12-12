/** What the Memory page and the chat panel can do: read, correct, delete and undo. No dsh here, so it is tested alone. */
import { FORMATS, hasSecret, layout, slug, topicOf } from './text.js';

const MAX = 2000; // characters per field typed by the user
const dataOf = m => { try { const d = JSON.parse(m.raw_excerpt); return d && Object.hasOwn(FORMATS, d.kind) ? d : null; } catch { return null; } };
/** A note as the UI shows it. Notes not written by this plugin have no fields: their text is edited as a whole. */
const view = m => ({ id: m.id, topic: m.topic, created: m.created_at, importance: m.importance, keywords: m.keywords ?? [], text: m.summary, data: dataOf(m) });

/** `places(sessionId)` gives a chat's databases and the ids of the notes it was shown; `stores` the known databases. */
export function createApi({ icm, stores, places, log = () => {} }) {
  const removed = new Map(); // id -> { store, memory }, for Undo
  const dbOf = id => { const s = stores.known(id); if (!s) throw new Error('This memory no longer exists.'); return s.db; };
  const find = async (store, id) => {
    const m = (await icm.all(dbOf(store))).find(x => x.id === id);
    if (!m) throw new Error('This note was changed or deleted in the meantime. Reload the list.');
    return m;
  };
  const put = (store, m, data, text, keywords, topic = m.topic) => icm.store(dbOf(store), { topic, note: text, importance: m.importance, keywords, data });
  return {
    stores: async () => stores.list().map(({ db, ...s }) => s),
    chat: async ({ sessionId }) => places(String(sessionId ?? '')),
    notes: async ({ store }) => (stores.known(store) ? (await icm.all(dbOf(store))).map(view).sort((a, b) => String(b.created).localeCompare(String(a.created))) : []),
    /** ICM cannot change a note's fields, so the corrected note is stored first and the old one deleted after it. */
    async edit({ store, id, fields = {}, keywords }) {
      const m = await find(store, id), old = dataOf(m);
      const names = old ? Object.keys(FORMATS[old.kind].fields) : ['text'], next = {};
      for (const f of names) {
        next[f] = String(fields[f] ?? '').replace(/\0/g, '').trim();
        if (!next[f]) throw new Error('Every field needs some text.');
        if (next[f].length > MAX) throw new Error(`A field can have at most ${MAX} characters.`);
      }
      const words = (Array.isArray(keywords) ? keywords : m.keywords ?? []).map(k => String(k).replace(/[,\0]/g, ' ').trim().slice(0, 60)).filter(Boolean).slice(0, 12);
      const data = old ? { ...old, ...next, editedBy: 'user' } : null, text = old ? layout(old.kind, next) : next.text;
      if (hasSecret(text)) throw new Error('This looks like it contains a password or key. Such notes are never given to the model.');
      let topic = m.topic;
      if (old?.applies === 'general' && fields.area) { data.area = slug(fields.area).slice(0, 24); topic = topicOf(old.kind, '', data); }
      await put(store, m, data, text, words, topic);
      await icm.forget(dbOf(store), id);
      if (text !== m.summary) stores.reject(store, m.summary);
      log('edited', { store, id });
      return true;
    },
    async remove({ store, id }) {
      const m = await find(store, id);
      await icm.forget(dbOf(store), id);
      stores.reject(store, m.summary);
      removed.set(id, { store, memory: m });
      if (removed.size > 50) removed.delete(removed.keys().next().value);
      log('deleted', { store, id });
      return true;
    },
    async undo({ id }) {
      const r = removed.get(id);
      if (!r) throw new Error('This can no longer be undone.');
      await put(r.store, r.memory, dataOf(r.memory), r.memory.summary, r.memory.keywords ?? []);
      removed.delete(id);
      stores.unreject(r.store, r.memory.summary);
      log('restored', { store: r.store, id });
      return true;
    },
  };
}

/** Serves the api to dsh's own pages only: dsh checks the login of every request. */
export function serve(ctx, path, api) {
  return ctx.webServer.register({
    kind: 'prefix', path,
    handler: async (req, res) => {
      const plain = (status, text) => { res.writeHead(status); res.end(text); };
      const admission = ctx.connection.admit(req);
      if ('rejection' in admission) return plain(admission.rejection, 'refused');
      const endpoint = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname.slice(path.length + 1));
      if (req.method !== 'POST') return plain(404, 'not found');
      if (String(req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase() !== 'application/json') return plain(415, 'content type must be application/json');
      let raw = '', msg;
      req.setEncoding?.('utf8');
      for await (const chunk of req) { raw += chunk; if (raw.length > 1 << 18) return plain(413, 'too large'); }
      try { msg = JSON.parse(raw); } catch { return plain(400, 'body is not JSON'); }
      const send = result => { res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify({ type: 'server-response', rpcId: typeof msg?.rpcId === 'string' ? msg.rpcId : '', result })); };
      const fail = (code, message) => send({ ok: false, error: { code, message, details: {} } });
      if (msg?.method !== endpoint) return fail('gateway/bad-request', 'method does not match endpoint');
      if (!Object.hasOwn(api, endpoint)) return fail('not-found', `unknown endpoint ${endpoint}`);
      try { send({ ok: true, value: await api[endpoint](msg.payload ?? {}) }); } catch (e) { fail('failed', String(e?.message ?? e).slice(0, 500)); }
    },
  });
}
