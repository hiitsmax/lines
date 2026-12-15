// A store of the fictional demo life (src/data.ts) in the server's schema, for the checks. Synthetic data only.
import { DatabaseSync } from 'node:sqlite'
import { EVENTS, LINES, NOTES, PERIODS, TODOS } from '../src/data.ts'

export function makeDemoStore(path: string, audits = 1, prefs: object = {}) {
  const db = new DatabaseSync(path)
  db.exec(`create table docs(key text primary key, value text not null, version integer not null, updated_at real not null, updated_by text);
    create table audit(id integer primary key autoincrement, at real not null, identity_id text, credential_id text, request_id text,
      via text not null, doc text not null, changes text not null)`)
  const docs = {
    paths: { added: LINES.filter(l => l.id !== 'vita'), edit: {}, removed: [] },
    events: Object.fromEntries(EVENTS.map(({ id, ...e }) => [String(id), e])),
    periods: PERIODS, prefs, todos: TODOS, notes: NOTES,
  }
  for (const [k, v] of Object.entries(docs)) db.prepare('insert into docs values(?, ?, 1, 0, null)').run(k, JSON.stringify(v))
  for (let i = 0; i < audits; i++) db.prepare("insert into audit(at, via, doc, changes) values(0, 'test', 'events', '[]')").run()
  db.close()
}
