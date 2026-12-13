// Lines' data live in the local server (server/lines_server.py): SQLite, every change saved with who made
// it. The app reads them once at start (hydrate, before App loads), keeps a copy here, and write() sends
// only the leaves that changed. When an agent changes something, the page reloads at the next quiet moment.
const H = { 'x-path': '1' }
let docs = {}
const base = {}, timers = {}, busy = {}
let seen = 0
export let mode = 'real', fixedToday = null, me = null

const json = v => JSON.stringify(v)
const clone = v => (v === undefined ? undefined : JSON.parse(json(v)))
const plain = v => v !== null && typeof v === 'object' && !Array.isArray(v)

// Leaves that differ: recursion into objects only, an array is one leaf; a missing from/to is an absent leaf.
export function diff(a, b, path = []) {
  if (plain(a) && plain(b)) {
    return [...new Set([...Object.keys(a), ...Object.keys(b)])].flatMap(k => diff(a[k], b[k], [...path, k]))
  }
  if (a !== undefined && b !== undefined && json(a) === json(b)) return []
  return a === undefined && b === undefined ? [] : [{ path, from: a, to: b }]
}

export const read = (k, init) => docs[k] ?? init
export function write(k, v) {
  docs[k] = clone(v)
  if (mode === 'demo') return // the static demo keeps changes in memory only
  clearTimeout(timers[k])
  timers[k] = setTimeout(() => push(k), 300)
}

async function push(k) {
  timers[k] = null
  if (busy[k]) return (timers[k] = setTimeout(() => push(k), 300))
  const now = clone(docs[k]), changes = diff(base[k], now)
  if (!changes.length || (base[k] === undefined && ['[]', '{}'].includes(json(now)))) return
  busy[k] = true
  try {
    const r = await fetch('/api/patch', { method: 'POST', headers: { ...H, 'content-type': 'application/json' }, body: json({ doc: k, changes }) })
    if (r.status === 409) { // someone changed the same thing meanwhile: theirs stays, the page reloads with it
      base[k] = (await (await fetch('/api/state', { headers: H })).json()).docs[k]
      const last = +sessionStorage.getItem('path:conflict') || 0
      sessionStorage.setItem('path:conflict', Date.now())
      if (Date.now() - last > 30000) return location.reload()
      return console.error('Lines: conflict again on', k, '- keeping this page as it is') // never a reload loop
    }
    if (!r.ok) throw new Error(r.status)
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
  const a = document.activeElement
  return !Object.values(timers).some(Boolean) && !Object.values(busy).some(Boolean) &&
    !(a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)))
}

async function poll() {
  try {
    const { version } = await (await fetch('/api/version', { headers: H })).json()
    if (version <= seen || !quiet()) return
    const s = await (await fetch('/api/state', { headers: H })).json()
    if (Object.keys({ ...s.docs, ...base }).some(k => json(s.docs[k]) !== json(base[k]))) location.reload()
    else seen = s.version
  } catch { /* server away: try at the next tick */ }
}

// This browser's old data (before the server), sent once: the server keeps them in a file and takes the settings.
function legacy() {
  const out = {}
  for (const k of ['paths', 'events', 'periods', 'prefs', 'todos', 'notes']) {
    try { const v = JSON.parse(localStorage.getItem(k)); if (v != null) out[k] = v } catch { /* not JSON */ }
  }
  if (localStorage.getItem('font-id')) out.font = localStorage.getItem('font-id')
  return Object.keys(out).length ? out : null
}

// npm run demo: the fictional life of src/data.js, in memory, no server.
export async function demo() {
  const d = await import('./data.js')
  const events = Object.fromEntries(d.EVENTS.map(({ id, ...e }) => [String(id), e]))
  docs = { paths: { added: d.LINES.filter(l => l.id !== 'vita'), edit: {}, removed: [] }, events,
    periods: d.PERIODS, todos: d.TODOS, notes: d.NOTES }
  mode = 'demo'
  fixedToday = d.TODAY
}

export async function hydrate() {
  if (import.meta.env.MODE === 'demo') return demo()
  if (!localStorage.getItem('path:imported')) {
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
  ;({ mode, me } = s)
  fixedToday = s.today
  seen = s.version
  setInterval(poll, 5000)
}

// Settings › Identities and Activity talk to the same server.
export const api = (path, body) => mode === 'demo' ? Promise.reject(new Error('not in the static demo: run the server'))
  : fetch('/api/' + path, body === undefined ? { headers: H }
  : { method: 'POST', headers: { ...H, 'content-type': 'application/json' }, body: json(body) })
  .then(async r => { const v = await r.json(); if (!r.ok) throw new Error(v.error ?? r.status); return v })
