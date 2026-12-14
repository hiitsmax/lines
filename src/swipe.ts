import type { Pager } from './paging.ts'

// Touch paging: one finger sideways turns the pages, as two fingers do on a trackpad (paging.ts): the pages follow
// the finger 1:1. A finger is less sure than a trackpad, so it turns at most one page, and only past a quarter of
// the screen or with a flick (0.45 px/ms over 24 px). A finger that starts mainly up or down (dx under 1.5 × dy)
// is the browser's scroll; one that starts at a screen edge is the system's back gesture; a second finger is a
// pinch and puts the pages back. Not on what takes a drag of its own (fields, the period form, an open note).
const OWN = 'input, textarea, select, [contenteditable], dialog, .pform, .emopop'
const EDGE = 16
interface G { x0: number; y0: number; lock: 'x' | 'y' | null; from: number; p0: number; p: number; v: { t: number; x: number }[] }
export function swipe({ panNow, setPan, stop, side, width, first, last, settle }: Pager) {
  let g: G | null = null
  const back = () => { if (g?.lock === 'x') settle(g.from, 0); g = null }
  const start = (e: TouchEvent) => {
    if (e.touches.length > 1) return back()
    const t = e.touches[0]
    g = (e.target as Element).closest?.(OWN) || t.clientX < EDGE || t.clientX > innerWidth - EDGE ? null
      : { x0: t.clientX, y0: t.clientY, lock: null, from: 0, p0: 0, p: 0, v: [] }
  }
  const move = (e: TouchEvent) => {
    if (!g || e.touches.length > 1) return
    const t = e.touches[0], dx = t.clientX - g.x0, dy = t.clientY - g.y0
    if (!g.lock) {
      if (Math.hypot(dx, dy) < 10) return
      g.lock = Math.abs(dx) > 1.5 * Math.abs(dy) ? 'x' : 'y'
      if (g.lock === 'y') return
      stop()
      g.from = side()
      g.p0 = panNow()
    }
    if (g.lock === 'y') return
    if (e.cancelable) e.preventDefault()
    g.p = Math.min(Math.min(last, g.from + 1), Math.max(Math.max(first, g.from - 1), g.p0 - dx / width()))
    setPan(g.p)
    g.v.push({ t: e.timeStamp, x: t.clientX })
    if (g.v.length > 6) g.v.shift()
  }
  const end = (e: TouchEvent) => {
    if (!g || g.lock !== 'x' || e.touches.length) return
    // Speed over the last 100 ms, signed like a wheel's deltaX: toward the next page is positive.
    const b = g.v.at(-1)!, a = g.v.find(s => b.t - s.t < 100)!
    const v = b.t > a.t && e.timeStamp - b.t < 80 ? -(b.x - a.x) / (b.t - a.t) : 0
    const d = g.p - g.p0
    const flick = Math.abs(v) > 0.45 && Math.abs(d) * width() > 24 && Math.sign(v) === Math.sign(d)
    const to = Math.min(last, Math.max(first, flick || Math.abs(d) > 0.25 ? g.from + Math.sign(d) : g.from))
    settle(to, Math.max(-8, Math.min(8, (v * 1000) / width())))
    g = null
  }
  addEventListener('touchstart', start, { passive: true })
  addEventListener('touchmove', move, { passive: false })
  addEventListener('touchend', end)
  addEventListener('touchcancel', end)
  return () => {
    removeEventListener('touchstart', start)
    removeEventListener('touchmove', move)
    removeEventListener('touchend', end)
    removeEventListener('touchcancel', end)
  }
}
