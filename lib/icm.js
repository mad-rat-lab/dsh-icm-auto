/** ICM through its command line: one short process per call, arguments passed without a shell. */
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

/** The folder ICM's Windows installer uses, else `icm` from PATH. */
export function defaultBinary() {
  const installed = join(process.env.LOCALAPPDATA ?? '', 'icm', 'bin', 'icm.exe');
  return process.platform === 'win32' && existsSync(installed) ? installed : 'icm';
}

/** `db` is an ICM database file; '' is ICM's own default one. */
export function createIcm({ binary = defaultBinary(), timeoutMs = 4000 } = {}) {
  const run = (db, args) => new Promise((resolve, reject) => execFile(binary, [...(db ? ['--db', db] : []), '--no-embeddings', ...args],
    { timeout: timeoutMs, windowsHide: true, maxBuffer: 4 << 20, encoding: 'utf8' }, (e, out) => (e ? reject(e) : resolve(out))));
  return {
    async recall(db, query, { limit = 12, topic } = {}) {
      const q = String(query).replace(/\0/g, '').replace(/\s+/g, ' ').trim().slice(0, 600);
      if (!q) return [];
      const out = (await run(db, ['recall', '-f', 'json', '-l', String(limit), ...(topic ? ['-t', topic] : []), '--', q])).trim();
      try { const v = JSON.parse(out); return Array.isArray(v) ? v : []; } catch { return []; }
    },
    /** The strongest notes of one topic, without a search. */
    async list(db, topic, limit) {
      try { const v = JSON.parse(await run(db, ['list', '-f', 'json', '-s', 'weight', '-l', String(limit), '-t', topic])); return Array.isArray(v) ? v.filter(m => m.topic === topic) : []; } catch { return []; }
    },
    /** The topics that have notes. */
    async topics(db) {
      try { const v = JSON.parse(await run(db, ['list', '-a', '-f', 'json', '-l', '1000'])); return [...new Set(v.map(m => m.topic))]; } catch { return []; }
    },
    /** Every note, without changing when they were last used. */
    async all(db) { const v = JSON.parse(await run(db, ['--read-only', 'list', '-a', '-f', 'json', '-l', '5000'])); return Array.isArray(v) ? v : []; },
    forget: (db, id) => run(db, ['forget', '--', String(id)]),
    store: (db, { topic, note, importance, keywords, data }) => run(db, ['store', `--topic=${topic}`, `--content=${note}`, `--importance=${importance}`, ...(data ? [`--raw=${JSON.stringify(data)}`] : []), ...(keywords.length ? [`--keywords=${keywords.join(',')}`] : [])]),
  };
}
