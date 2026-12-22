import { fixedToday, read } from './storage.ts'
import type { LifeEvent, Line, LineDef, PathsCfg, Period, PeriodView } from './types.ts'

// Everything comes from the owner's store (storage.ts); the trunk is the only line that is always there.
// The demo (src/data.ts) is a separate store with its own frozen today: in the browser (npm run demo) or seeded by the server.
export const HORIZON = '9999-12-31'
export const TODAY = fixedToday ?? new Date().toLocaleDateString('sv')
export const EVENTS: LifeEvent[] = []
const BASE: LineDef[] = [{ id: 'vita', name: 'Life', code: 'V', emoji: '🌱', color: '#F1EEE6' }]

// Sub-lines share their parent's hue, one lightness step each (metro branches share a colour).
const mix = (hex: string, t: number) => {
  const n = parseInt(hex.slice(1), 16)
  const to = t > 0 ? 255 : 0
  return '#' + [n >> 16, (n >> 8) & 255, n & 255]
    .map(v => Math.round(v + (to - v) * Math.abs(t)).toString(16).padStart(2, '0')).join('')
}

// The paths: the curated ones with the owner's edits over them (name, emoji, colour, closing date),
// the paths the owner added, less the ones removed. Rebuilt in place, so every import sees the change.
export const LINES: Line[] = []
export const byId: Record<string, Line> = {}
const subtree: Record<string, Set<string>> = {}
let opens = new Set<string>()
let cfg: PathsCfg = {}
export function setPaths(c: PathsCfg = {}) {
  cfg = c
  const { edit = {}, added = [], removed = [] } = c
  LINES.length = 0
  for (const k in byId) delete byId[k]
  for (const b of [...BASE, ...added]) if (!removed.includes(b.id) && (!b.parent || byId[b.parent])) {
    const l = { ...b, ...edit[b.id], kids: [] as Line[] } as Line
    l.depth = l.parent ? byId[l.parent].depth + 1 : 0
    byId[l.id] = l
    if (l.parent) byId[l.parent].kids.push(l)
    LINES.push(l)
  }
  for (const l of LINES) l.emoji ||= byId[l.parent!]?.emoji
  for (const l of LINES) if (!l.color) {
    const p = byId[l.parent!]
    l.color = mix(p.color, [0, 0.34, -0.3, 0.56][p.kids.indexOf(l) % 4])
  }
  const walk = (l: Line): Set<string> => (subtree[l.id] = new Set([l.id, ...l.kids.flatMap(k => [...walk(k)])]))
  walk(byId.vita)
  opens = new Set(LINES.map(l => EVENTS.filter(e => inLine(e, l.id)).sort(byDate)[0]?.id).filter(Boolean))
}
export const inLine = (e: { lines: string[] }, id: string) => e.lines.some(l => subtree[id]?.has(l))
export const countIn = (id: string) => EVENTS.filter(e => inLine(e, id)).length

export const pathTo = (id: string) => {
  const p: string[] = []
  for (let l = byId[id]; l; l = byId[l.parent!]) p.unshift(l.id)
  return p
}
export const isClosed = (l: LineDef) => !!l.to && l.to < TODAY

// Collapsed lines group their events by period; deeper means finer.
const grainOf = (c: Line) => (c.kids.length ? (c.depth === 0 ? 'q' : 'm') : 'e')
const keyOf = (e: LifeEvent, g: string) =>
  g === 'e' ? 'e' + e.id : g === 'm' ? e.date.slice(0, 7) : g === 'y' ? e.date.slice(0, 4) : e.date.slice(0, 4) + 'q' + Math.ceil(+e.date.slice(5, 7) / 3)
const RANK: Record<string, number> = { y: 4, q: 3, m: 2, g: 2, e: 1 }

