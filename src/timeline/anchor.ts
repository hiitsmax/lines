import { calm } from '../lib/util.ts'

// Where a pinch or a move began: the row's dates, its middle on screen, and (into a line) the x it left from.
export interface Anchor { end: string; id?: string; top: number; mid: number; sub?: string; x?: number }

// ---- One anchor for every move: the row you act on stays where it was. Rows are newest first.
// Rows run top to bottom, so a binary search finds the one under y with a handful of measures, not one per row.
// With x, the row drawn under the pointer wins: an open row's hint hangs below its box, and the pointer on it means
// that row, not the next one.
export const rowAt = (y: number, x?: number) => {
  const hit = x != null && document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-end]')
  if (hit) return hit
  const all = document.querySelectorAll<HTMLElement>('[data-end]')
  let lo = 0, hi = all.length
  while (lo < hi) { const m = (lo + hi) >> 1; if (all[m].getBoundingClientRect().bottom >= y) hi = m; else lo = m + 1 }
  return all[lo]
}
export const mark = (el: HTMLElement | null | undefined): Anchor | null | undefined => {
  if (!el) return el
  const r = el.getBoundingClientRect()
  return { end: el.dataset.end!, id: el.dataset.id, top: r.top, mid: r.top + r.height / 2, sub: el.dataset.sub }
}
// The same event if it still has a row, else the first row at or before its day; their middles meet, since a row
// can change height from one level to the next (its stop sits in the middle).
export const restore = (a: Anchor) => {
  const all = [...document.querySelectorAll<HTMLElement>('[data-end]')]
  const el = (a.id && all.find(e => e.dataset.id === a.id)) || (all.find(e => e.dataset.date! <= a.end) ?? all.at(-1))
  if (!el) return
  const r = el.getBoundingClientRect()
  scrollBy(0, r.top + r.height / 2 - a.mid)
}
export const toOggi = () => {
  const o = document.querySelector('.item.oggi')
  if (o) scrollTo({ top: o.getBoundingClientRect().top + scrollY - innerHeight * 0.32 })
}
export const center = () => mark(rowAt(innerHeight * 0.4))
// Level and line changes keep their relation visible: before a change the rows are photographed;
// after it, each new row starts where the rows it came from (or went into) were, then slides home.
let before: { date: string; end: string; top: number; title?: string | null }[] | null = null
const titleOf = (el: Element) => el.querySelector('.name')?.firstChild?.textContent
export const shot = () => {
  before = [...document.querySelectorAll<HTMLElement>('.line [data-end]')].map(el => ({ date: el.dataset.date!, end: el.dataset.end!, top: el.getBoundingClientRect().top, title: titleOf(el) }))
}
export const morph = () => {
  const old = before
  before = null
  if (!old || calm()) return
  // The usual unfold would fight the slide.
  for (const a of document.getAnimations()) if ((a as CSSAnimation).animationName === 'arrive') a.cancel()
  const ease = { duration: 520, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' }
  for (const el of document.querySelectorAll<HTMLElement>('.line [data-end]')) {
    const src = old.filter(o => o.date <= el.dataset.end! && el.dataset.date! <= o.end)
    if (!src.length) { el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 120 }); continue }
    const dy = src.reduce((t, o) => t + o.top, 0) / src.length - el.getBoundingClientRect().top
    // The row that keeps its title stays solid; the ones split out of it (or folded in) fade.
    const kept = src.some(o => o.title === titleOf(el))
    el.animate([{ transform: `translateY(${dy}px)`, opacity: kept ? 1 : 0 }, { transform: 'none', opacity: 1 }], ease)
  }
  for (const el of document.querySelectorAll('.line .chapter')) el.animate([{ opacity: 0 }, { opacity: 1 }], { ...ease, delay: 160 })
}
