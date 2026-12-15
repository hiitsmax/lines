// Model transform: the store's documents → what the phone shows, through the app's own model (src/model.ts).
// model.ts computes TODAY and keeps its state at import: run this in a fresh process per export (export.ts).
import { EVENTS, HORIZON, LINES, TODAY, inLine, isClosed, setEvents, setPaths } from '../src/model.ts'
import type { Docs } from './db.ts'

export interface PhonePath { index: number, parent: number, color: string, first: string, last: string, ended: boolean, name: string }
export interface PhoneEvent { date: string, w: number, level: number, mind: boolean, paths: number[], title: string }
export interface PhoneData {
  today: string, source: string
  kinds: string, open: string // already in the phone's wire form: "3:1,2:2,1:3" and "06:00=0,0,...;..."
  paths: PhonePath[], events: PhoneEvent[]
}

// What the phone's text cannot carry: curly quotes, tabs, newlines, emoji.
const clean = (s: string) => String(s).replace(/[’‘]/g, "'").replace(/[\t\n]/g, ' ').replace(/\p{Extended_Pictographic}️?/gu, '').trim()

export function transform(docs: Docs, source: string): PhoneData {
  setEvents(docs.events ?? {})
  setPaths(docs.paths ?? {})

  // As the app's level picker: the owner's override, then the event's category (both fixed), else its kind (the phone may override).
  const prefs = { kinds: { 3: 1, 2: 2, 1: 3 } as Record<number, number>, over: {} as Record<string, number>, ...docs.prefs }
  const fixed = (e: { id: string }): number => prefs.over?.[e.id] ?? (prefs.cats ?? []).find((c: any) => c.id === prefs.cat?.[e.id])?.lv ?? 0
  // The owner's opening slots, else the ones derived from the older 'when'.
  const when = prefs.when ?? { week: [1, 1, 2, 3, 0], end: [0, 2, 2, 3, 0] }
  const slots: { at: string, days: number[] }[] = prefs.open ?? [['01:00', 4], ['06:00', 0], ['09:00', 1], ['18:00', 2], ['22:00', 3]]
    .map(([at, k]: any[]) => ({ at, days: [...Array(5).fill(when.week[k]), when.end[k], when.end[k]] }))

  const paths = LINES.filter(l => l.id !== 'vita')
  const ix = new Map(paths.map((l, i) => [l.id, i]))
  const outPaths = paths.map((l, i): PhonePath => {
    const ds = EVENTS.filter(e => inLine(e, l.id) && e.date !== HORIZON).map(e => e.date).sort()
    if (!ds.length) ds.push(TODAY)
    return { index: i, parent: l.parent === 'vita' ? -1 : ix.get(l.parent!)!, color: l.color.slice(1).toUpperCase(),
      first: ds[0], last: ds.at(-1)!, ended: isClosed(l), name: clean(l.name) }
  })
  const events: PhoneEvent[] = []
  for (const e of [...EVENTS].sort((a, b) => b.date.localeCompare(a.date))) {
    const ps = e.lines.filter(id => ix.has(id)).map(id => ix.get(id)!)
    if (!ps.length) continue
    events.push({ date: e.date === HORIZON ? 'someday' : e.date, w: [1, 2, 3].includes(e.w) ? e.w : 2,
      level: Math.min(4, Math.max(0, fixed(e))), mind: !!e.mind, paths: ps, title: clean(e.title) })
  }
  return {
    today: TODAY, source,
    kinds: [3, 2, 1].map(w => w + ':' + (prefs.kinds[w] ?? 3)).join(','),
    open: [...slots].sort((a, b) => a.at.localeCompare(b.at)).map(s => s.at + '=' + s.days.join(',')).join(';'),
    paths: outPaths, events,
  }
}