export function columnsFor(route: string[]): { trunk: Line | null, cols: Line[] } {
  if (!route.length) return { trunk: null, cols: [byId.vita] }
  const node = byId[route.at(-1)!]
  if (!node.kids.length) return { trunk: null, cols: [node] }
  const first = (c: Line) => EVENTS.filter(e => inLine(e, c.id)).reduce((m, e) => (e.date < m ? e.date : m), '9999')
  // Later lines sit nearer the trunk, so their branch never crosses an older line.
  return { trunk: node, cols: [...node.kids].sort((a, b) => first(b).localeCompare(first(a))) }
}

// zoom: the home's grain (y, q, m, e), like the zoom levels of a photo library.
// only: which events to show (the home shows milestones only).
// hold: an event kept where it was (the one open), whatever it has been changed to meanwhile.
// A station: one line's stop in a row, with the events it groups. A row: the stations that share events.
export interface Station { ci: number; col: Line; grain: string; events: LifeEvent[] }
// The row for today (oggi) has none of the rest.
export interface Row { oggi?: boolean; stations: Station[]; events: LifeEvent[]; top: LifeEvent; grain: string; date: string; future: boolean }
export function buildView(route: string[], zoom?: string | null, only?: ((e: LifeEvent) => boolean) | null, hold?: Pick<LifeEvent, 'id' | 'lines'> | null) {
  const { trunk, cols } = columnsFor(route)
  const stations: Station[] = []
  cols.forEach((col, ci) => {
    const grain = zoom || grainOf(col)
    const groups = new Map<string | number, LifeEvent[]>()
    // 'g' (moments): a run of the line's events with no pause longer than three weeks; today ends a run.
    let run = 0, prev: LifeEvent | null = null
    for (const e of EVENTS.filter(e => (hold?.id === e.id ? inLine(hold!, col.id) : inLine(e, col.id) && (!only || only(e)))).sort(byDate)) {
      if (grain === 'g' && prev && (gap(prev.date, e.date) > PAUSE || (prev.date <= TODAY) !== (e.date <= TODAY))) run++
      prev = e
      const k = grain === 'g' ? run : keyOf(e, grain)
      groups.set(k, [...(groups.get(k) || []), e])
    }
    for (const events of groups.values()) stations.push({ ci, col, grain, events })
  })

  // Stations that share an event become one row: an interchange.
  const up = stations.map((_, i) => i)
  const find = (i: number): number => (up[i] === i ? i : (up[i] = find(up[i])))
  const seen = new Map<string, number>()
  stations.forEach((s, i) => s.events.forEach(e => {
    if (seen.has(e.id)) up[find(i)] = find(seen.get(e.id)!)
    else seen.set(e.id, i)
  }))
  const byRoot = new Map<number, Station[]>()
  stations.forEach((s, i) => byRoot.set(find(i), [...(byRoot.get(find(i)) || []), s]))

  const rows: Row[] = [...byRoot.values()].map(group => {
    // Two stations of one line can meet through a third line: fold them into one.
    const st = [...group.reduce((m, s) => {
      const had = m.get(s.ci)
      m.set(s.ci, had ? { ...had, events: [...had.events, ...s.events].sort((x, y) => x.date.localeCompare(y.date)) } : s)
      return m
    }, new Map<number, Station>()).values()]
    const events = [...new Map(st.flatMap(s => s.events).map(e => [e.id, e])).values()]
      .sort((a, b) => a.date.localeCompare(b.date))
    const top = [...events].sort((a, b) => b.w - a.w || a.date.localeCompare(b.date))[0]
    const grain = st.map(s => s.grain).sort((a, b) => RANK[b] - RANK[a])[0]
    return { stations: st.sort((a, b) => a.ci - b.ci), events, top, grain, date: events[0].date, future: events[0].date > TODAY }
  // Within a day by time; what has no time lasts all day, so it comes last (the list shows the newest first).
  }).sort((a, b) => a.date.localeCompare(b.date) || (a.top.time ?? '24').localeCompare(b.top.time ?? '24') || a.stations[0].ci - b.stations[0].ci)

  let oggi = rows.findIndex(r => r.future)
  if (oggi < 0) oggi = rows.length
  rows.splice(oggi, 0, { oggi: true } as Row)
  return { trunk, cols, rows, oggi }
}

