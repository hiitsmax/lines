import { buildView, EVENTS, HORIZON, inLine, isClosed, TODAY } from '../model.ts'
import type { LifeEvent, Line, Prefs } from '../types.ts'
import { placeRows, rowOf, spaceOf, timeOf, toDesc, type DescRow } from './time.ts'

// ---- Two places. Home: every path side by side, in its colour, its periods along it. A path: its sub-paths.
// Two pinches. On a line: into that path (out: back home). On the list: detail, Big → Main → All → Trivial things.
// One geometry for everything: y(row) for the rows, the stops, the lines and the periods; x(line, row) for the lines.

// On a phone the map is drawn narrower, so the titles keep room beside it: closer lanes, thinner lines, smaller
// marks (Z scales the marks). Read once: crossing 600 px takes a reload.
export const PHONE = matchMedia('(max-width: 600px)').matches
export const Z = PHONE ? 0.7 : 1
// The top band on a phone (mobile.css): what rides at the screen's top (names, period labels, the month) keeps below it.
export const BAND = PHONE ? 64 : 0
matchMedia('(max-width: 600px)').addEventListener('change', () => location.reload())
export const S = PHONE ? 24 : 48, TR = PHONE ? 12 : 20, LW = PHONE ? 4 : 6, P = PHONE ? 12 : 24, PW = PHONE ? 10 : 20, PG = PHONE ? 10 : 18, GAP = 50

export interface Pt { x: number; y: number }
// A line as drawn: its solid run (the past), its dashed run (what is in mind), the straight runs that can hold its name.
// on: truthy when the line is lit.
export interface Track { c: Line; ci: number; solid: Pt[] | null; dash: Pt[] | null; on: unknown; closed: boolean; runs: { x: number; top: number; bot: number }[] }
// Where a line leaves the trunk (dir 1) or rejoins it (dir -1).
export interface Joint { k: Track; p: Pt; dir: number }
// A line's name pill, and what it can melt into: a stop (r), a link (h) or Oggi.
export interface Chip { key: string; id: string; name: string; color: string; on: unknown; x: number; top: number; bot: number; h: number }
export interface Shape { i: number; a: number; b: number; y: number; h?: number; r?: number; now?: boolean; link?: boolean; foreign?: number[] }

// Where each line runs, from all its events, whatever the detail: the geometry never depends on what is shown.
export const spansOf = (cols: Line[]) => cols.map(c => {
  const ds = EVENTS.filter(e => inLine(e, c.id)).map(e => e.date).sort()
  const closed = isClosed(c)
  return { from: ds[0], to: closed ? c.to : TODAY, fut: closed ? null : ds.findLast(d => d > TODAY) ?? null, closed }
})
export type Span = ReturnType<typeof spansOf>[number]

// A line keeps one x for its whole life: no line ever moves to make room for another. Lines running today
// sit on the left, oldest first; going back in time, a line that has ended takes the first lane free over its span.
export const lanesFor = (cols: Line[], spans: Span[]) => {
  const ids = cols.flatMap((_, ci) => (spans[ci].from ? [ci] : []))
  const out: number[] = [], busy: [string, string][][] = []
  ids.filter(ci => !spans[ci].closed).sort((a, b) => spans[a].from!.localeCompare(spans[b].from!) || a - b)
    .forEach((ci, k) => { out[ci] = k; busy[k] = [[spans[ci].from!, HORIZON]] })
  for (const ci of ids.filter(ci => spans[ci].closed).sort((a, b) => spans[b].to!.localeCompare(spans[a].to!))) {
    const { from, to } = spans[ci]
    let k = busy.findIndex(iv => iv.every(([f, e]) => e < from! || f > to!))
    if (k < 0) busy[k = busy.length] = []
    busy[k].push([from!, to!])
    out[ci] = k
  }
  return out
}

