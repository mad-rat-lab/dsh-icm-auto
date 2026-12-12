/**
 * Where notes live: one folder per scope under <DSH_HOME>/icm-auto/stores/, holding ICM's database (and the
 * backups ICM makes beside it) and store.json, which records when the store was last used.
 *   ws-<name>-<hash>     a workspace, by its folder path
 *   chat-<hash>          one chat: the default workspace, or a chat outside every workspace
 *   preferences          only with sharedPreferences
 */
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join, resolve, sep } from 'node:path';
import { slug } from './text.js';

const DAY = 86_400_000;
const NAME = /^(ws-[\p{L}\p{N}-]{1,40}-[0-9a-f]{10}|chat-[0-9a-f]{16})$/u; // what cleanup may delete
const hash = (s, n) => createHash('sha256').update(s).digest('hex').slice(0, n);
const norm = p => { const r = resolve(p); return process.platform === 'win32' ? r.toLowerCase() : r; };
const inside = (p, dir) => norm(p) === norm(dir) || norm(p).startsWith(norm(dir).replace(/[\\/]$/, '') + sep);
/** dsh creates its default workspace in a folder of this name; the title can be changed, the folder stays. */
export const isDefault = w => w.title === 'default-workspace' || basename(w.path) === 'default-workspace';

/** The scope of a chat. `workspaces` is undefined when dsh runs without workspaces: the folder is used then. */
export function scopeOf({ sessionId, cwd, workspaces }) {
  const ws = workspaces === undefined ? (cwd ? { path: cwd, title: '' } : undefined)
    : workspaces.find(w => w.sessionIds?.includes(sessionId))
      ?? workspaces.filter(w => cwd && inside(cwd, w.path)).sort((a, b) => b.path.length - a.path.length)[0];
  if (!ws || isDefault(ws)) return { id: `chat-${hash(String(sessionId), 16)}`, kind: 'chat', label: String(sessionId) };
  return { id: `ws-${slug(basename(ws.path)).slice(0, 40).replace(/-+$/, '') || 'root'}-${hash(norm(ws.path), 10)}`, kind: 'workspace', label: ws.path };
}

export function createStores(root) {
  const dir = id => join(root, id), meta = id => join(dir(id), 'store.json'), db = id => join(dir(id), 'memories.db');
  const touched = new Map(); // id -> last time written to store.json by this process
  return {
    db,
    exists: id => existsSync(db(id)),
    /** Record a use. Creates the folder; written at most every 10 minutes. */
    touch(scope, now = Date.now()) {
      if (now - (touched.get(scope.id) ?? 0) < 600_000 && existsSync(meta(scope.id))) return;
      mkdirSync(dir(scope.id), { recursive: true });
      const tmp = `${meta(scope.id)}.${process.pid}.tmp`;
      writeFileSync(tmp, `${JSON.stringify({ kind: scope.kind, label: scope.label, lastUsed: new Date(now).toISOString() }, null, 2)}\n`);
      renameSync(tmp, meta(scope.id));
      touched.set(scope.id, now);
    },
    /** Delete the stores not used for `days` days. Anything unrecognised, undated or in use is left alone. */
    clean(days, inUse = new Set(), now = Date.now()) {
      const removed = [];
      if (!(days > 0)) return removed;
      let names = [];
      try { names = readdirSync(root); } catch { return removed; }
      for (const id of names) {
        if (!NAME.test(id) || inUse.has(id)) continue;
        try {
          if (!lstatSync(dir(id)).isDirectory()) continue; // a link is never followed
          const m = JSON.parse(readFileSync(meta(id), 'utf8'));
          const last = Date.parse(m.lastUsed);
          if (!Number.isFinite(last) || now - last < days * DAY) continue;
          rmSync(dir(id), { recursive: true });
          touched.delete(id);
          removed.push({ id, label: m.label, lastUsed: m.lastUsed });
        } catch { /* unreadable or locked: keep it, try again next time */ }
      }
      return removed;
    },
  };
}
