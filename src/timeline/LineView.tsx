import { useEffect, useLayoutEffect, useMemo, useRef, useState, type Dispatch, type PointerEvent, type RefObject, type SetStateAction } from 'react'
import { calm } from '../lib/util.ts'
import { buildView, byId, inLine, pathTo, periodsOf, TODAY } from '../model.ts'
import { catOf, LEVELS } from '../settings/prefs.ts'
import type { LifeEvent, Period, PeriodDraft, PeriodView, Prefs } from '../types.ts'
import { center, mark, morph, restore, rowAt, shot, toOggi, type Anchor } from './anchor.ts'
import { lanesFor, P, PG, PHONE, previewOf, S, spansOf, TR, Z, type Joint, type Pt, type Track } from './geometry.ts'
import { useDrawLoop, useGapTween, useMonthFloat, type Drag } from './hooks.ts'
import type { Nb } from './Inset.tsx'
import { Ghost, Levels } from './parts.tsx'
import { drawRows } from './rows.tsx'
import { anchorIndex, dayN, monthLane, placeRows, rowOf, spaceOf, timeOf, toDesc, UNITS } from './time.ts'
import { drawTracks, type TracksView } from './tracks.tsx'
import { usePinch, type Move } from './usePinch.ts'

interface LineViewProps {
  route: string[]
  anchor: RefObject<Anchor | null>
  go: (next: string[], a?: Anchor | null, silent?: boolean) => void
  detail: number
  setDetail: (d: number) => void
  prefs: Prefs
  setPrefs: Dispatch<SetStateAction<Prefs>>
  mine: Period[]
  edit: (p: PeriodDraft) => void
  draft: PeriodDraft | null
  ver: object
  editEvent: (id: string, v: Partial<LifeEvent>) => void
  nb: Nb
}

