import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { calm } from '../lib/util.ts'
import { center, mark, rowAt, type Anchor } from './anchor.ts'

// A view that just opened ignores the rest of the gesture that opened it, until the fingers pause 150 ms.
const leftover = () => {
  let t = setTimeout(() => (t = 0), 150)
  return () => { if (!t) return false; clearTimeout(t); t = setTimeout(() => (t = 0), 150); return true }
}
// What a pinch can do: a move that takes the anchor and says whether it happened; level: it changes the detail.
export type Move = ((a: Anchor) => boolean) & { level?: boolean }
// Safari's trackpad pinch.
type GestureEvent = UIEvent & { scale: number; clientX: number; clientY: number }

// ---- Pinch, shared by every view. step(+1 | -1, anchor) moves one level closer or farther and
// says whether it could; can(dir) says it before the fingers get there, so the edge feels like rubber.
export function usePinch(step: (dir: number, a: Anchor | null | undefined, x: number, y: number) => boolean, can: (dir: number, y: number, x: number) => Move | null | undefined) {
  const [s, setS] = useState(1)
  const [pinching, setPinching] = useState(false)
  const scaleAt = useRef<{ el: HTMLElement; top: number } | null>(null)
  const fn = useRef({ step, can })
  fn.current = { step, can }

  // While pinching inside a level, rows stretch about the pointer.
  useLayoutEffect(() => {
    const p = scaleAt.current
    if (!p) return
    scaleAt.current = null
    if (p.el.isConnected) scrollBy(0, p.el.getBoundingClientRect().top - p.top)
  }, [s])

  useEffect(() => {
    // A view that just opened ignores the rest of the gesture that opened it.
    // x is set by the first pinch event, before anything reads it.
    let T: { d0: number; base: number } | null = null, fingers = 0
    const L = { s: 1, raw: 1, timer: 0, base: 1, raf: 0, y: 0, quiet: 0 } as { s: number; raw: number; timer: number; base: number; raf: number; y: number; quiet: number; x: number }
    const left = leftover()
    const holdAt = (y: number) => {
      const el = rowAt(y, L.x)
      if (el) scaleAt.current = { el, top: el.getBoundingClientRect().top }
    }
    // Toward another level the row under the fingers already stays put (the view anchors it), so it needs no hold:
    // measuring it would lay the page out twice a frame.
    const show = (v: number) => { if (v === 1 || !fn.current.can(v > 1 ? 1 : -1, L.y, L.x)?.level) holdAt(L.y); L.s = v; setS(v) }
    const rubber = (v: number) => {
      if (v < 1 && !fn.current.can(-1, L.y, L.x)) return 1 - 0.14 * (1 - Math.exp(-(1 - v) * 3))
      if (v > 1 && !fn.current.can(+1, L.y, L.x)) return 1 + 0.22 * (1 - Math.exp(-(v - 1) * 2))
      return v
    }
    // On release the rows ease back to their level's height, about the pointer.
    const settle = () => {
      // Let go past halfway to the next level, and it completes; short of that, everything goes back.
      const dir = L.raw >= 1.225 ? 1 : L.raw <= 0.85 ? -1 : 0
      if (dir && fn.current.can(dir, L.y, L.x)?.level && fn.current.step(dir, mark(rowAt(L.y, L.x)), L.x, L.y)) {
        L.raw = L.s = 1
        setS(1)
        setPinching(false)
        L.quiet = performance.now() + 250
        return
      }
      L.raw = 1
      if (calm()) { show(1); setPinching(false); return }
      const from = L.s, t0 = performance.now()
      const tick = (now: number) => {
        const p = Math.min(1, (now - t0) / 380)
        show(from + (1 - from) * (1 - Math.pow(1 - p, 3)))
        if (p < 1) L.raf = requestAnimationFrame(tick)
        else setPinching(false)
      }
      L.raf = requestAnimationFrame(tick)
    }
    const pinch = (raw: number, y: number, x: number) => {
      if (left() || performance.now() < L.quiet) return
      cancelAnimationFrame(L.raf)
      L.y = y
      L.x = x
      raw = Math.max(0.35, Math.min(2.4, raw))
      let changed = false
      if (raw > 1.45 && fn.current.can(+1, y, x)) changed = fn.current.step(+1, mark(rowAt(y, x)), x, y)
      else if (raw < 0.7 && fn.current.can(-1, y, x)) changed = fn.current.step(-1, mark(rowAt(y, x)), x, y)
      if (changed) { raw = 1; L.quiet = performance.now() + 250 }
      L.raw = raw
      const v = rubber(raw)
      if (changed) { L.s = v; setS(v) } else show(v)
      setPinching(true)
      clearTimeout(L.timer)
      // A trackpad never says when the fingers lift: a pause ends the pinch. A touch screen does (tEnd).
      if (!T) L.timer = setTimeout(settle, 140)
    }
    // Trackpad pinch arrives as a wheel event with ctrlKey (Chrome, Firefox, Edge); Safari sends gestures.
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey || (e.target as Element).closest?.('.pform, dialog')) return
      e.preventDefault()
      pinch(L.raw * Math.exp(-e.deltaY * 0.012), e.clientY, e.clientX)
    }
    // iOS sends both gestures and touches for one pinch: the touches lead (they say where the fingers are).
    // With fingers on the screen, a gesture is theirs: held only on the line (T), else the page may zoom.
    const gStart = (e: GestureEvent) => { if (fingers && !T) return; e.preventDefault(); L.base = L.raw }
    const gChange = (e: GestureEvent) => { if (fingers && !T) return; e.preventDefault(); if (!T) pinch(L.base * e.scale, e.clientY, e.clientX) }
    // Two fingers on a touch screen, on the line only (there the page keeps them from zooming: touch-action).
    const two = (e: TouchEvent) => {
      const [a, b] = e.touches
      return { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 }
    }
    const tStart = (e: TouchEvent) => {
      fingers = e.touches.length
      T = e.touches.length === 2 && (e.target as Element).closest?.('main.home') && !document.documentElement.classList.contains('panned')
        ? { d0: two(e).d, base: L.raw } : null
    }
    const tMove = (e: TouchEvent) => {
      if (!T || e.touches.length !== 2) return
      if (e.cancelable) e.preventDefault()
      const f = two(e), want = Math.max(0.35, Math.min(2.4, T.base * f.d / Math.max(1, T.d0)))
      pinch(want, f.y, f.x)
      // A level crossed (the scale starts over at 1) or a pause: the fingers count from here.
      if (Math.abs(L.raw - want) > 0.001) T = { d0: f.d, base: L.raw }
    }
    const tEnd = (e: TouchEvent) => { fingers = e.touches.length; if (T && e.touches.length < 2) { T = null; if (L.raw !== 1) settle() } }
    const key = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || (e.target as Element).closest?.('input, textarea, select, [contenteditable], dialog')) return
      const dir = e.key === '+' || e.key === '=' ? 1 : e.key === '-' || e.key === 'Escape' ? -1 : 0
      if (dir && fn.current.can(dir, innerHeight * 0.4, innerWidth / 2)) fn.current.step(dir, center(), innerWidth / 2, innerHeight * 0.4)
    }
    addEventListener('wheel', wheel, { passive: false })
    addEventListener('gesturestart', gStart as EventListener)
    addEventListener('gesturechange', gChange as EventListener)
    addEventListener('keydown', key)
    addEventListener('touchstart', tStart, { passive: true })
    addEventListener('touchmove', tMove, { passive: false })
    addEventListener('touchend', tEnd)
    addEventListener('touchcancel', tEnd)
    return () => {
      removeEventListener('touchstart', tStart)
      removeEventListener('touchmove', tMove)
      removeEventListener('touchend', tEnd)
      removeEventListener('touchcancel', tEnd)
      removeEventListener('wheel', wheel)
      removeEventListener('gesturestart', gStart as EventListener)
      removeEventListener('gesturechange', gChange as EventListener)
      removeEventListener('keydown', key)
      clearTimeout(L.timer)
      cancelAnimationFrame(L.raf)
    }
  }, [])
  return { s, pinching }
}