// What a station groups: the sub-lines of its column that hold its events.
export function branches(s: Station) {
  if (!s.col.kids.length) return [{ line: s.col, events: s.events }]
  return s.col.kids
    .map(k => ({ line: k, events: s.events.filter(e => inLine(e, k.id)) }))
    .filter(b => b.events.length)
}

// ---- Home: chapters and moments, found from the data, not from the calendar ----

const DAY = 864e5
const gap = (a: string, b: string) => (+new Date(b) - +new Date(a)) / DAY
const byDate = (a: LifeEvent, b: LifeEvent) => a.date.localeCompare(b.date)

// Importance by rules, so no one has to rank events by hand:
// the first event of a line, an event on several lines, a one-off title, and the owner's own mark (w).
let seen = new Map<string, number>()
export const score = (e: LifeEvent) =>
  (opens.has(e.id) ? 2 : 0) + (e.lines.length - 1) + (seen.get(e.title.toLowerCase()) === 1 ? 1 : 0) + (e.w - 1)

// Inside a line, a moment is a run of events with no pause longer than three weeks; today ends one.
const PAUSE = 21


// Event kinds; each shows from a detail level the owner picks (1 → 3), and any event can override it.
export const KINDS = [{ w: 3, name: 'Milestones' }, { w: 2, name: 'Events' }, { w: 1, name: 'Routine' }]

// The owner's events, by id (dates, time, paths, kind), applied in place: an event keeps its object.
const objs = new Map<string, LifeEvent>()
export function setEvents(all: Record<string, Partial<LifeEvent>> = {}) {
  EVENTS.length = 0
  for (const [id, v] of Object.entries(all)) if (v?.title && v.date) {
    const e = objs.get(id) ?? ({} as LifeEvent)
    for (const f in e) delete e[f as keyof LifeEvent]
    objs.set(id, Object.assign(e, { w: 2, mind: false, lines: [] }, v, { id }))
    EVENTS.push(e)
  }
  seen = EVENTS.reduce((m, e) => m.set(e.title.toLowerCase(), (m.get(e.title.toLowerCase()) || 0) + 1), new Map<string, number>())
  setPaths(cfg)
}

const load = (k: string) => read(k, {})
setEvents(load('events'))
setPaths(load('paths'))

// Periods: sections of a path, free to overlap; each gets a lane beside its path's line.
// The owner's (mine) plus, when seed, the path's closed sub-paths.
const firstOf = (id: string) => EVENTS.filter(e => inLine(e, id)).sort(byDate)[0]?.date
export const periodsOf = (id: string, mine: Period[] = [], seed = true) => {
  const ps = ([
    ...(seed ? byId[id].kids.filter(k => k.to).map(k => ({ id: k.id, name: k.name, color: k.color, from: firstOf(k.id), to: k.to, seed: true })) : []),
    ...mine.filter(p => p.line === id).map(p => ({ ...p, color: byId[id].color })),
  ] as PeriodView[]).filter(p => p.from).sort((a, b) => a.from.localeCompare(b.from))
  const ends: string[] = []
  for (const p of ps) {
    let k = ends.findIndex(end => end < p.from)
    if (k < 0) k = ends.length
    ends[k] = p.to ?? HORIZON
    p.lane = k
  }
  return ps
}

// When an event happens, in words: its rhythm if it recurs, then its time (weekdays · 09:30).
export const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
export const rhythm = (e: Pick<LifeEvent, 'repeat' | 'time'>) => [
  e.repeat?.length && (e.repeat.length === 7 ? 'every day' : e.repeat.join() === '1,2,3,4,5' ? 'weekdays' : e.repeat.map(d => DAYS[d - 1]).join(', ')),
  e.time,
].filter(Boolean).join(' · ')
