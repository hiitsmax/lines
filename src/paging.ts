import type { WheelEventState } from 'wheel-gestures'

// Trackpad paging: a sideways swipe is a command, not a drag. Once the fingers have clearly gone sideways
// (SNAP px, and at least twice as far as up or down), the page turns by one and the rest of the gesture,
// the OS momentum included, does nothing more. A gesture that goes up or down first (LOCK px) is the page's
// own scroll, to its end. wheel-gestures starts a new gesture when the fingers push again during the momentum,
// so a quick second swipe turns a second page. The deltas are the browser's, signed like deltaX: positive
// moves toward the next page. SNAP and LOCK are the knobs to tune with ?rec.
export const SNAP = 30, LOCK = 12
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
export function paging({ settle, side, first, last, rec = () => {} }: Pager) {
  let g: 'wait' | 'skip' | 'done' = 'skip'
  return (s: WheelEventState) => {
    const e = s.event as WheelEvent
    if (s.isStart) g = s.isMomentum || e.ctrlKey || (e.target as Element | null)?.closest?.('.pform, dialog') ? 'skip' : 'wait'
    if (g !== 'wait') return
    const [mx, my] = s.axisMovement, ax = Math.abs(mx), ay = Math.abs(my)
    if (ay >= LOCK && ay > ax) { g = 'skip'; return }
    if (ax < SNAP || ax < 2 * ay) return
    g = 'done'
    const from = side(), to = Math.min(last, Math.max(first, from + Math.sign(mx)))
    rec('snap', { mx: Math.round(mx), my: Math.round(my), from, to })
    if (to !== from) settle(to, 0)
  }
}
