// ICM memory, browser half: a "Memory" page in the left sidebar, and a Memory tab beside each chat.
// Plain React without a build step; colours come from dsh's theme.
window.__ModuleLoader__.load({
  id: 'dsh-icm-auto',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useCallback, useEffect, useRef, useState } = React;
    const NS = 'dsh-icm-auto', PKG = 'dsh-icm-auto', KIND = 'dsh-icm-auto', CHANNEL = '/icm-auto-api', PANEL = 'icm-memory';

    const en = {
      'title': 'Memory', 'intro': 'What the model has learned, and where it uses it. Correct or delete anything that is wrong.',
      'open.tab': 'Show what this chat remembers',
      'group.shared': 'Everywhere', 'group.workspace': 'Workspaces', 'group.chat': 'Chats',
      'store.preferences': 'Preferences', 'store.general': 'General lessons', 'store.shared': 'All notes', 'store.chat': 'Deleted or unknown chat', 'store.untitled': 'Untitled chat',
      'place.workspace': 'This workspace', 'place.chat': 'This chat', 'place.preferences': 'Preferences', 'place.general': 'General lessons', 'place.shared': 'All notes',
      'about.preferences': 'Used in every workspace.', 'about.general': 'Used in every workspace, when a chat is about that area.',
      'about.workspace': 'Used only in this workspace.', 'about.chat': 'Used only in this chat, because it is in the default workspace.', 'about.shared': 'Used in every chat.',
      'open.chat': 'Open this chat',
      'kind.preference': 'Preference', 'kind.decision': 'Decision', 'kind.fix': 'Fix', 'kind.lesson': 'Lesson', 'kind.practice': 'Good practice', 'kind.fact': 'Fact', 'kind.other': 'Note',
      'field.preference': 'Preference', 'field.title': 'Title', 'field.status': 'Status', 'field.context': 'Context', 'field.decision': 'Decision', 'field.consequences': 'Consequences',
      'field.code': 'Code', 'field.error': 'Error', 'field.fix': 'Fix', 'field.reason_trace': 'Reason trace', 'field.mistake': 'Mistake', 'field.correction': 'Correction', 'field.rule': 'Rule',
      'field.practice': 'Practice', 'field.reason': 'Reason', 'field.source': 'Source', 'field.fact': 'Fact', 'field.text': 'Text', 'field.area': 'Area', 'field.keywords': 'Search words (separated by commas)',
      'all': 'All', 'search': 'Search these notes', 'edited': 'Edited by you', 'used': 'Used in this chat',
      'edit': 'Edit', 'delete': 'Delete', 'save': 'Save', 'saving': 'Saving…', 'cancel': 'Cancel', 'undo': 'Undo', 'deleted': 'Note deleted.', 'reload': 'Try again',
      'edit.note': 'A chat that already used the old version still has it in its conversation.',
      'loading': 'Loading…', 'none.found': 'No note matches.',
      'empty.stores': 'Nothing learned yet. Notes appear here after about 5 messages in a chat, or after the model fixes a mistake.',
      'empty.notes': 'Nothing saved here yet. Notes are saved after about 5 messages, or after the model fixes a mistake.',
    };
    const FIELDS = {
      preference: ['preference'], decision: ['title', 'status', 'context', 'decision', 'consequences'], fix: ['code', 'error', 'fix', 'reason_trace'],
      lesson: ['mistake', 'correction', 'rule'], practice: ['practice', 'reason'], fact: ['source', 'fact'],
    };
    const SHORT = new Set(['title', 'status', 'source', 'area', 'keywords']);

    const CSS = `
.icma{color:var(--dsw-alias-label-primary);font-size:13px;line-height:20px;container-type:inline-size;box-sizing:border-box}
.icma *{box-sizing:border-box}
.icma-page{height:100%;width:100%;overflow:auto;padding:calc(28px + var(--dsh-frame-top-clearance,0px)) 24px 48px}
.icma-wrap{max-width:960px;margin:0 auto}
.icma h1{margin:0;font-size:20px;font-weight:500;line-height:28px}
.icma-sub{color:var(--dsw-alias-label-secondary);margin:4px 0 0;overflow-wrap:anywhere}
.icma-cols{display:grid;grid-template-columns:220px minmax(0,1fr);gap:28px;margin-top:24px;align-items:start}
.icma-group{font-size:12px;color:var(--dsw-alias-label-tertiary);margin:16px 0 4px;padding:0 8px}
.icma-group:first-child{margin-top:0}
.icma button{font:inherit;color:inherit;cursor:pointer}
.icma button:disabled{cursor:default;opacity:.55}
.icma :is(button,input,textarea,select):focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.icma .icma-store{display:block;width:100%;text-align:left;border:0;background:transparent;border-radius:8px;padding:6px 8px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.icma .icma-store:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.1))}
.icma .icma-store[aria-current=true]{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.16));font-weight:500}
.icma-head{display:flex;flex-wrap:wrap;gap:4px 12px;align-items:baseline;justify-content:space-between}
.icma-head h2{margin:0;font-size:15px;font-weight:500;line-height:22px;overflow-wrap:anywhere}
.icma-tools{display:flex;flex-wrap:wrap;gap:6px;margin:12px 0}
.icma :is(input,textarea,select){font:inherit;color:inherit;background:var(--dsw-alias-bg-layer-1,transparent);border:1px solid var(--dsw-alias-border-l3);border-radius:8px;padding:6px 10px;width:100%;min-width:0}
.icma select option,.icma select optgroup{background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary)}
.icma select.icma-pick{display:none}
.icma textarea{resize:vertical;min-height:34px;display:block}
.icma .icma-chip{border:1px solid var(--dsw-alias-border-l3);background:transparent;border-radius:999px;padding:2px 10px;font-size:12px}
.icma .icma-chip[aria-pressed=true]{background:var(--dsw-alias-label-primary);color:var(--dsw-alias-bg-layer-1);border-color:transparent}
.icma-list{list-style:none;margin:12px 0 0;padding:0}
.icma-note{border-top:1px solid var(--dsw-alias-border-l2);padding:14px 0}
.icma-top{display:flex;flex-wrap:wrap;gap:2px 10px;align-items:center;font-size:12px;color:var(--dsw-alias-label-secondary)}
.icma-top strong{font-weight:500;color:var(--dsw-alias-label-primary)}
.icma-acts{margin-left:auto;display:flex;gap:4px}
.icma .icma-link{border:0;background:transparent;border-radius:6px;padding:2px 8px;font-size:12px}
.icma .icma-link:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.1))}
.icma .icma-danger{color:var(--dsw-alias-state-error-primary)}
.icma dl{margin:6px 0 0;display:grid;grid-template-columns:104px minmax(0,1fr);gap:4px 12px}
.icma dt{color:var(--dsw-alias-label-tertiary)}
.icma-text{margin:0;overflow-wrap:anywhere;white-space:pre-wrap}
.icma-form{display:grid;gap:10px;margin-top:8px}
.icma-form label{display:grid;gap:4px;font-size:12px;color:var(--dsw-alias-label-secondary)}
.icma-form label>*{font-size:13px!important;color:var(--dsw-alias-label-primary)!important}
.icma .icma-btn{border:1px solid var(--dsw-alias-border-l3);background:transparent;border-radius:8px;padding:5px 14px}
.icma .icma-main{background:var(--dsw-alias-label-primary);color:var(--dsw-alias-bg-layer-1);border-color:transparent}
.icma-bar{display:flex;gap:10px;align-items:center;margin:8px 0;padding:6px 12px;border-radius:8px;background:var(--dsw-alias-bg-layer-2)}
.icma-err{color:var(--dsw-alias-state-error-primary);margin:8px 0;overflow-wrap:anywhere}
.icma-empty{color:var(--dsw-alias-label-secondary);margin:16px 0;max-width:60ch}
.icma-tab{height:100%;overflow:auto;padding:12px 16px 40px}
@container (max-width:640px){.icma-cols{grid-template-columns:minmax(0,1fr);gap:16px}.icma-stores{display:none}.icma select.icma-pick{display:block}}
@container (max-width:420px){.icma dl{grid-template-columns:minmax(0,1fr);gap:0}.icma dd{margin-bottom:6px}}
`;
    const Icon = ({ size = 16 }) => h('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
      h('path', { d: 'M4.2 2h7.3c.6 0 1 .4 1 1v10c0 .6-.4 1-1 1H4.2c-.9 0-1.7-.8-1.7-1.7V3.7C2.5 2.8 3.3 2 4.2 2z' }), h('path', { d: 'M2.5 12c0-.8.8-1.4 1.7-1.4h8.3M5.8 5h4M5.8 7.4h2.6' }));

    const useRpc = connection => useCallback(async (endpoint, payload) => {
      const r = await connection.rpc.call(CHANNEL, endpoint, payload ?? {});
      if (!r || r.ok === false) throw new Error(r?.error?.message ?? 'no answer');
      return r.value;
    }, [connection]);

    /** Loads now, every 10 s while the window is visible, and on demand. A late answer for an old question is ignored. */
    function useLoad(load, deps) {
      const [state, set] = useState({ value: null, error: null });
      const turn = useRef(0);
      const reload = useCallback(async () => {
        const n = ++turn.current;
        try { const value = await load(); if (n === turn.current) set({ value, error: null }); }
        catch (e) { if (n === turn.current) set(s => ({ ...s, error: e.message })); }
      }, deps);
      useEffect(() => {
        set({ value: null, error: null }); reload();
        const id = setInterval(() => { if (document.visibilityState === 'visible') reload(); }, 10000);
        return () => { turn.current++; clearInterval(id); };
      }, [reload]);
      return [state.value, state.error, reload];
    }

    function Field({ name, value, set, t }) {
      const short = SHORT.has(name), rows = Math.min(8, Math.max(2, Math.ceil(value.length / 70)));
      return h('label', null, t(`field.${name}`), h(short ? 'input' : 'textarea', { 'aria-label': t(`field.${name}`), value, onChange: e => set(name, e.target.value), ...(short ? {} : { rows }) }));
    }

    function Editor({ note, fields, t, save, close }) {
      const general = note.data?.applies === 'general';
      const [v, setV] = useState(() => ({ ...Object.fromEntries(fields.map(f => [f, note.data ? note.data[f] ?? '' : note.text])), ...(general ? { area: note.data.area } : {}), keywords: note.keywords.join(', ') }));
      const [busy, setBusy] = useState(false), [error, setError] = useState(null);
      const set = (k, x) => setV(o => ({ ...o, [k]: x }));
      const submit = async e => {
        e.preventDefault(); setBusy(true); setError(null);
        const { keywords, ...rest } = v;
        try { await save({ fields: rest, keywords: keywords.split(',').map(k => k.trim()).filter(Boolean) }); } catch (x) { setError(x.message); setBusy(false); }
      };
      return h('form', { className: 'icma-form', onSubmit: submit, onKeyDown: e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } } },
        [...fields, ...(general ? ['area'] : []), 'keywords'].map(f => h(Field, { key: f, name: f, value: v[f], set, t })),
        error && h('div', { role: 'alert', className: 'icma-err' }, error),
        h('div', { className: 'icma-sub' }, t('edit.note')),
        h('div', { style: { display: 'flex', gap: 8 } },
          h('button', { type: 'submit', className: 'icma-btn icma-main', disabled: busy }, t(busy ? 'saving' : 'save')),
          h('button', { type: 'button', className: 'icma-btn', disabled: busy, onClick: close }, t('cancel'))));
    }

    function Note({ note, used, t, edit, remove }) {
      const [editing, setEditing] = useState(false), [busy, setBusy] = useState(false);
      const kind = note.data?.kind ?? 'other', fields = FIELDS[kind] ?? ['text'];
      const date = note.created ? new Date(note.created).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : '';
      return h('li', { className: 'icma-note', 'data-icm-note': note.id },
        h('div', { className: 'icma-top' },
          h('strong', null, t(`kind.${kind}`)), note.data?.area && h('span', null, note.data.area), h('span', null, date),
          note.data?.editedBy === 'user' && h('span', null, t('edited')), used && h('span', null, t('used')),
          !editing && h('span', { className: 'icma-acts' },
            h('button', { type: 'button', className: 'icma-link', onClick: () => setEditing(true) }, t('edit')),
            h('button', { type: 'button', className: 'icma-link icma-danger', disabled: busy, onClick: async () => { setBusy(true); await remove(note); setBusy(false); } }, t('delete')))),
        editing ? h(Editor, { note, fields, t, save: x => edit(note, x), close: () => setEditing(false) })
          : note.data ? h('dl', null, fields.map(f => h(React.Fragment, { key: f }, h('dt', null, t(`field.${f}`)), h('dd', { className: 'icma-text' }, note.data[f]))))
            : h('p', { className: 'icma-text', style: { marginTop: 6 } }, note.text));
    }

    function Notes({ store, used, rpc, t }) {
      const [notes, loadError, reload] = useLoad(() => rpc('notes', { store }), [rpc, store]);
      const [query, setQuery] = useState(''), [only, setOnly] = useState(null), [undo, setUndo] = useState(null), [error, setError] = useState(null);
      const groupOf = n => (store === 'general' ? n.data?.area : n.data?.kind) ?? 'other';
      const groupName = g => (store === 'general' ? g : t(`kind.${g}`));
      const act = async f => { setError(null); try { await f(); } catch (e) { setError(e.message); } await reload(); };
      if (!notes) {
        return loadError ? h('div', { role: 'alert', className: 'icma-err' }, loadError, ' ', h('button', { type: 'button', className: 'icma-link', onClick: reload }, t('reload')))
          : h('p', { className: 'icma-empty' }, t('loading'));
      }
      const groups = [...new Set(notes.map(groupOf))].sort(), active = groups.includes(only) ? only : null, q = query.trim().toLowerCase();
      const shown = notes.filter(n => (!active || groupOf(n) === active) && (!q || `${n.text} ${n.keywords.join(' ')}`.toLowerCase().includes(q)));
      const chip = (g, label, n) => h('button', { key: g ?? '', type: 'button', className: 'icma-chip', 'aria-pressed': active === g, onClick: () => setOnly(g) }, `${label} ${n}`);
      return h('div', null,
        notes.length > 1 && h('div', { className: 'icma-tools' },
          h('input', { type: 'search', value: query, placeholder: t('search'), 'aria-label': t('search'), onChange: e => setQuery(e.target.value) }),
          groups.length > 1 && [chip(null, t('all'), notes.length), ...groups.map(g => chip(g, groupName(g), notes.filter(n => groupOf(n) === g).length))]),
        undo && h('div', { className: 'icma-bar', role: 'status' }, t('deleted'), h('button', { type: 'button', className: 'icma-link', onClick: () => { const id = undo; setUndo(null); act(() => rpc('undo', { id })); } }, t('undo'))),
        (error || loadError) && h('div', { role: 'alert', className: 'icma-err' }, error ?? loadError),
        shown.length ? h('ul', { className: 'icma-list' }, shown.map(n => h(Note, { key: n.id, note: n, t, used: used?.includes(n.id),
          edit: async (note, x) => { await rpc('edit', { store, id: note.id, ...x }); await reload(); }, // the corrected note has a new id, so its editor goes away
          remove: note => act(async () => { await rpc('remove', { store, id: note.id }); setUndo(note.id); }) })))
          : h('p', { className: 'icma-empty' }, t(notes.length ? 'none.found' : 'empty.notes')));
    }

    /** The page behind the row in the left sidebar: every memory. */
    function Page({ connection, t, openSession, useSessions }) {
      const rpc = useRpc(connection);
      const sessions = useSessions(s => s.byId);
      const [stores, error] = useLoad(() => rpc('stores'), [rpc]);
      const [picked, setPicked] = useState(null);
      const groups = [['shared', ['preferences', 'general', 'shared']], ['workspace', ['workspace']], ['chat', ['chat']]]
        .map(([g, kinds]) => [g, kinds.flatMap(k => (stores ?? []).filter(s => s.kind === k))]).filter(([, list]) => list.length);
      const all = groups.flatMap(([, list]) => list), current = all.find(s => s.id === picked) ?? all[0];
      const nameOf = s => (s.kind === 'workspace' ? s.label.split(/[\\/]/).filter(Boolean).at(-1) ?? s.label
        : s.kind === 'chat' ? (sessions[s.label] ? sessions[s.label].title || `${t('store.untitled')}${s.lastUsed ? `, ${new Date(s.lastUsed).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}` : ''}` : t('store.chat')) : t(`store.${s.kind}`));
      return h('div', { className: 'icma icma-page' }, h('div', { className: 'icma-wrap' },
        h('h1', null, t('title')), h('p', { className: 'icma-sub' }, t('intro')),
        error && h('div', { role: 'alert', className: 'icma-err' }, error),
        !stores ? !error && h('p', { className: 'icma-empty' }, t('loading')) : !current ? h('p', { className: 'icma-empty' }, t('empty.stores'))
          : h('div', { className: 'icma-cols' },
            h('nav', { className: 'icma-stores', 'aria-label': t('title') }, groups.map(([g, list]) => h(React.Fragment, { key: g }, h('div', { className: 'icma-group' }, t(`group.${g}`)),
              list.map(s => h('button', { key: s.id, type: 'button', className: 'icma-store', title: s.kind === 'workspace' ? s.label : nameOf(s), 'aria-current': s === current, onClick: () => setPicked(s.id) }, nameOf(s)))))),
            h('select', { className: 'icma-pick', 'aria-label': t('title'), value: current.id, onChange: e => setPicked(e.target.value) },
              groups.map(([g, list]) => h('optgroup', { key: g, label: t(`group.${g}`) }, list.map(s => h('option', { key: s.id, value: s.id }, nameOf(s)))))),
            h('section', { style: { minWidth: 0 } },
              h('div', { className: 'icma-head' }, h('h2', null, nameOf(current)),
                current.kind === 'chat' && sessions[current.label] && h('button', { type: 'button', className: 'icma-link', onClick: () => openSession(current.label) }, t('open.chat'))),
              h('p', { className: 'icma-sub' }, current.kind === 'workspace' ? `${current.label}. ` : '', t(`about.${current.kind}`)),
              h(Notes, { key: current.id, store: current.id, rpc, t })))));
    }

    /** The tab beside a chat: the memories this chat uses. */
    function Tab({ sessionId, connection, t }) {
      const rpc = useRpc(connection);
      const [chat, error, reload] = useLoad(() => rpc('chat', { sessionId }), [rpc, sessionId]);
      const [picked, setPicked] = useState(null);
      const order = ['workspace', 'chat', 'shared', 'general', 'preferences'];
      const places = [...chat?.places ?? []].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind)), current = places.find(p => p.id === picked) ?? places[0];
      return h('div', { className: 'icma icma-tab' },
        error && h('div', { role: 'alert', className: 'icma-err' }, error, ' ', h('button', { type: 'button', className: 'icma-link', onClick: reload }, t('reload'))),
        !current ? !error && h('p', { className: 'icma-empty' }, t('loading')) : h(React.Fragment, null,
          places.length > 1 && h('div', { className: 'icma-tools', style: { marginTop: 0 } }, places.map(p => h('button', { key: p.id, type: 'button', className: 'icma-chip', 'aria-pressed': p === current, onClick: () => setPicked(p.id) }, t(`place.${p.kind}`)))),
          h('p', { className: 'icma-sub' }, t(`about.${current.kind}`)),
          h(Notes, { key: current.id, store: current.id, used: chat.used, rpc, t })));
    }
    const TabTitle = ({ t }) => h('span', { style: { display: 'inline-flex', alignItems: 'center', gap: 6 } }, h(Icon, { size: 14 }), t('title'));
    const HeaderButton = ({ t, openTab }) => h('button', { type: 'button', 'data-icm-open': '', title: t('open.tab'), 'aria-label': t('open.tab'), onClick: openTab,
      style: { display: 'inline-flex', alignItems: 'center', gap: 4, border: 0, background: 'transparent', color: 'var(--dsw-alias-label-secondary)', cursor: 'pointer', borderRadius: 6, padding: '2px 6px', font: 'inherit', fontSize: 12, whiteSpace: 'nowrap' } },
      h(Icon, { size: 16 })); // icon only: the chat title needs the room

    return {
      inject: ['slots', 'locale', 'connection', 'layout', 'sidebarRight', 'sidebarRightTabs', 'uiWorkspace'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh: en, en }), 'icm-auto: texts');
        const t = ctx.locale.bind(NS);
        ctx.effect(() => { const style = document.createElement('style'); style.textContent = CSS; document.head.append(style); return () => style.remove(); }, 'icm-auto: styles');
        ctx.effect(() => ctx.sidebarRightTabs.register({ id: PKG, kind: KIND, title: () => t('title'), guide: [{ id: KIND, order: 60, title: () => t('title'), description: () => t('open.tab'), icon: Icon }] }), 'icm-auto: tab type');
        const openSession = id => { try { ctx.uiWorkspace.openSession(id); } catch (e) { console.warn('[dsh-icm-auto] cannot open the chat', e); } };
        ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: PANEL, locale: NS, inject: () => ({ connection: ctx.connection, t, openSession }) }, Page));
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({ name: 'sidebar.panellist', id: PANEL, order: 20, locale: NS, label: () => t('title') }, Icon));
        ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({ name: 'sidebar.right.pane.tab', key: PKG, locale: NS, inject: sessionId => ({ sessionId, connection: ctx.connection, t }) }, Tab));
        ctx.slots.inject('sidebar.right.pane.tab.title', () => ctx.slots.register({ name: 'sidebar.right.pane.tab.title', key: PKG, locale: NS, inject: () => ({ t }) }, TabTitle));
        ctx.slots.inject('conversation.session.header.actions', () => ctx.slots.register({
          name: 'conversation.session.header.actions', id: PKG, order: 40, locale: NS,
          inject: sessionId => ({ t, openTab: () => { try { ctx.sidebarRight.openTabIn(sessionId, KIND); } catch (e) { console.warn('[dsh-icm-auto] cannot open the tab', e); } } }),
        }, HeaderButton));
      },
    };
  },
});
