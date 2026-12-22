import type { CSSProperties } from 'react'
import { HORIZON, TODAY, type Row } from '../model.ts'
import type { Prefs, TimeCfg } from '../types.ts'
import type { Anchor } from './anchor.ts'

// ---- Time, read like a railway timetable (agreed with GPT-6.3 Astra): a ruler runs down the right edge of the date
// column. Ticks say time passes, stops say something happened, the lines say the story goes on, unbroken.
// Per level: which unit the ruler marks (the larger ones come with it), whether empty days take room, and whether
// the time since the event before is written.
const TIME: TimeCfg[] = [
  { dividers: 'year', empty: null, elapsed: false },
  { dividers: 'year', empty: null, elapsed: false },
  { dividers: 'month', empty: null, elapsed: false },
  { dividers: 'day', empty: 'calendar', elapsed: false },
]
// How empty time shows: calendar (every day the same height, longer empty stretches folded into one written line),
// compressed (empty days take a little room, finer the longer the run) or text (no room: the time since is written).
export const EMPTY = ['calendar', 'compressed', 'text']
export const CAL = 44, FOLD = 14
export const rowOf = (cfg: TimeCfg, d: number, phone = false) => (cfg.empty === 'calendar' ? phone ? 56 : CAL : ROW[d])
export const timeOf = (prefs: Prefs, d: number): TimeCfg => ({ ...TIME[d], ...prefs.time?.[d] })
const ROW = [96, 76, 64, 56]
export const UNITS = ['day', 'week', 'month', 'year']
export const dayN = (d: string) => Math.round(Date.parse(d) / 864e5)
export const dayS = (n: number) => new Date(n * 864e5).toISOString().slice(0, 10)
const unitOf = (u: string, d: string) => (u === 'year' ? d.slice(0, 4) : u === 'month' ? d.slice(0, 7) : u === 'week' ? Math.floor((dayN(d) + 3) / 7) : d)
// The strongest unit that turns between two days, among those the level marks.
export const turn = (cfg: TimeCfg, a: string, b: string) => {
  if (!cfg.dividers || a === HORIZON || b === HORIZON) return null
  for (let k = UNITS.length - 1; k >= UNITS.indexOf(cfg.dividers); k--) if (unitOf(UNITS[k], a) !== unitOf(UNITS[k], b)) return UNITS[k]
  return null
}
// The month gets its own lane (and the rows only their day) once the ruler marks months or finer.
export const monthLane = (cfg: TimeCfg) => !!cfg.dividers && cfg.dividers !== 'year'
// Empty days: the first three and the last three of a run 12 px each, the ones between 3 px, like the fine
// graduations of a ruler. Each still gets its tick. A run is one element, however long.
const EDGE = 12, FINE = 3
const runH = (n: number) => (n <= 6 ? n * EDGE : 6 * EDGE + (n - 6) * FINE)
// The day under the k-th slot of a run sits at (k - 1) * p: inside one run every day has the same pitch.
// Monday's ISO week, to write beside it: W51.
export const weekOf = (D: number) => {
  const dow = (new Date(D * 864e5).getUTCDay() + 6) % 7
  if (dow) return null
  const t = new Date((D + 3) * 864e5)
  return 'W' + (Math.floor((D + 3 - Date.UTC(t.getUTCFullYear(), 0, 1) / 864e5) / 7) + 1)
}
export const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
// The room under each row: its empty days down to the next older row, and the units that turn among them.
export interface Space { n: number; h: number; p: number; fold: boolean; A: number; marks: { y: number; u: string; week: string | null; label: string }[] }
export const spaceOf = (desc: DescRow[], cfg: TimeCfg) => desc.map((a, i): Space | null => {
  const b = desc[i + 1]
  if (!b || !(cfg.empty === 'calendar' || cfg.empty === 'compressed') || a.date === HORIZON || b.end === HORIZON) return null
  const n = dayN(a.date) - dayN(b.end) - 1
  if (n < 1) return null
  // A unit turns at the top of the day it starts on (going down, the older one begins below): so the marks are the
  // Mondays, firsts of the month and New Year's days among these days, found directly, not day by day.
  const fold = cfg.empty === 'calendar' && n > FOLD
  const p = cfg.empty === 'compressed' ? runH(n) / n : fold ? CAL / n : CAL
  const A = dayN(a.date), from = A - n + 1, rank = UNITS.indexOf(cfg.dividers!), at = new Map<number, string>()
  const add = (D: number, u: string) => { if (D >= from && D <= A && UNITS.indexOf(u) >= rank && !(UNITS.indexOf(at.get(D)!) > UNITS.indexOf(u))) at.set(D, u) }
  if (cfg.dividers && rank <= 1) for (let D = from + (((4 - from) % 7) + 7) % 7; D <= A; D += 7) add(D, 'week')
  if (cfg.dividers) {
    const d0 = new Date(from * 864e5)
    for (let m = d0.getUTCMonth() + (d0.getUTCDate() > 1 ? 1 : 0); ; m++) {
      const D = Date.UTC(d0.getUTCFullYear(), m, 1) / 864e5
      if (D > A) break
      add(D, ((m % 12) + 12) % 12 === 0 ? 'year' : 'month')
    }
  }
  const marks = [...at].sort((x, y) => y[0] - x[0]).map(([D, u]) => ({ y: (A - D) * p, u, week: u === 'week' ? weekOf(D) : null, label: u === 'week' ? '' : MON[new Date((D - 1) * 864e5).getUTCMonth()] }))
  return { n, h: n * p, p, fold, A, marks: fold ? [] : marks }
})
// Row centres from the top, for rows of height H and the room under each.
export const placeRows = (space: (Space | null)[], H: number) => {
  const y: number[] = []
  let at = 0
  for (let i = 0; i < space.length; i++) { y.push(at + H / 2); at += H + (space[i]?.h ?? 0) }
  return { y, h: at }
}
// The time since the event before, in calendar units: 12d, 1mo 14d, 1y 2mo. Same day or next day: nothing.
export const since = (a: string, b: string) => {
  if (dayN(a) - dayN(b) < 2) return null
  let mo = (+a.slice(0, 4) - +b.slice(0, 4)) * 12 + (+a.slice(5, 7) - +b.slice(5, 7))
  if (+a.slice(8) < +b.slice(8)) mo--
  const d = dayN(a) - dayN(dayS(Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1 + mo, +b.slice(8)) / 864e5))
  const y = Math.floor(mo / 12)
  return y ? `${y}y${mo % 12 ? ` ${mo % 12}mo` : ''}` : mo ? `${mo}mo${d ? ` ${d}d` : ''}` : `${d}d`
}
// A row with the day it ends on; newest first.
export type DescRow = Row & { end: string }
export const toDesc = (rows: Row[]): DescRow[] => rows.map(r => (r.oggi ? { ...r, date: TODAY, end: TODAY } : { ...r, end: r.events.at(-1)!.date })).reverse()

// Where "You are here" goes among today's rows: under the last one still to come (all-day ones count as such),
// or right under Today when everything is done. now: HH:MM.
export const ahead = (r: DescRow, now: string) => !r.top.time || r.top.time > now
export const hereAt = (desc: DescRow[], now: string) => desc.findLastIndex(r => r.oggi || (r.date === TODAY && ahead(r, now)))

// Rows unfold from the anchor: the nearer, the sooner.
export const unfold = (i: number, ai: number): CSSProperties => ({ '--d': Math.min(Math.abs(i - ai), 14), '--dir': i < ai ? -1 : 1 })
export const anchorIndex = (rows: DescRow[], a: Anchor | null | undefined) => {
  const i = a ? rows.findIndex(r => r.date <= a.end) : -1
  return i >= 0 ? i : rows.findIndex(r => r.oggi)
}
