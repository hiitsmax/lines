// SQLite read: the store lines/server writes (docs: one JSON value per key; audit: one row per change).
// Read only; a missing file is not an error here, the caller decides (export: the demo; relay: version 0).
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'

// The server's default store (server/lines_server.py: DATA / "path.db"); LINES_DB points elsewhere.
export const DB = process.env.LINES_DB ?? fileURLToPath(new URL('../data/path.db', import.meta.url))

export type Docs = Record<string, any>

const open = (path: string) => new DatabaseSync(path, { readOnly: true })

export function readDocs(path: string): Docs | null {
  if (!existsSync(path)) return null
  const db = open(path)
  try {
    const rows = db.prepare('select key, value from docs').all() as { key: string, value: string }[]
    return Object.fromEntries(rows.map(r => [r.key, JSON.parse(r.value)]))
  } finally { db.close() }
}

// The last audit id: it changes with every change to the store.
export function version(path: string): number {
  if (!existsSync(path)) return 0
  const db = open(path)
  try { return (db.prepare('select coalesce(max(id), 0) v from audit').get() as { v: number }).v } finally { db.close() }
}
