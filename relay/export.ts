// Export Lines for the Nokia 301 (phone/): one UTF-8 text file, tab separated.
//   node relay/export.ts [out | -] [store.db]          (- = stdout; relay.ts runs it that way, one process per request)
// Source: the store (LINES_DB, default data/path.db), read only; the fictional demo (src/data.ts) when there is no store file.
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { DB, readDocs } from './db.ts'
import { transform } from './transform.ts'
import { tsv } from './tsv.ts'

const out = process.argv[2] ?? '-'
const dbPath = process.argv[3] ?? DB

let docs = readDocs(dbPath), source = 'store'
if (!docs) {
  const d = await import('../src/data.ts')
  docs = { paths: { added: d.LINES.filter(l => l.id !== 'vita') }, events: Object.fromEntries(d.EVENTS.map(({ id, ...e }) => [id, e])) }
  source = 'demo'
}
const data = transform(docs, source)
const text = tsv(data)
if (out === '-') process.stdout.write(text)
else { mkdirSync(dirname(out), { recursive: true }); writeFileSync(out, text) }
console.error(`${out}: ${data.paths.length} paths, ${data.events.length} events, today ${data.today}, from ${source}`)