// A place on the map: home (every path) or a path (its sub-paths), at one level of detail.
export function LineView({ route, anchor, go, detail, setDetail, prefs, setPrefs, mine, edit, draft, ver, editEvent, nb }: LineViewProps) {
  const node = byId[route.at(-1)!]
  const home = route.length === 1
  const focus = useRef<Anchor | null | undefined>(anchor.current)
  const lvl = (e: LifeEvent) => prefs.over[e.id] ?? catOf(prefs, e)?.lv ?? prefs.kinds[e.w]
  // The open event stays where it was until you close it: what you change about it applies then.
  const [held, setHeld] = useState<Pick<LifeEvent, 'id' | 'lines'> | null>(null)
  const { trunk, cols, rows } = useMemo(() => buildView(route, 'e', e => lvl(e) <= detail + 1, held), [route, detail, prefs, ver, held])
  const desc = useMemo(() => toDesc(rows), [rows])
  const oggi = desc.findIndex(r => r.oggi)
  const ai = useMemo(() => anchorIndex(desc, focus.current), [desc])
  const cfg = useMemo(() => timeOf(prefs, detail), [prefs, detail])
  const space = useMemo(() => spaceOf(desc, cfg), [desc, cfg])
  const [t, setT] = useState(trunk && !calm() ? 0 : 1)
  const [hover, setHover] = useState<number | null>(null)
  const [pin, setPin] = useState<number | null>(null)
  const [lit, setLit] = useState<string | null>(null)
  const dr = useRef<Drag | null>(null)
  const [drawing, setDrawing] = useState(false)
  const [, frame] = useState(0)
  useDrawLoop(drawing, dr, frame)
  const wrap = useRef<HTMLDivElement>(null!)

  const spans = useMemo(() => spansOf(cols), [cols])
  const per = useMemo(() => cols.map(c => periodsOf(c.id, mine)), [cols, mine])
  const own = useMemo(() => (trunk && !home ? periodsOf(node.id, mine, false) : []), [mine])
  const lanesOf = (ps: PeriodView[]) => Math.max(0, ...ps.map(p => p.lane + 1))
  // Home has no trunk: paths are siblings. Inside a path the trunk is the path itself.
  const base = home ? TR + (PHONE ? 0 : 26) : TR + 44 * Z + (own.length ? PG + lanesOf(own) * P : 0)

  const alive = (ci: number, d: string) => d >= spans[ci].from! && d <= (spans[ci].fut ?? spans[ci].to!)
  const lane = useMemo(() => lanesFor(cols, spans), [cols])
  // A line's periods ride on its right, so the line grows as thick as its periods: its slot is that much wider.
  const slot: number[] = []
  const wide = (ps: PeriodView[]) => (ps.length ? PG + lanesOf(ps) * P : 0)
  cols.forEach((_, ci) => { if (lane[ci] != null) slot[lane[ci]] = Math.max(slot[lane[ci]] ?? S, wide(per[ci]) + (per[ci].length ? 16 * Z : S)) })
  const x0 = (ci: number) => (trunk ? base + slot.slice(0, lane[ci]).reduce((a, w) => a + (w ?? S), 0) : TR)
  const right = (ci: number) => x0(ci) + wide(per[ci])
  // The row (i) is not needed yet: a line keeps its x.
  const X = (ci: number, _i?: number) => TR + (x0(ci) - TR) * t

  // Hovering a row opens a little room under it for its hint; opening a row (a click) splits the line under it
  // for its insert, like a folder opening, and it stays open while you hover elsewhere.
  const at = hover ?? pin
  const [gaps, setGaps] = useState<Record<string, number>>({})
  const gapRef = useRef<Record<string, number>>({})
  const pinned = useRef<string | null>(null)
  useLayoutEffect(() => {
    if (pin == null) return
    const k = desc.findIndex(r => r.top?.id === pinned.current)
    if (k === pin) return
    gapRef.current = k < 0 ? {} : { [k]: gapRef.current[pin] ?? 0 }
    setPin(k < 0 ? null : k)
  }, [desc])
  const [ph, setPh] = useState(180)
  // The last row opened keeps its insert while the folder closes, so it slides shut instead of vanishing.
  // What the open event's changes will do once it is closed: drop out of this level, or out of this view.
  const hidesOf = (e: LifeEvent) => !cols.some(c => inLine(e, c.id)) ? 'Once you close it, this event leaves this view: it is no longer on any path shown here.'
    : lvl(e) > detail + 1 ? `Once you close it, this event leaves ${LEVELS[detail]}: it now shows from ${LEVELS[lvl(e) - 1]}.` : null
  const shut = useRef<number | null>(null)
  if (pin != null) shut.current = pin
  else if (!(gaps[shut.current!] > 1)) shut.current = null
  const insetRef = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => { if (insetRef.current) setPh(insetRef.current.scrollHeight + 22) }, [pin, prefs, ver])
  // An open event holds the stage: Esc, or a press anywhere outside it, closes it.
  useEffect(() => {
    // Closed: once the insert has slid shut, the event goes where its changes put it.
    if (pin == null) { const t = setTimeout(() => setHeld(null), 400); return () => clearTimeout(t) }
    setHover(null)
    const k = (e: KeyboardEvent) => e.key === 'Escape' && !document.querySelector('dialog[open]') && setPin(null)
    const out = (e: globalThis.PointerEvent) => !(e.target as Element).closest?.('.item.pinned') && setPin(null)
    addEventListener('keydown', k)
    addEventListener('pointerdown', out)
    return () => { removeEventListener('keydown', k); removeEventListener('pointerdown', out) }
  }, [pin])
  useGapTween(hover, pin, ph, gapRef, setGaps)
  const off = (i: number) => { let o = 0; for (const k in gaps) if (+k < i) o += gaps[k]; return o }
  const hoverT = useRef(0)
  const enter = (i: number) => { if (pin != null) return; clearTimeout(hoverT.current); if (hover !== null) setHover(i); else hoverT.current = setTimeout(() => setHover(i), 120) }
  const leave = () => { clearTimeout(hoverT.current); hoverT.current = setTimeout(() => setHover(null), 120) }

  // Arrive on the row you came from; the line you pinched slides over to become this view's trunk,
  // then the sub-lines fan out of it.
  useLayoutEffect(() => {
    const a = anchor.current
    anchor.current = null
    a ? restore(a) : toOggi()
    morph()
    if (a?.x != null && !calm()) {
      const dx = a.x - (wrap.current.querySelector('.tracks')!.getBoundingClientRect().left + TR)
      for (const el of wrap.current.querySelectorAll('.tracks, .tlabels'))
        el.animate([{ translate: `${dx}px 0` }, { translate: '0 0' }], { duration: 620, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' })
    }
    if (t === 1) return
    let raf: number
    const t0 = performance.now()
    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / 760)
      setT(1 - Math.pow(1 - p, 4))
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [])

  const svgBox = () => wrap.current.querySelector('.tracks')!.getBoundingClientRect()
  // Where the lines sit across the page. A pinch is vertical and never moves them sideways, so one measure serves
  // until the lines or the window change; measuring on every pinch event forced a full layout each time.
  const xBox = useRef<{ k: string; left: number; right: number } | null>(null)
  const svgX = () => {
    const k = `${width}|${t}|${innerWidth}`
    if (xBox.current?.k !== k) { const r = svgBox(); xBox.current = { k, left: r.left, right: r.right } }
    return xBox.current!
  }
  // The path under the fingers: the nearest line on the row under them.
  const pathAt = (x: number, y: number) => {
    const i = +(rowAt(y, x)?.dataset.i ?? oggi)
    const left = svgX().left
    const near = cols.map((c, ci) => [Math.abs(left + X(ci, i) - x), ci]).filter((_, ci) => spans[ci].from && alive(ci, desc[i].date)).sort((a, b) => a[0] - b[0])[0]
    return near && { c: cols[near[1]], x: left + X(near[1], i) }
  }
  // The hover's room closes in the same render as the new level, so the anchor is placed where it will stay.
  const more = (d: number, a: Anchor | null | undefined) => { shot(); focus.current = a; gapRef.current = {}; setGaps({}); setHover(null); setPin(null); setDetail(d); return true }
  const toHome = (a: Anchor) => { go(['vita'], { ...a, x: svgX().left + TR }); return true }
  // A pinch keeps one anchor from start to end: the event it began on, the same one its preview holds still.
  const step = (d: number): Move => Object.assign((a: Anchor) => {
    const pa = pinchAt.current, id = pa && performance.now() - pa.t < 400 && pa.id
    const el = id && [...document.querySelectorAll<HTMLElement>('.line [data-id]')].find(e => e.dataset.id === id)
    return more(d, (el && mark(el)) || a)
  }, { level: true })
  // What a pinch does, from where it happens: over the lines it moves between places; over the list it changes detail.
  const plan = (dir: number, x: number, y: number): Move | null => {
    const onLines = x < svgX().right + 8
    if (dir > 0) {
      const p = home && onLines && pathAt(x, y)
      if (p) return a => { go(pathTo(p.c.id), { ...a, x: p.x }); return true }
      return detail < LEVELS.length - 1 ? step(detail + 1) : null
    }
    if (onLines && !home) return toHome
    if (detail > 0) return step(detail - 1)
    return home ? null : toHome
  }
  // What the fingers are over: which way, whether that way is another level, and the row under them.
  const pinchAt = useRef<{ dir: number; level: boolean; id?: string; t: number } | null>(null)
  const { s, pinching } = usePinch((dir, a, x, y) => !!a && !!plan(dir, x, y)?.(a), (dir, y, x) => {
    const f = plan(dir, x, y)
    // The row under the fingers is measured once a gesture: measuring it on every event forced a restyle of the moving rows.
    const was = pinchAt.current, now = performance.now()
    // Kept as the event, not as a place in the list: a level change mid-gesture reorders the list, the event stays.
    pinchAt.current = { dir, level: !!f?.level, id: was && now - was.t < 300 ? was.id : rowAt(y, x)?.dataset.id, t: now }
    return f
  })
  const first = useRef(true)
  useLayoutEffect(() => {
    if (first.current) { first.current = false; return }
    setHover(null)
    setPin(null)
    gapRef.current = {}
    setGaps({})
    if (focus.current) restore(focus.current)
    morph()
  }, [detail])

  // Pinching toward another level, the rows move to where that level will put them, so room opens only where it
  // adds something, and its stops show faintly in that room; at the threshold the level changes with nothing left
  // to move. Toward anything else (into a line, past the last level) the rows just stretch, like rubber.
  const pa = pinchAt.current
  const dir = s > 1 ? 1 : s < 1 ? -1 : 0
  const toLevel = dir !== 0 && pa?.dir === dir && pa.level
  const p = !toLevel ? 0 : dir > 0 ? Math.min(1, (s - 1) / 0.45) : Math.min(1, (1 - s) / 0.3)
  const H = rowOf(cfg, detail) * (toLevel ? 1 : s)
  const Y = placeRows(space, H)
  const d2 = toLevel ? detail + dir : null
  const next = useMemo(() => previewOf(d2, desc, cfg, route, prefs, lvl, held), [d2, desc, route, prefs, ver, held, cfg])
  const a0 = useMemo(() => {
    const id = pa?.id
    // The id comes from the page as text; the events' ids may be numbers.
    const i = id ? desc.findIndex(r => (r.oggi ? id === 'oggi' : String(r.top.id) === id || r.events.some(e => String(e.id) === id))) : -1
    return i >= 0 ? i : Math.max(0, oggi)
  }, [pa?.id, desc, oggi])
  const pre = next ? desc.map((_, i) => p * (next.to[i] - next.to[a0] - (Y.y[i] - Y.y[a0]))) : null
  const yOf = (i: number) => Y.y[i] + off(i) + (pre?.[i] ?? 0)
  // The rows ride the preview through CSS, with no re-render of the list: --pre moves them, the ones that go fade.
  const previewed = useRef(false)
  useLayoutEffect(() => {
    if (!pre && !previewed.current) return
    previewed.current = !!pre
    for (const li of wrap.current.querySelectorAll<HTMLElement>('.line > li')) {
      const k = +li.dataset.k!
      li.style.setProperty('--pre', (pre?.[k] ?? 0) + 'px')
      li.style.opacity = !pre ? '' : li.classList.contains('gap') ? (next!.empty ? '' : String(1 - p)) : next!.gone[k] ? String(1 - p) : ''
    }
  })
  const floatRef = useRef<HTMLElement>(null)
  useMonthFloat(floatRef, wrap, cfg, desc, pinching)
  // Any place of the next level, on screen now: between the two rows that stay around it, as they move.
  const mapY = (y2: number) => {
    const k = next!.kept, to = next!.to
    let lo = 0, hi = k.length
    while (lo < hi) { const m = (lo + hi) >> 1; if (to[k[m]] <= y2) lo = m + 1; else hi = m }
    const up = k[lo - 1], dn = k[lo]
    if (up != null && dn != null) return yOf(up) + ((y2 - to[up]) / (to[dn] - to[up] || 1)) * (yOf(dn) - yOf(up))
    return up != null ? yOf(up) + (y2 - to[up]) * p : yOf(dn) - (to[dn] - y2) * p
  }
  // A date's height: its row, or halfway between the rows around it.
  const yAt = (d: string) => {
    const i = desc.findIndex(r => r.date <= d)
    if (i < 0) return yOf(desc.length - 1) + H / 2
    if (desc[i].date === d) return yOf(i)
    if (!i) return yOf(0) - H / 2
    // In a run of empty days, a date sits on its own day.
    const g = space[i - 1], k = dayN(desc[i - 1].date) - dayN(d)
    if (g && k >= 1 && k <= g.n) return Y.y[i - 1] + H / 2 + off(i) + (pre?.[i - 1] ?? 0) + (k - 0.5) * g.p
    // Between two rows, a hidden date keeps its place in time, so ends falling in one gap never pile up.
    const t = (s: string) => new Date(s).getTime(), a = yOf(i - 1) + 12, b = yOf(i) - 12
    return a + ((b - a) * (t(desc[i - 1].date) - t(d))) / Math.max(1, t(desc[i - 1].date) - t(desc[i].date))
  }
  const near = (y: number) => desc.reduce((m, _, i) => (Math.abs(yOf(i) - y) < Math.abs(yOf(m) - y) ? i : m), 0)
  // A run along a line between two dates, bottom (older) to top: the rows it passes, and its ends.
  const pts = (xf: (i: number) => number, a: string, b: string): Pt[] => {
    const ids = desc.flatMap((r, i) => (r.date >= a && r.date <= b ? [i] : [])).reverse()
    const bot = yAt(a), top = Math.min(yAt(b), bot - 20)
    return [{ x: xf(ids[0] ?? near(bot)), y: bot }, ...ids.map(i => ({ x: xf(i), y: yOf(i) })), { x: xf(ids.at(-1) ?? near(top)), y: top }]
  }

  const litPath = (id: string) => lit && pathTo(lit).includes(id)
  const tracks = cols.map((c, ci): Track | null => {
    const sp = spans[ci]
    if (!sp.from) return null
    const xf = (i: number) => X(ci, i)
    const solid = sp.from <= TODAY ? pts(xf, sp.from, sp.to!) : null
    const dash = sp.fut ? pts(xf, sp.from > TODAY ? sp.from : sp.to!, sp.fut) : null
    if (solid?.length === 2 && !dash) return null
    // An end a breath away from the line's own stop ends in that stop: the ring is the end, no terminus beside it.
    const stopAt = (q: Pt) => { const i = near(q.y); return Math.abs(yOf(i) - q.y) < 0.5 && desc[i].stations?.some(s => s.ci === ci) }
    const into = solid && solid.length > 2
    if (into && sp.closed && solid.at(-1)!.y > solid.at(-2)!.y - 30 && stopAt(solid.at(-2)!)) solid.pop()
    if (into && solid.length > 2 && solid[1].y > solid[0].y - 30 && stopAt(solid[1])) solid.shift()
    const all = [...(solid ?? []), ...(dash ?? [])]
    const on = (hover !== null && !!desc[hover]?.stations?.some(s => s.ci === ci)) || litPath(c.id) || dr.current?.ci === ci || (draft && !draft.id && draft.line === c.id)
    // The name rides along each straight run long enough to hold it.
    const runs: Track['runs'] = []
    for (const q of all) {
      const r = runs.at(-1)
      if (r && Math.abs(r.x - q.x) < 0.5) { r.top = Math.min(r.top, q.y); r.bot = Math.max(r.bot, q.y) } else runs.push({ x: q.x, top: q.y, bot: q.y })
    }
    // Too short for a chip anywhere: the name shows on hover of its stops and pips instead.
    const long = runs.filter(r => r.bot - r.top > 160)
    return { c, ci, solid, dash, on, closed: sp.closed, runs: long.length ? long : runs.filter(r => r.bot - r.top > 110).slice(0, 1) }
  })
  // Where a line leaves the trunk (below its first point) or rejoins it (above its last). Only the line nearest
  // the trunk there is joined to it; any other would cross the lines between, so it ends at a terminus instead.
  // Each joint bends only within the room up to the next one, so a line rejoining never crosses one leaving.
  const nearest = (k: Track, p: Pt) => { const d = desc[near(p.y)].date; return cols.every((_, cj) => cj === k.ci || !spans[cj].from || !alive(cj, d) || X(cj) > p.x - 1) }
  const ends: Joint[] = trunk ? tracks.flatMap(k => (k?.solid ? [{ k, p: k.solid[0], dir: 1 }, ...(k.closed ? [{ k, p: k.solid.at(-1)!, dir: -1 }] : [])] : [])) : []
  const near_ = home ? [] : ends.filter(j => nearest(j.k, j.p))
  const roomOf = (j: Joint, set: Joint[]) => Math.min(...set.filter(o => o !== j && !(o.dir === j.dir && Math.abs(o.p.y - j.p.y) < 1)).map(o => (o.p.y - j.p.y) * j.dir).filter(d => d >= 0))
  // A joint needs room for a whole bend; squeezed between others it would wiggle, so it ends at a terminus.
  // A rejoin may not climb into Oggi (it would say the path ended today); there it ends at a terminus too.
  const yo = oggi >= 0 ? yOf(oggi) + 20 : -Infinity
  // A bend taller than the line itself, or one reaching past the last row (the trunk would grow a hook just
  // to meet it), says nothing: the line ends at a terminus.
  const run = (k: Track) => k.solid![0].y - k.solid!.at(-1)!.y, last = desc.length ? yOf(desc.length - 1) : 0
  const joints = near_.filter(j => {
    const ty = j.p.y + j.dir * (j.p.x - TR)
    return roomOf(j, near_) / 2 - 3 >= j.p.x - TR && ty > yo && ty <= last && run(j.k) >= j.p.x - TR
  })
  const termini = ends.filter(j => !joints.includes(j) && !(Math.abs(yOf(near(j.p.y)) - j.p.y) < 0.5 && desc[near(j.p.y)].stations?.some(s => s.ci === j.k.ci)))
  const width = Math.max(base, ...cols.map((_, ci) => (spans[ci].from ? right(ci) : 0))) + 40
  const height = Y.h + off(desc.length)

  const mainRef = useRef<HTMLElement>(null!)
  const fit = useRef<() => void>(null!)
  fit.current = () => {
    if (!wrap.current) return
    const top = -svgBox().top, bottom = top + innerHeight
    let m = home ? base : TR
    for (const k of tracks) if (k) {
      const ys = [...(k.solid ?? []), ...(k.dash ?? [])].map(q => q.y)
      if (Math.min(...ys) < bottom && Math.max(...ys) > top) m = Math.max(m, right(k.ci))
    }
    // Written only when it changes: --track sits on <main>, and any write there restyles every row.
    if (mainRef.current.style.getPropertyValue('--track') !== m + 34 * Z + 'px') mainRef.current.style.setProperty('--track', m + 34 * Z + 'px')
  }
  // Not on every render: the lines' fan-out (t) never moves their right edge, and measuring each of its frames
  // forced a layout of the whole list.
  useLayoutEffect(() => fit.current(), [desc, H, gaps, cols, home])
  useEffect(() => {
    let raf = 0
    const on = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => fit.current()) }
    addEventListener('scroll', on, { passive: true })
    addEventListener('resize', on)
    return () => { removeEventListener('scroll', on); removeEventListener('resize', on); cancelAnimationFrame(raf) }
  }, [])

  // Draw a period: drag along a line; on release the period opens to be named.
  const dateAt = (y: number) => { const r = desc[near(y)]; return r.oggi ? TODAY : r.date }
  const down = (e: PointerEvent<SVGPathElement>, ci: number) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    const y = e.clientY - svgBox().top
    dr.current = { ci, y0: y, y1: y, sy: y, moved: false, x0: e.pointerType === 'touch' ? e.clientX : undefined }
    setDrawing(true)
  }
  const move = (e: PointerEvent<SVGSVGElement>) => {
    const d = dr.current
    if (!d) return
    d.y1 = e.clientY - svgBox().top
    d.moved ||= Math.abs(d.y1 - d.y0) > 6
    // A finger on a line taps it (opens the path); moving, it scrolls or swipes, and draws nothing.
    if (d.x0 != null && (d.moved || Math.abs(e.clientX - d.x0) > 10)) { dr.current = null; setDrawing(false) }
  }
  const up = (e?: { type: string }) => {
    const d = dr.current
    if (!d) return
    dr.current = null
    setDrawing(false)
    if (e?.type === 'pointercancel') return
    const c = cols[d.ci]
    if (d.moved) {
      const to = dateAt(Math.min(d.y0, d.y1))
      edit({ name: '', line: c.id, from: dateAt(Math.max(d.y0, d.y1)), to: to >= TODAY ? null : to })
    } else if (home) go(pathTo(c.id), { ...center(), x: svgBox().left + X(d.ci) } as Anchor)
  }
  // The period being made: while dragging it follows the pointer; once released it stays, from its dates, until saved.
  const ghost = ((): TracksView['ghost'] => {
    const d = dr.current
    if (d?.moved) {
      const lo = Math.max(d.y0, d.sy), hi = Math.min(d.y0, d.sy)
      return { ci: d.ci, c: cols[d.ci], bot: lo, top: hi, a: dateAt(lo), b: dateAt(hi) }
    }
    if (!draft || draft.id || !draft.from) return null
    const ci = cols.findIndex(c => c.id === draft.line)
    if (ci < 0 && !(draft.line === node.id && !home)) return null
    const b = draft.to ?? TODAY
    return { ci, c: byId[draft.line!], bot: yAt(draft.from), top: Math.min(yAt(b), yAt(draft.from) - 20), a: draft.from, b }
  })()
  const gx = ghost && (ghost.ci < 0 ? TR : X(ghost.ci))

  return (
    <main ref={mainRef} className={`home lv${cfg.empty ? ' t-' + cfg.empty : ''}${pinching ? ' pinching' : ''}${ghost ? ' drafting' : ''}`} style={{ '--row': H + 'px' }}>
      <Ghost text={home ? 'home' : node.name} />
      <div className="wrap" ref={wrap}>
        {monthLane(cfg) && <b ref={floatRef} className="mon float" aria-hidden="true" hidden />}
        {drawTracks({ desc, cols, spans, per, own, tracks, joints, termini, trunk, home, oggi, width, height, ghost, gx, next, p, pin, at, lit,
          X, yOf, yAt, alive, mapY, svgBox, down, move, up, go, edit, setLit })}
        {/* The rows don't change with zoom (their height comes from --row), so a pinch or a line's slide
            redraws only the tracks above, not every row. */}
        {useMemo(() => drawRows({ desc, ai, off, cfg, space, route, go, setLit, pin, at, hover, gaps, shut, pinned, setHeld, setPin, enter, leave,
          editEvent, insetRef, hidesOf, prefs, setPrefs, nb }), [desc, ai, pin, at, hover, gaps, prefs, route, cols, detail, nb, editEvent, go, space, cfg])}
      </div>
      {cfg.dividers && cfg.empty !== 'text' && (
        <p className="ruler-key" aria-hidden="true">
          {cfg.dividers === 'day' && (cfg.empty === 'calendar' || cfg.empty === 'compressed') && <span><i className="empty" />day</span>}
          {UNITS.slice(Math.max(1, UNITS.indexOf(cfg.dividers))).map(u => <span key={u}><i className={u} />new {u}</span>)}
        </p>
      )}
      <Levels detail={detail} pick={d => d !== detail && more(d, center())} />
    </main>
  )
}
