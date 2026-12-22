import { useEffect, useState, type Dispatch, type RefObject, type SetStateAction } from 'react'
import { calm } from '../lib/util.ts'
import { BAND, GAP } from './geometry.ts'
import type { DescRow } from './time.ts'
import type { TimeCfg } from '../types.ts'

// The time now, HH:MM, kept current.
const clock = () => new Date().toTimeString().slice(0, 5)
export function useNow() {
  const [now, set] = useState(clock)
  useEffect(() => { const t = setInterval(() => set(clock()), 5000); return () => clearInterval(t) }, [])
  return now
}

// A period being drawn: its moving end follows the pointer, a little behind it.
export interface Drag { ci: number; y0: number; y1: number; sy: number; moved: boolean; x0?: number }
export function useDrawLoop(drawing: boolean, dr: RefObject<Drag | null>, frame: Dispatch<SetStateAction<number>>) {
  useEffect(() => {
    if (!drawing) return
    let raf: number, last = performance.now()
    const f = (now: number) => {
      const d = dr.current
      if (!d) return
      d.sy = calm() ? d.y1 : d.sy + (d.y1 - d.sy) * (1 - Math.exp(-(now - last) / 45))
      last = now
      frame(n => n + 1)
      raf = requestAnimationFrame(f)
    }
    raf = requestAnimationFrame(f)
    return () => cancelAnimationFrame(raf)
  }, [drawing])
}

// The room under the hovered row (its hint) and under the open one (its insert) eases open and shut.
export function useGapTween(hover: number | null, pin: number | null, ph: number, gapRef: RefObject<Record<string, number>>, setGaps: Dispatch<SetStateAction<Record<string, number>>>) {
  useEffect(() => {
    const goals: Record<string, number> = {}
    if (hover != null && hover !== pin) goals[hover] = GAP
    if (pin != null) goals[pin] = ph
    let raf: number, last = performance.now()
    const tick = (now: number) => {
      const g = gapRef.current, dt = now - last
      last = now
      let moving = false
      for (const k of new Set([...Object.keys(g), ...Object.keys(goals)])) {
        const goal = goals[k] ?? 0
        const v = calm() ? goal : (g[k] ?? 0) + (goal - (g[k] ?? 0)) * (1 - Math.exp(-dt / 50))
        if (Math.abs(v - goal) < 0.5) { if (goal) g[k] = goal; else delete g[k] } else { g[k] = v; moving = true }
      }
      setGaps({ ...g })
      if (moving) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [hover, pin, ph])
}

  // The month you are in keeps the top of its lane while you scroll through it; the next month's label pushes it off.
export function useMonthFloat(floatRef: RefObject<HTMLElement | null>, wrap: RefObject<HTMLDivElement>, cfg: TimeCfg, desc: DescRow[], pinching: boolean) {
  useEffect(() => {
    const el = floatRef.current
    if (!el) return
    let raf = 0, hid: HTMLElement | null = null
    const place = () => {
      const top = 14 + BAND, ms = wrap.current.querySelectorAll<HTMLElement>('.line .mon')
      let cur = null, below = Infinity
      // Measured by the row that holds it: a row off screen skips drawing its contents, so they measure as nothing.
      for (const m of ms) { const t = m.parentElement!.getBoundingClientRect().top + (parseFloat(m.style.top) || 6); if (t <= top) cur = m; else { below = t; break } }
      // The label it stands in for hides, or both would show while that one slides off.
      if (hid && hid !== cur) (hid as HTMLElement).style.visibility = ''
      if (cur) cur.style.visibility = 'hidden'
      hid = cur
      el.hidden = !cur
      if (!cur) return
      el.textContent = cur.textContent
      el.style.top = Math.min(top, below - el.offsetHeight - 6) - wrap.current.getBoundingClientRect().top + 'px'
    }
    const on = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(place) }
    // Again once the rows have slid home: until then they are not where they will stay.
    on()
    const late = setTimeout(on, 650)
    addEventListener('scroll', on, { passive: true })
    addEventListener('resize', on)
    return () => { removeEventListener('scroll', on); removeEventListener('resize', on); cancelAnimationFrame(raf); clearTimeout(late) }
  }, [cfg, desc, pinching])
}
