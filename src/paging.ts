import { projection, type WheelEventState } from 'wheel-gestures'

// Trackpad paging, as on a Metro phone. While the fingers are down the pages follow them 1:1, across as many
// pages as they travel. When the fingers lift (wheel-gestures tells the fingers from the momentum the OS adds),
// the pages are thrown: where the speed at release would carry them, rounded to a page. A slow push past 0.12
// of a page still turns the page; less springs back. A new swipe during the throw starts over from there.
// The deltas are the browser's, signed like deltaX: positive moves toward the next page.
export interface Pager {
  panNow: () => number
  setPan: (p: number) => void
  stop: () => void
  settle: (to: number, v: number) => void
  side: () => number
  width: () => number
  first: number
  last: number
  rec?: (type: string, o: object) => void
}
interface Swipe { from: number; p0: number; p: number; done: boolean; skip?: false }
export function paging({ panNow, setPan, stop, settle, side, width, first, last, rec = () => {} }: Pager) {
  let g: Swipe | { skip: true } | null = null
  const clamp = (p: number) => Math.min(last, Math.max(first, p))
  const release = (s: WheelEventState, g: Swipe) => {
    const v = s.axisVelocity[0] // px per ms
    const d = g.p - g.p0
    let to = Math.round(g.p + projection(v) / width())
    // The throw goes at least one page past where the swipe began, once it has clearly moved.
    if (to === g.from && Math.abs(d) > 0.12) to = g.from + Math.sign(d)
    to = clamp(to)
    rec('release', { d: +d.toFixed(3), v: +v.toFixed(3), from: g.from, to, momentum: s.isMomentum })
    g.done = true
    settle(to, Math.max(-8, Math.min(8, (v * 1000) / width())))
  }
  return (s: WheelEventState) => {
    const e = s.event as WheelEvent
    if (s.isStart) g = null
    if (!g) {
      if (s.isMomentum || e.ctrlKey || (e.target as Element | null)?.closest?.('.pform, dialog')) return
      // A gesture belongs to the pages only if it is mainly sideways.
      const [mx, my] = s.axisMovement
      if (Math.abs(mx) + Math.abs(my) < 4) return
      if (Math.abs(mx) <= Math.abs(my)) { g = { skip: true }; return }
      stop()
      g = { from: side(), p0: panNow(), p: panNow(), done: false }
      rec('start', { from: g.from })
    }
    if (g.skip || g.done) return
    if (s.isMomentum || s.isEnding) return release(s, g)
    g.p = clamp(g.p0 + s.axisMovement[0] / width())
    setPan(g.p)
  }
}