// Pinching toward another level: where that level puts each row of this one, and what it adds.
export const previewOf = (d2: number | null, desc: DescRow[], cfg: ReturnType<typeof timeOf>, route: string[], prefs: Prefs, lvl: (e: LifeEvent) => number, held: Pick<LifeEvent, 'id' | 'lines'> | null) => {
  if (d2 == null) return null
  const c2 = timeOf(prefs, d2)
  const desc2 = toDesc(buildView(route, 'e', e => lvl(e) <= d2 + 1, held).rows)
  const sp2 = spaceOf(desc2, c2)
  const Y2 = placeRows(sp2, rowOf(c2, d2, PHONE))
  const at = new Map(desc2.flatMap((r, j): [string, number][] => (r.oggi ? [['oggi', j]] : r.events.map(e => [e.id, j]))))
  const of = desc.map(r => at.get(r.oggi ? 'oggi' : r.top.id))
  // A row that stays lands on its new place; one that goes folds into the next older row that stays.
  const to = desc.map((r, i) => (of[i] != null ? Y2.y[of[i]!] : Y2.y[desc2.findIndex(q => q.date <= r.date)] ?? Y2.h))
  const kept = desc.flatMap((_, i) => (of[i] != null ? [i] : []))
  const taken = new Set(of)
  const incoming = desc2.flatMap((r, j) => (taken.has(j) || r.oggi || r.date === HORIZON ? [] : [{ r, y: Y2.y[j] }]))
  // The day ticks the next level adds, where it has empty days and this one has none.
  const ticks = c2.dividers === 'day' && c2.empty !== cfg.empty
    ? sp2.flatMap((g, j) => (g && !g.fold && g.p >= 4 ? Array.from({ length: g.n }, (_, k) => Y2.y[j] + rowOf(c2, d2, PHONE) / 2 + (k + 0.5) * g.p) : [])) : []
  return { to, gone: of.map(j => j == null), kept, incoming, ticks, empty: sp2.some(Boolean) }
}

// Where x changes, a switch (a soft S) halfway between the rows.
export const toD = (p: Pt[]) => p.reduce((d, q, k) => {
  if (!k) return `M${q.x} ${q.y}`
  const o = p[k - 1]
  if (Math.abs(q.x - o.x) < 0.5) return d + ` L${o.x} ${q.y}`
  const m = (o.y + q.y) / 2, h = Math.max(0, Math.min(Math.abs(q.x - o.x), Math.abs(o.y - q.y) - 4)) / 2
  return d + ` L${o.x} ${m + h} C${o.x} ${m} ${q.x} ${m} ${q.x} ${m - h} L${q.x} ${q.y}`
}, '')
export const jointD = (j: Joint) => {
  const y = j.p.y + j.dir * (j.p.x - TR), m = (y + j.p.y) / 2
  return `M${TR} ${y} C${TR} ${m} ${j.p.x} ${m} ${j.p.x} ${j.p.y}`
}
// A line swelling between two heights: wide in the middle, flowing back into the line at both ends.
export const swell = (x: number, top: number, bot: number, w = 18, r = 14) => {
  const a = x - w / 2, b = x + w / 2, l = x - LW / 2, m = x + LW / 2
  return `M${l} ${top - r} C${l} ${top - r / 3} ${a} ${top - r / 2} ${a} ${top + 4} L${a} ${bot - 4} C${a} ${bot + r / 2} ${l} ${bot + r / 3} ${l} ${bot + r}`
    + ` L${m} ${bot + r} C${m} ${bot + r / 3} ${b} ${bot + r / 2} ${b} ${bot - 4} L${b} ${top + 4} C${b} ${top - r / 2} ${m} ${top - r / 3} ${m} ${top - r} Z`
}
// A bar shared by its lines: each colour from its line to halfway to the next. Alive, the borders between
// colours sway a little, one way then the other (--j breathes between -1 and 1).
export const share = (ms: { x: number; color: string }[], a: number, b: number, h: number) => {
  ms = [...ms].sort((p, q) => p.x - q.x)
  const sway = (k: number) => (k > 0 && k < ms.length ? `calc(var(--j) * ${k % 2 ? 6 : -6}px)` : '0px')
  return ms.map((m, k) => {
    const last = k === ms.length - 1, l = k ? (ms[k - 1].x + m.x) / 2 : a, r = last ? b : (m.x + ms[k + 1].x) / 2
    const rr = !k && last ? `${h}px` : !k ? `${h}px 0 0 ${h}px` : last ? `0 ${h}px ${h}px 0` : '0'
    return { k, ...m, l, r, rr, clip: `inset(0 calc(${b - r}px - ${sway(k + 1)}) 0 calc(${l - a}px + ${sway(k)}) round ${rr})` }
  })
}
export const chipY = (c: Chip, vt: number) => Math.max(c.top + 30, Math.min(c.bot - 30 - c.h, vt + 40 + BAND))
// A name's pill, melted (a goo filter on a small group) into its line and into whatever it meets nearby:
// as it slides, it flows into a stop or an interchange (only the piece of it close by) and back out of it.
// A line passing over a bar it is not part of never melts into it.
export const nearChip = (c: Chip, y: number, shapes: Shape[]) => shapes.filter(s => s.a - 1 <= c.x && c.x <= s.b + 1 && s.y > y - 40 && s.y < y + c.h + 40 && !s.foreign?.some(x => Math.abs(x - c.x) < 1))
