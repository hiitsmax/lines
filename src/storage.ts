// Lines' data live in the local server (server/lines_server.py): SQLite, every change saved with who made
// it. The app reads them once at start (hydrate, before App loads), keeps a copy here, and write() sends
// only the leaves that changed. When an agent changes something, the page reloads at the next quiet moment.
import type { Person } from './types.ts'

const H = { 'x-path': '1' }
export const reader = import.meta.env?.MODE === 'reader'
// Who writes here (names and pictures), and what to tell when it, or the notes, change on the server.
let folk: Record<string, Person> = {}
const told = new Set<() => void>()
export const people = () => folk
export const onPeople = (f: () => void) => { told.add(f); return () => { told.delete(f) } }
const setPeople = (p: Record<string, Person>) => { if (json(p) !== json(folk)) { folk = p; for (const f of told) f() } }
let notesCame: ((v: any) => void) | null = null
export const onNotes = (f: (v: any) => void) => { notesCame = f; return () => { notesCame = null } }
// The documents (paths, events, periods, prefs, notes, font) are plain JSON: their shapes are in types.ts.
let docs: Record<string, any> = {}
const base: Record<string, any> = {}, timers: Record<string, ReturnType<typeof setTimeout> | null> = {}, busy: Record<string, boolean> = {}
let seen = 0
export let mode = 'real', fixedToday: string | null = null

const json = (v: unknown) => JSON.stringify(v)
const clone = (v: any) => (v === undefined ? undefined : JSON.parse(json(v)))
const plain = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v)

// Leaves that differ: recursion into objects only, an array is one leaf; a missing from/to is an absent leaf.
export interface Change { path: string[]; from: unknown; to: unknown }
export function diff(a: unknown, b: unknown, path: string[] = []): Change[] {
  if (plain(a) && plain(b)) {
    return [...new Set([...Object.keys(a), ...Object.keys(b)])].flatMap(k => diff(a[k], b[k], [...path, k]))
  }
  if (a !== undefined && b !== undefined && json(a) === json(b)) return []
  return a === undefined && b === undefined ? [] : [{ path, from: a, to: b }]
}

export const read = <T,>(k: string, init?: T): T => docs[k] ?? init
export function write(k: string, v: unknown) {
  if (reader) return
  docs[k] = clone(v)
  if (mode === 'demo') return // the static demo keeps changes in memory only
  clearTimeout(timers[k]!)
  timers[k] = setTimeout(() => push(k), 300)
}

async function push(k: string): Promise<unknown> {
  timers[k] = null
  if (busy[k]) return (timers[k] = setTimeout(() => push(k), 300))
  const now = clone(docs[k]), changes = diff(base[k], now)
  if (!changes.length || (base[k] === undefined && ['[]', '{}'].includes(json(now)))) return
  busy[k] = true
  try {
    const r = await fetch('/api/patch', { method: 'POST', headers: { ...H, 'content-type': 'application/json' }, body: json({ doc: k, changes }) })
    if (r.status === 409) { // someone changed the same thing meanwhile: theirs stays, the page reloads with it
      base[k] = (await (await fetch('/api/state', { headers: H })).json()).docs[k]
      const last = +sessionStorage.getItem('path:conflict')! || 0
      sessionStorage.setItem('path:conflict', String(Date.now()))
      if (Date.now() - last > 30000) return location.reload()
      return console.error('Lines: conflict again on', k, '- keeping this page as it is') // never a reload loop
    }
    if (!r.ok) throw new Error(String(r.status))
    base[k] = now
    const { version, prev } = await r.json()
    if (prev === seen) seen = version // else someone else wrote too: the poll will bring it in
  } catch {
    timers[k] = setTimeout(() => push(k), 5000) // server away: keep the change, try again
  } finally {
    busy[k] = false
  }
}

const quiet = () => {
  const a = document.activeElement as HTMLElement | null
  return !Object.values(timers).some(Boolean) && !Object.values(busy).some(Boolean) &&
    !(a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)))
}

const born = new Date().toLocaleDateString('sv')
async function poll() {
  try {
    const { version } = await (await fetch('/api/version', { headers: H })).json()
    if (!quiet()) return
    // Past midnight, Today is another day (TODAY is read once, at the start).
    if (!fixedToday && new Date().toLocaleDateString('sv') !== born) return location.reload()
    if (version <= seen) return
    const s = await (await fetch('/api/state', { headers: H })).json()
    if (!quiet()) return // you started to write meanwhile: next tick
    setPeople(s.people ?? {})
    const other = Object.keys({ ...s.docs, ...base }).filter(k => json(s.docs[k]) !== json(base[k]))
    if (other.some(k => k !== 'notes' || !notesCame)) return location.reload()
    seen = s.version
    if (!other.length) return
    // Only the notes: they change in place, so a heads-up arrives while you look.
    base.notes = clone(s.docs.notes)
    docs.notes = s.docs.notes
    notesCame!(clone(s.docs.notes) ?? [])
  } catch { /* server away: try at the next tick */ }
}

// This browser's old data (before the server), sent once: the server keeps them in a file and takes the settings.
function legacy() {
  const out: Record<string, unknown> = {}
  for (const k of ['paths', 'events', 'periods', 'prefs', 'notes']) {
    try { const v = JSON.parse(localStorage.getItem(k)!); if (v != null) out[k] = v } catch { /* not JSON */ }
  }
  if (localStorage.getItem('font-id')) out.font = localStorage.getItem('font-id')
  return Object.keys(out).length ? out : null
}

// npm run demo: the fictional life of src/data.ts, in memory, no server.
export async function demo() {
  const d = await import('./data.ts')
  const events = Object.fromEntries(d.EVENTS.map(({ id, ...e }) => [String(id), e]))
  docs = { paths: { added: d.LINES.filter(l => l.id !== 'vita'), edit: {}, removed: [] }, events,
    periods: d.PERIODS, notes: d.NOTES }
  folk = d.PEOPLE
  mode = 'demo'
  fixedToday = d.TODAY
}

export async function hydrate() {
  if (import.meta.env?.MODE === 'demo') return demo()
  if (!reader && !localStorage.getItem('path:imported')) {
    const old = legacy()
    if (old) {
      const r = await fetch('/api/import', { method: 'POST', headers: { ...H, 'content-type': 'application/json' }, body: json({ docs: old }) })
      if (!r.ok) throw new Error('import ' + r.status)
    }
    localStorage.setItem('path:imported', '1')
  }
  const r = await fetch('/api/state', { headers: H })
  if (!r.ok) throw new Error('state ' + r.status)
  const s = await r.json()
  docs = s.docs
  for (const k in docs) base[k] = clone(docs[k])
  setPeople(s.people ?? {})
  fixedToday = s.today
  seen = s.version
  setInterval(poll, 5000)
}

// Settings › Identities and Activity talk to the same server.
export const api = (path: string, body?: unknown): Promise<any> => reader ? Promise.reject(new Error('Sola lettura')) : mode === 'demo' ? Promise.reject(new Error('not in the static demo: run the server'))
  : fetch('/api/' + path, body === undefined ? { headers: H }
  : { method: 'POST', headers: { ...H, 'content-type': 'application/json' }, body: json(body) })
  .then(async r => { const v = await r.json(); if (!r.ok) throw new Error(v.error ?? r.status); return v })
