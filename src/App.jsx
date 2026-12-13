import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { WheelGestures } from 'wheel-gestures'
import { Attached, NoteBoard, Toast, useNotes } from './notes.jsx'
import { paging } from './paging.js'
import { read, write } from './storage.js'
import { Identities } from './identities.jsx'
import { buildView, branches, byId, countIn, inLine, isClosed, pathTo, periodsOf, score, setEvents, setPaths, EVENTS, HORIZON, KINDS, LINES, TODAY } from './model.js'

const MESI = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const MESI_L = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const mo = d => +d.slice(5, 7) - 1
const day = d => `${+d.slice(8)} ${MESI[mo(d)]}`
const long = d => `${+d.slice(8)} ${MESI_L[mo(d)]} ${d.slice(0, 4)}`
const eventi = n => (n === 1 ? '1 event' : `${n} events`)
// Empty marks: things in mind, not yet done.
const mindOf = r => r.events.every(e => e.mind)
const count = r => (mindOf(r) ? (r.events.length === 1 ? 'to do' : `${r.events.length} to do`) : eventi(r.events.length))
// When a group happened, as short as it can be said.
// With short, the month has its own lane beside the dates (the ruler), so a date within one month says only its day.
const span = (a, b, short) => {
  if (a === HORIZON) return 'someday'
  if (b === HORIZON) return `from ${MESI[mo(a)]} ${a.slice(2, 4)}`
  if (a === b) return short ? `${+a.slice(8)}` : day(a)
  if (a.slice(0, 7) === b.slice(0, 7)) return `${+a.slice(8)}–${+b.slice(8)}${short ? '' : ` ${MESI[mo(a)]}`}`
  return `${MESI[mo(a)]}${a.slice(0, 4) !== b.slice(0, 4) ? ' ' + a.slice(2, 4) : ''} – ${MESI[mo(b)]} ${b.slice(2, 4)}`
}
// A view that just opened ignores the rest of the gesture that opened it, until the fingers pause 150 ms.
const leftover = () => {
  let t = setTimeout(() => (t = 0), 150)
  return () => { if (!t) return false; clearTimeout(t); t = setTimeout(() => (t = 0), 150); return true }
}
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches
// ?rec in the address: every wheel event and every paging decision is kept, to save as a file and read what a
// real trackpad sends. Nothing is kept without it.
const REC = new URLSearchParams(location.search).has('rec') ? [] : null
const rec = (type, o) => REC?.push({ t: +performance.now().toFixed(1), type, pan: +PAN.toFixed(3), ...o })
// Where the pages are, and the only elements a swipe moves. --pan is set on each of them, never on <html>:
// a change on the root would restyle all of the line's thousands of elements every frame.
let PAN = 0
const MOVERS = 'main.home .wrap, main.home .ghost, .levels, .crumbs, .page, .page-ghost, .sleeve.take'
const setPanVar = p => { PAN = p; for (const el of document.querySelectorAll(MOVERS)) el.style.setProperty('--pan', p) }
function RecBadge() {
  const [n, setN] = useState(0)
  useEffect(() => { const i = setInterval(() => setN(REC.length), 300); return () => clearInterval(i) }, [])
  const save = () => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([JSON.stringify({ ua: navigator.userAgent, w: innerWidth, h: innerHeight, dpr: devicePixelRatio, log: REC })], { type: 'application/json' }))
    a.download = `swipe-log-${new Date().toISOString().slice(11, 19).replace(/:/g, '')}.json`
    a.click()
  }
  return (
    <div className="rec">
      <i aria-hidden="true" />{n} events
      <button onClick={save}>Save</button>
      <button onClick={() => { REC.length = 0; setN(0) }}>Clear</button>
    </div>
  )
}

// ---- One anchor for every move: the row you act on stays where it was. Rows are newest first.
// Rows run top to bottom, so a binary search finds the one under y with a handful of measures, not one per row.
// With x, the row drawn under the pointer wins: an open row's hint hangs below its box, and the pointer on it means
// that row, not the next one.
const rowAt = (y, x) => {
  const hit = x != null && document.elementFromPoint(x, y)?.closest('[data-end]')
  if (hit) return hit
  const all = document.querySelectorAll('[data-end]')
  let lo = 0, hi = all.length
  while (lo < hi) { const m = (lo + hi) >> 1; if (all[m].getBoundingClientRect().bottom >= y) hi = m; else lo = m + 1 }
  return all[lo]
}
const mark = el => {
  if (!el) return el
  const r = el.getBoundingClientRect()
  return { end: el.dataset.end, id: el.dataset.id, top: r.top, mid: r.top + r.height / 2, sub: el.dataset.sub }
}
// The same event if it still has a row, else the first row at or before its day; their middles meet, since a row
// can change height from one level to the next (its stop sits in the middle).
const restore = a => {
  const all = [...document.querySelectorAll('[data-end]')]
  const el = (a.id && all.find(e => e.dataset.id === a.id)) || (all.find(e => e.dataset.date <= a.end) ?? all.at(-1))
  if (!el) return
  const r = el.getBoundingClientRect()
  scrollBy(0, r.top + r.height / 2 - a.mid)
}
const toOggi = () => {
  const o = document.querySelector('.item.oggi')
  if (o) scrollTo({ top: o.getBoundingClientRect().top + scrollY - innerHeight * 0.32 })
}
const center = () => mark(rowAt(innerHeight * 0.4))
// Level and line changes keep their relation visible: before a change the rows are photographed;
// after it, each new row starts where the rows it came from (or went into) were, then slides home.
let before = null
const titleOf = el => el.querySelector('.name')?.firstChild?.textContent
const shot = () => {
  before = [...document.querySelectorAll('.line [data-end]')].map(el => ({ date: el.dataset.date, end: el.dataset.end, top: el.getBoundingClientRect().top, title: titleOf(el) }))
}
const morph = () => {
  const old = before
  before = null
  if (!old || calm()) return
  // The usual unfold would fight the slide.
  for (const a of document.getAnimations()) if (a.animationName === 'arrive') a.cancel()
  const ease = { duration: 520, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' }
  for (const el of document.querySelectorAll('.line [data-end]')) {
    const src = old.filter(o => o.date <= el.dataset.end && el.dataset.date <= o.end)
    if (!src.length) { el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 120 }); continue }
    const dy = src.reduce((t, o) => t + o.top, 0) / src.length - el.getBoundingClientRect().top
    // The row that keeps its title stays solid; the ones split out of it (or folded in) fade.
    const kept = src.some(o => o.title === titleOf(el))
    el.animate([{ transform: `translateY(${dy}px)`, opacity: kept ? 1 : 0 }, { transform: 'none', opacity: 1 }], ease)
  }
  for (const el of document.querySelectorAll('.line .chapter')) el.animate([{ opacity: 0 }, { opacity: 1 }], { ...ease, delay: 160 })
}
// ---- Time, read like a railway timetable (agreed with GPT-6.3 Astra): a ruler runs down the right edge of the date
// column. Ticks say time passes, stops say something happened, the lines say the story goes on, unbroken.
// Per level: which unit the ruler marks (the larger ones come with it), whether empty days take room, and whether
// the time since the event before is written.
const TIME = [
  { dividers: 'year', empty: null, elapsed: false },
  { dividers: 'year', empty: null, elapsed: false },
  { dividers: 'month', empty: null, elapsed: false },
  { dividers: 'day', empty: 'calendar', elapsed: false },
]
// How empty time shows: calendar (every day the same height, longer empty stretches folded into one written line),
// compressed (empty days take a little room, finer the longer the run) or text (no room: the time since is written).
const EMPTY = ['calendar', 'compressed', 'text']
const CAL = 44, FOLD = 14
const rowOf = (cfg, d) => (cfg.empty === 'calendar' ? CAL : ROW[d])
const timeOf = (prefs, d) => ({ ...TIME[d], ...prefs.time?.[d] })
const ROW = [96, 76, 64, 56]
const UNITS = ['day', 'week', 'month', 'year']
const dayN = d => Math.round(Date.parse(d) / 864e5)
const dayS = n => new Date(n * 864e5).toISOString().slice(0, 10)
const unitOf = (u, d) => (u === 'year' ? d.slice(0, 4) : u === 'month' ? d.slice(0, 7) : u === 'week' ? Math.floor((dayN(d) + 3) / 7) : d)
// The strongest unit that turns between two days, among those the level marks.
const turn = (cfg, a, b) => {
  if (!cfg.dividers || a === HORIZON || b === HORIZON) return null
  for (let k = UNITS.length - 1; k >= UNITS.indexOf(cfg.dividers); k--) if (unitOf(UNITS[k], a) !== unitOf(UNITS[k], b)) return UNITS[k]
  return null
}
// The month gets its own lane (and the rows only their day) once the ruler marks months or finer.
const monthLane = cfg => !!cfg.dividers && cfg.dividers !== 'year'
// Empty days: the first three and the last three of a run 12 px each, the ones between 3 px, like the fine
// graduations of a ruler. Each still gets its tick. A run is one element, however long.
const EDGE = 12, FINE = 3
const runH = n => (n <= 6 ? n * EDGE : 6 * EDGE + (n - 6) * FINE)
// The day under the k-th slot of a run sits at (k - 1) * p: inside one run every day has the same pitch.
// Monday's ISO week, to write beside it: W51.
const weekOf = D => {
  const dow = (new Date(D * 864e5).getUTCDay() + 6) % 7
  if (dow) return null
  const t = new Date((D + 3) * 864e5)
  return 'W' + (Math.floor((D + 3 - Date.UTC(t.getUTCFullYear(), 0, 1) / 864e5) / 7) + 1)
}
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
// The room under each row: its empty days down to the next older row, and the units that turn among them.
const spaceOf = (desc, cfg) => desc.map((a, i) => {
  const b = desc[i + 1]
  if (!b || !(cfg.empty === 'calendar' || cfg.empty === 'compressed') || a.date === HORIZON || b.end === HORIZON) return null
  const n = dayN(a.date) - dayN(b.end) - 1
  if (n < 1) return null
  // A unit turns at the top of the day it starts on (going down, the older one begins below): so the marks are the
  // Mondays, firsts of the month and New Year's days among these days, found directly, not day by day.
  const fold = cfg.empty === 'calendar' && n > FOLD
  const p = cfg.empty === 'compressed' ? runH(n) / n : fold ? CAL / n : CAL
  const A = dayN(a.date), from = A - n + 1, rank = UNITS.indexOf(cfg.dividers), at = new Map()
  const add = (D, u) => { if (D >= from && D <= A && UNITS.indexOf(u) >= rank && !(UNITS.indexOf(at.get(D)) > UNITS.indexOf(u))) at.set(D, u) }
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
const placeRows = (space, H) => {
  const y = []
  let at = 0
  for (let i = 0; i < space.length; i++) { y.push(at + H / 2); at += H + (space[i]?.h ?? 0) }
  return { y, h: at }
}
// The time since the event before, in calendar units: 12d, 1mo 14d, 1y 2mo. Same day or next day: nothing.
const since = (a, b) => {
  if (dayN(a) - dayN(b) < 2) return null
  let mo = (+a.slice(0, 4) - +b.slice(0, 4)) * 12 + (+a.slice(5, 7) - +b.slice(5, 7))
  if (+a.slice(8) < +b.slice(8)) mo--
  const d = dayN(a) - dayN(dayS(Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1 + mo, +b.slice(8)) / 864e5))
  const y = Math.floor(mo / 12)
  return y ? `${y}y${mo % 12 ? ` ${mo % 12}mo` : ''}` : mo ? `${mo}mo${d ? ` ${d}d` : ''}` : `${d}d`
}
const toDesc = rows => rows.map(r => (r.oggi ? { ...r, date: TODAY, end: TODAY } : { ...r, end: r.events.at(-1).date })).reverse()

// Rows unfold from the anchor: the nearer, the sooner.
const unfold = (i, ai) => ({ '--d': Math.min(Math.abs(i - ai), 14), '--dir': i < ai ? -1 : 1 })
const anchorIndex = (rows, a) => {
  const i = a ? rows.findIndex(r => r.date <= a.end) : -1
  return i >= 0 ? i : rows.findIndex(r => r.oggi)
}

// What a row holds, under its title: how many events, then the lines it touches.
function Hint({ lines, n }) {
  return (
    <span className="hint">
      <span className="count">{n}</span>
      <span className="tags">{lines.map(l => <i key={l.id} style={{ '--l': l.color }}>{l.name}</i>)}</span>
    </span>
  )
}

// The lines a row belongs to, at most three, in a fixed slot so the titles align. A pip opens its line.
function Pips({ lines, go, lit }) {
  return (
    <span className="pips">
      {(lines.length > 3 ? lines.slice(0, 2) : lines).map(l => (
        <button key={l.id} className="pip" style={{ '--l': l.color }} title={l.name} aria-label={`Open ${l.name}`}
          onMouseEnter={() => lit?.(l.id)} onMouseLeave={() => lit?.(null)}
          onClick={e => go(pathTo(l.id).slice(0, 2), mark(e.currentTarget.closest('[data-end]')))}>{l.emoji}</button>
      ))}
      {lines.length > 3 && <span className="pip more" title={lines.slice(2).map(l => l.name).join(', ')}>+{lines.length - 2}</span>}
    </span>
  )
}

function Ghost({ text }) {
  return <p className="ghost" key={text} aria-hidden="true" style={{ fontSize: `min(46vh, ${Math.round(170 / text.length)}vw)` }}>{text}</p>
}

// ---- Pinch, shared by every view. step(+1 | -1, anchor) moves one level closer or farther and
// says whether it could; can(dir) says it before the fingers get there, so the edge feels like rubber.
function usePinch(step, can) {
  const [s, setS] = useState(1)
  const [pinching, setPinching] = useState(false)
  const scaleAt = useRef(null)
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
    const L = { s: 1, raw: 1, timer: 0, base: 1, raf: 0, y: 0, quiet: 0 }
    const left = leftover()
    const holdAt = y => {
      const el = rowAt(y, L.x)
      if (el) scaleAt.current = { el, top: el.getBoundingClientRect().top }
    }
    // Toward another level the row under the fingers already stays put (the view anchors it), so it needs no hold:
    // measuring it would lay the page out twice a frame.
    const show = v => { if (v === 1 || !fn.current.can(v > 1 ? 1 : -1, L.y, L.x)?.level) holdAt(L.y); L.s = v; setS(v) }
    const rubber = v => {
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
      const tick = now => {
        const p = Math.min(1, (now - t0) / 380)
        show(from + (1 - from) * (1 - Math.pow(1 - p, 3)))
        if (p < 1) L.raf = requestAnimationFrame(tick)
        else setPinching(false)
      }
      L.raf = requestAnimationFrame(tick)
    }
    const pinch = (raw, y, x) => {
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
      L.timer = setTimeout(settle, 140)
    }
    // Trackpad pinch arrives as a wheel event with ctrlKey (Chrome, Firefox, Edge); Safari sends gestures.
    const wheel = e => {
      if (!e.ctrlKey || e.target.closest?.('.pform, dialog')) return
      e.preventDefault()
      pinch(L.raw * Math.exp(-e.deltaY * 0.012), e.clientY, e.clientX)
    }
    const gStart = e => { e.preventDefault(); L.base = L.raw }
    const gChange = e => { e.preventDefault(); pinch(L.base * e.scale, e.clientY, e.clientX) }
    const key = e => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.('input, textarea, select, [contenteditable], dialog')) return
      const dir = e.key === '+' || e.key === '=' ? 1 : e.key === '-' || e.key === 'Escape' ? -1 : 0
      if (dir && fn.current.can(dir, innerHeight * 0.4, innerWidth / 2)) fn.current.step(dir, center(), innerWidth / 2, innerHeight * 0.4)
    }
    addEventListener('wheel', wheel, { passive: false })
    addEventListener('gesturestart', gStart)
    addEventListener('gesturechange', gChange)
    addEventListener('keydown', key)
    return () => {
      removeEventListener('wheel', wheel)
      removeEventListener('gesturestart', gStart)
      removeEventListener('gesturechange', gChange)
      removeEventListener('keydown', key)
      clearTimeout(L.timer)
      cancelAnimationFrame(L.raf)
    }
  }, [])
  return { s, pinching }
}

export default function App() {
  // The owner's paths (edited in the settings) over the curated ones; a path that is gone sends you home.
  const [paths, setPathsCfg] = useState(() => saved('paths', {}))
  const editPaths = f => setPathsCfg(c => {
    const n = f(c)
    write('paths', n)
    setPaths(n)
    return n
  })
  // The owner's edits to single events, made in their insert, over the curated ones.
  const [evEdit, setEvEdit] = useState(() => saved('events', {}))
  const editEvent = (id, v) => setEvEdit(c => {
    const n = { ...c, [id]: { ...c[id], ...v } }
    write('events', n)
    setEvents(n)
    return n
  })
  const ver = useMemo(() => ({}), [paths, evEdit])
  const [rawRoute, setRoute] = useState(BOOT.route)
  const route = rawRoute.every(id => byId[id]) ? rawRoute : ['vita']
  const [prefs, setPrefs] = useState(() => saved('prefs', { kinds: { 3: 1, 2: 2, 1: 3 }, over: {} }))
  ORDER = prefs.order ?? RIGHT
  useEffect(() => write('prefs', prefs), [prefs])
  // Detail per place: it opens at the level set for this hour of this day (a path at least at Main things).
  const [details, setDetails] = useState({})
  const here = route.join('/')
  const start = levelNow(slotsOf(prefs))
  const detail = details[here] ?? (route.length === 1 ? start : Math.max(1, start))
  const setDetail = d => setDetails(m => ({ ...m, [here]: d }))
  const [mine, setMine] = useState(() => saved('periods', []))
  useEffect(() => write('periods', mine), [mine])
  const [editing, setEditing] = useState(null)
  const [side, setSide] = useState(0)
  const sideRef = useRef(0)
  // Where you are, for the browser's history: the path, the page, the settings.
  const now_ = useRef({})
  now_.current = { route: rawRoute, side: sideRef.current }
  const here_ = useRef(() => ({ ...now_.current }))
  const push = patch => {
    const s = { ...now_.current, side: sideRef.current, ...patch }
    history.pushState(s, '', '#' + [...s.route.slice(1), pageNames()[s.side - FIRST]].filter(Boolean).join('/'))
    now_.current = s
  }
  const [font, setFont] = useState(() => read('font') || 'inter')
  // Layout effect, before the titles are measured below.
  useLayoutEffect(() => {
    document.documentElement.dataset.font = font
    write('font', font)
  }, [font])

  // The big titles form one strip: each starts one space after the previous one ends, measured,
  // so no font or name can make them touch. Settled on a page, its title sits at the left edge.
  useLayoutEffect(() => {
    // Set on the titles themselves, not on <html>: a change on the root restyles every element of the page.
    const set = (k, v) => { for (const e of document.querySelectorAll('main.home .ghost, .page-ghost')) e.style.setProperty(k, v) }
    const place = () => {
      const g = [document.querySelector('main .ghost'), ...document.querySelectorAll('.page-ghost:not(.left)')]
      if (g.some(e => !e)) return
      const gap = parseFloat(getComputedStyle(g[0]).fontSize) * 0.3
      let x = 0
      g.forEach((e, i) => {
        if (i) set(`--x${i}`, x + 'px')
        x += e.offsetWidth + gap
      })
      // Left of the line: the settings' title, then the manifesto's further out.
      const l = document.querySelector('.page-ghost.left.s'), m = document.querySelector('.page-ghost.left.m')
      if (l) set('--xs', l.offsetWidth + gap + 'px')
      if (l && m) set('--xm', l.offsetWidth + m.offsetWidth + 2 * gap + 'px')
    }
    place()
    // A face loads only once it is used: measure again when it arrives.
    document.fonts.addEventListener('loadingdone', place)
    addEventListener('resize', place)
    return () => { removeEventListener('resize', place); document.fonts.removeEventListener('loadingdone', place) }
  }, [route, font, prefs.order])

  // Pages side by side, like a panorama: the whole screen follows the fingers, then settles on a page.
  // --pan runs 0 (line) → 1 (bullets) → 2 (notes).
  // CSS moves content, titles (slower) and chrome from --pan.
  const anim = useRef(0), sideT = useRef(0)
  const panNow = () => PAN
  // Something that moves and has just been drawn (a new title, say) starts where the others are.
  useLayoutEffect(() => setPanVar(PAN))
  // Release glides on a spring that starts at the fingers' speed: no pause, no jump, no overshoot.
  // Landing is the same motion as the swipe: it starts at the speed the pages already have and only slows
  // down into the page, never a second push.
  const settle = (to, v = 0, silent) => {
    const html = document.documentElement
    rec('settle', { to, v: +v.toFixed(3), from: sideRef.current, silent: !!silent })
    cancelAnimationFrame(anim.current)
    if (to !== sideRef.current && !silent) push({ side: to })
    sideRef.current = to
    html.classList.toggle('panned', to !== 0)
    const x0 = panNow(), d = to - x0
    clearTimeout(sideT.current)
    if (calm() || Math.abs(d) < 0.001) { setSide(to); return setPanVar(to) }
    // Constant braking, like friction: it leaves at the pages' own speed (2d/T) and stops on the page.
    const T = Math.sign(v) === Math.sign(d) && v ? Math.min(0.7, Math.max(0.16, (2 * Math.abs(d)) / Math.abs(v))) : 0.4
    // React hears of the new page only once the glide is over: a re-render while the fingers are still
    // sending events would stall them into one big jump.
    sideT.current = setTimeout(() => setSide(to), T * 1000 + 40)
    const t0 = performance.now()
    const tick = now => {
      const p = Math.min(1, (now - t0) / 1000 / T)
      setPanVar(x0 + d * (1 - (1 - p) * (1 - p)))
      if (p < 1) anim.current = requestAnimationFrame(tick)
    }
    anim.current = requestAnimationFrame(tick)
  }
  useEffect(() => {
    const html = document.documentElement
    // Swipes: wheel-gestures tells the fingers from the OS momentum; paging.js turns that into pages.
    const wg = WheelGestures({ preventWheelAction: 'x', reverseSign: false })
    wg.observe(html)
    wg.on('wheel', paging({
      panNow, settle, rec, side: () => sideRef.current, width: () => innerWidth, first: FIRST, last: PAGES - 1,
      stop: () => cancelAnimationFrame(anim.current),
      setPan: p => { setPanVar(p); html.classList.toggle('panned', Math.abs(p) > 0.01) },
    }))
    const raw = e => rec('wheel', { dx: e.deltaX, dy: e.deltaY, mode: e.deltaMode, ctrl: e.ctrlKey, ts: +e.timeStamp.toFixed(1) })
    if (REC) addEventListener('wheel', raw, { capture: true, passive: true })
    const key = e => {
      if (e.target.closest?.('input, textarea, [contenteditable], dialog')) return
      if (e.key === 'ArrowRight') settle(Math.min(PAGES - 1, sideRef.current + 1))
      if (e.key === 'ArrowLeft') settle(Math.max(FIRST, sideRef.current - 1))
      if (e.key === 'Escape' && sideRef.current < 0) settle(0)
    }
    addEventListener('keydown', key)
    return () => { wg.disconnect(); removeEventListener('wheel', raw, { capture: true }); removeEventListener('keydown', key) }
  }, [])
  const anchor = useRef(null)
  const notes = useNotes()
  // What a note can point at: paths, your periods, events. A chip opens its path.
  const refs = useMemo(() => [
    ...LINES.filter(l => l.id !== 'vita').map(l => ({ ref: 'p:' + l.id, name: l.name, emoji: l.emoji, color: l.color, kind: 'Path' })),
    ...mine.map(p => ({ ref: 'd:' + p.id, name: p.name, emoji: byId[p.line]?.emoji, color: byId[p.line]?.color, kind: 'Period' })),
    ...[...EVENTS].sort((a, b) => b.date.localeCompare(a.date)).map(e => ({ ref: 'e:' + e.id, name: e.title, emoji: byId[e.lines[0]]?.emoji, color: byId[e.lines[0]]?.color, kind: 'Event', date: e.date === HORIZON ? '' : e.date })),
  ], [ver, mine])
  // ponytail: an event chip opens its first path, not the event itself; pin it there if that is missed.
  const openRef = r => {
    const id = r.slice(2)
    const line = r[0] === 'p' ? id : r[0] === 'd' ? mine.find(p => p.id === id)?.line : EVENTS.find(e => String(e.id) === id)?.lines[0]
    if (!byId[line]) return
    go(pathTo(line).slice(0, 2))
    settle(0)
  }
  const nb = { api: notes, refs, onRef: openRef }
  const go = (next, a, silent) => {
    if (!silent && next.join('/') !== route.join('/')) push({ route: next })
    shot()
    anchor.current = a ?? null
    setRoute(next)
  }
  useEffect(() => {
    history.replaceState(here_.current(), '')
    const pop = e => {
      const s = e.state ?? { route: ['vita'], side: 0 }
      if (s.route.join('/') !== now_.current.route.join('/')) go(s.route, null, true)
      rec('popstate', { side: s.side })
      if (s.side !== sideRef.current) settle(s.side, 0, true)
    }
    if (BOOT.side) settle(BOOT.side, 0, true)
    addEventListener('popstate', pop)
    return () => removeEventListener('popstate', pop)
  }, [])
  return (
    <>
      <h1 className="sr">Life lines</h1>
      {REC && <RecBadge />}
      <LineView key={here} route={route} anchor={anchor} go={go} detail={detail} setDetail={setDetail}
        prefs={prefs} setPrefs={setPrefs} mine={mine} edit={setEditing} draft={editing} ver={ver} editEvent={editEvent} nb={nb} />
      <button className={`fab sleeve${editing ? ' x' : ''}`} aria-expanded={!!editing}
        onClick={() => setEditing(e => (e ? null : { name: '', line: route.length > 1 ? route.at(-1) : null, from: TODAY, to: null }))}><i aria-hidden="true">+</i> {editing ? 'Close' : 'Period'}</button>
      {editing && <PeriodForm p={editing} set={setEditing} close={() => setEditing(null)}
        save={v => { setMine(ms => (v.id ? ms.map(x => (x.id === v.id ? v : x)) : [...ms, { ...v, id: 'u' + uid() }])); setEditing(null) }}
        remove={id => { setMine(ms => ms.filter(x => x.id !== id)); setEditing(null) }} />}
      <Manifesto open={side === -2} />
      <Settings open={side === -1} font={font} setFont={setFont} prefs={prefs} setPrefs={setPrefs} editPaths={editPaths} />
      {ORDER.map((name, k) => name === 'notes'
        ? <Page key={name} at={k + 1} name="notes" open={side === k + 1}><NoteBoard {...nb} at={k + 1} open={side === k + 1} /></Page>
        : <Todos key={name} at={k + 1} open={side === k + 1} />)}
      <Toast api={notes} />
      <nav className="crumbs" aria-label="Path">
        <button onClick={() => route.length > 1 && go(['vita'], center())} aria-current={route.length > 1 ? undefined : 'location'}>home</button>
        {route.slice(1).map((id, i) => (
          <button key={id} onClick={() => go(route.slice(0, i + 2), center())}
            aria-current={i === route.length - 2 ? 'location' : undefined}>{byId[id]?.name}</button>
        ))}
      </nav>
    </>
  )
}

// ---- Pages beside the line: bullets (lists you make) and notes (cards). Kept in this browser for now.

// Pages side by side: manifesto and settings left of the line, bullets and notes right of it. --pan runs -2 → 2.
const PAGES = 3, FIRST = -2
// Right of the line, the pages come in the order you set in the settings.
const RIGHT = ['bullets', 'notes']
let ORDER = read('prefs')?.order ?? RIGHT
const pageNames = () => ['manifesto', 'settings', '', ...ORDER]
const FONTS = [
  { id: 'inter', name: 'Inter Tight' },
  { id: 'barlow', name: 'Barlow Condensed' },
  { id: 'selawik', name: 'Selawik' },
  { id: 'shoulders', name: 'Big Shoulders Display' },
  { id: 'bricolage', name: 'Bricolage Grotesque' },
]

// One path in the settings, with its sub-paths. Top level, so its inputs keep focus while you type.
const first = id => EVENTS.filter(e => inLine(e, id)).reduce((m, e) => (!m || e.date < m ? e.date : m), null)
function PathRow({ l, only, edit, add, remove }) {
  const kids = l.kids.filter(k => !only || !isClosed(k))
  return (
    <li>
      <div className="prow" style={{ '--l': l.color }}>
        <EmojiPick value={l.emoji} label={`Emoji for ${l.name}`} set={emoji => edit(l.id, { emoji })} />
        <input className="pname" value={l.name} onChange={e => edit(l.id, { name: e.target.value })} aria-label="Path name" />
        <input type="color" value={l.color} onChange={e => edit(l.id, { color: e.target.value })} aria-label={`Colour of ${l.name}`} />
        <span className="since" title="The path's first event">{first(l.id) ? long(first(l.id)) : '—'}</span>
        <span className="till">
          <input type="date" value={l.to ?? ''} className={l.to ? '' : 'open'} onChange={e => edit(l.id, { to: e.target.value || null })} aria-label={`End of ${l.name} (empty: ongoing)`} />
          {!l.to && <i aria-hidden="true">ongoing</i>}
        </span>
        <button onClick={() => add(l.id)} title="Add a sub-path" aria-label={`Add a sub-path to ${l.name}`}>+</button>
        {!countIn(l.id) && !l.kids.length && <button onClick={() => remove(l.id)} title="Delete" aria-label={`Delete ${l.name}`}>×</button>}
      </div>
      {kids.length > 0 && <ul>{kids.map(k => <PathRow key={k.id} l={k} only={only} edit={edit} add={add} remove={remove} />)}</ul>}
    </li>
  )
}

// The manifesto, furthest left: what the four levels mean. Each is a stop on one line, from the biggest
// interchange to the smallest halt.
const CREDO = [
  ['Things', [
    ['Big things', 'The things that, looking back, define my path.', 'Graduating. Starting a new job. Moving to a new city.'],
    ['Main things', 'The things I care about.', 'A concert with someone you love. A side project for a friend.'],
    ['All things', 'The things that, done together, add up to the ones I care about.', 'The weekly calls that keep a project at work on track.'],
    ['Trivial things', 'The things that just have to get done. They set me up so the All things go well, and those in turn are the building blocks of the Main things.', 'Getting to work, preparing things, studying.'],
  ]],
  ['Paths', [
    ['Path', 'A line of my life that runs on its own. It can split into sub-paths. An event that belongs to more paths is where they meet.', 'Work, with one sub-path for each company.'],
    ['Period', 'A stretch of time on one path, with a name. It grows out of the side of its line, from where it starts to where it ends.', 'A thesis, on the path of your studies.'],
  ]],
]
function Manifesto({ open }) {
  return (
    <>
      <p className="ghost page-ghost left m" style={{ '--x': 'calc(-1 * var(--xm, 200vw))' }} aria-hidden="true">manifesto</p>
      <section className="page manifesto" style={{ '--at': -2 }} aria-label="manifesto" aria-hidden={!open} inert={!open}>
        {CREDO.map(([part, steps], j) => (
          <section key={part}>
            <h2>{part}</h2>
            <ol>
              {steps.map(([name, text, eg], k) => (
                <li key={name} style={{ '--k': j ? 1 : k }}>
                  <h3>{name}</h3>
                  <p>{text}</p>
                  <p className="eg">{eg}</p>
                </li>
              ))}
            </ol>
          </section>
        ))}
      </section>
    </>
  )
}

// Settings: the page left of the line. Your paths (names, emoji, colours, closing, sub-paths), from which
// level each kind of event shows, the level the line opens at, and the font of the titles.
function Settings({ open, font, setFont, prefs, setPrefs, editPaths }) {
  const edit = (id, v) => editPaths(c => ({ ...c, edit: { ...c.edit, [id]: { ...c.edit?.[id], ...v } } }))
  const add = parent => editPaths(c => ({ ...c, added: [...(c.added ?? []), { id: 'u' + String(uid()).replace('.', ''), parent, name: 'New path', ...(parent === 'vita' ? { color: '#9AA0A6', emoji: '✨' } : {}) }] }))
  const remove = id => editPaths(c => {
    const mineAdded = (c.added ?? []).some(a => a.id === id)
    return { ...c, added: (c.added ?? []).filter(a => a.id !== id), removed: mineAdded ? c.removed : [...(c.removed ?? []), id] }
  })
  // Ended paths hide unless you ask for them.
  const only = !prefs.allPaths
  const cats = prefs.cats ?? []
  const setCat = (id, v) => setPrefs(p => ({ ...p, cats: p.cats.map(c => (c.id === id ? { ...c, ...v } : c)) }))
  const moved = Object.values(prefs.cat ?? {})
  const slots = [...slotsOf(prefs)].sort((a, b) => a.at.localeCompare(b.at)), now = slotNow(slots)
  const setSlots = f => setPrefs(p => ({ ...p, open: f(slotsOf(p)) }))
  return (
    <>
      <p className="ghost page-ghost left s" style={{ '--x': 'calc(-1 * var(--xs, 100vw))' }} aria-hidden="true">settings</p>
      <section className="page settings" style={{ '--at': -1 }} aria-label="settings" aria-hidden={!open} inert={!open}>
        <section>
          <div>
            <h3>Paths</h3>
            <label className="toggle">
              <input type="checkbox" checked={only} onChange={e => setPrefs(p => ({ ...p, allPaths: !e.target.checked }))} />
              <span>Show only ongoing<small>{LINES.filter(isClosed).length} ended</small></span>
            </label>
          </div>
          <div>
            <div className="prow phead" aria-hidden="true"><span /><span>Name</span><span /><span>Start</span><span>End</span></div>
            <ul className="tree">{byId.vita.kids.filter(l => !only || !isClosed(l)).map(l => <PathRow key={l.id} l={l} only={only} edit={edit} add={add} remove={remove} />)}</ul>
            <button className="addpath" onClick={() => add('vita')}>+ Path</button>
          </div>
        </section>
        <section>
          <h3>Event categories</h3>
          <div>
            <p className="note">The level each category shows from. To move an event into a category of yours, open it on the line.</p>
            <ul className="rows">
              {KINDS.map(k => (
                <li key={k.w} className="crow">
                  <span className="emoji">{KIND_EMOJI[k.w]}</span><span className="cname">{k.name}</span>
                  <Levels value={prefs.kinds[k.w]} name={k.name} set={v => setPrefs(p => ({ ...p, kinds: { ...p.kinds, [k.w]: v } }))} />
                  <small>{eventi(EVENTS.filter(e => e.w === k.w && !catOf(prefs, e)).length)}</small><span />
                </li>
              ))}
              {cats.map(c => (
                <li key={c.id} className="crow">
                  <EmojiPick value={c.emoji} label={`Emoji for ${c.name}`} set={emoji => setCat(c.id, { emoji })} />
                  <input className="cname" value={c.name} aria-label="Category name" onChange={e => setCat(c.id, { name: e.target.value })} />
                  <Levels value={c.lv} name={c.name} set={lv => setCat(c.id, { lv })} />
                  <small>{eventi(moved.filter(x => x === c.id).length)}</small>
                  <button className="x" aria-label={`Delete ${c.name}`} title="Delete: its events go back to their own category"
                    onClick={() => setPrefs(p => ({ ...p, cats: p.cats.filter(x => x.id !== c.id), cat: Object.fromEntries(Object.entries(p.cat ?? {}).filter(([, v]) => v !== c.id)) }))}>×</button>
                </li>
              ))}
            </ul>
            <button className="addpath" onClick={() => setPrefs(p => ({ ...p, cats: [...(p.cats ?? []), { id: 'c' + String(uid()).replace('.', ''), name: 'New category', emoji: '🚆', lv: 4 }] }))}>+ Category</button>
          </div>
        </section>
        <section>
          <h3>Time</h3>
          <div>
            <p className="note">Per level, read like a timetable: the unit the ruler marks (the larger ones come with it), how empty time shows (every day the same height, squeezed, or only written), and whether the time since the event before is written.</p>
            <div className="timegrid">
              <span /><small>Ruler</small><small>Empty time</small><small>Since last</small>
              {LEVELS.map((l, d) => {
                const c = timeOf(prefs, d), set = v => setPrefs(p => ({ ...p, time: { ...p.time, [d]: { ...p.time?.[d], ...v } } }))
                return [
                  <span key={l} className="cname">{l}</span>,
                  <span key={l + 'r'} className="seg" role="group" aria-label={`${l}: ruler`}>
                    {[null, 'year', 'month', 'week', 'day'].map(u => (
                      <button key={u ?? 'off'} aria-pressed={c.dividers === u} onClick={() => set({ dividers: u })}>{u ? u[0].toUpperCase() + u.slice(1) : 'Off'}</button>
                    ))}
                  </span>,
                  <span key={l + 'e'} className="seg" role="group" aria-label={`${l}: empty time`}>
                    {[null, ...EMPTY].map(m => (
                      <button key={m ?? 'off'} aria-pressed={c.empty === m} onClick={() => set({ empty: m })}>{m ? m[0].toUpperCase() + m.slice(1) : 'Off'}</button>
                    ))}
                  </span>,
                  <label key={l + 'x'} className="toggle"><input type="checkbox" checked={c.elapsed} aria-label={`${l}: time since the event before`} onChange={e => set({ elapsed: e.target.checked })} /></label>,
                ]
              })}
            </div>
          </div>
        </section>
        <section>
          <h3>Opening level</h3>
          <div>
            <p className="note">Each slot runs from its time until the next one. Tap a cell to change its level.</p>
            <div className="opening">
              <span />{DAYS.map(d => <b key={d}>{d}</b>)}<span />
              {slots.map(sl => [
                <input key={sl.at + 't'} type="time" value={sl.at} aria-label="From"
                  onChange={e => e.target.value && setSlots(ss => ss.map(x => (x === ss.find(y => y.at === sl.at) ? { ...x, at: e.target.value } : x)))} />,
                ...sl.days.map((v, d) => (
                  <button key={sl.at + d} style={{ '--v': v }} aria-current={(now.slot?.at === sl.at && now.day === d) || undefined}
                    aria-label={`${DAYS[d]} from ${sl.at}: ${LEVELS[v]}`}
                    onClick={() => setSlots(ss => ss.map(x => (x.at === sl.at ? { ...x, days: x.days.map((y, j) => (j === d ? (y + 1) % LEVELS.length : y)) } : x)))}>
                    {LEVELS[v].split(' ')[0]}
                  </button>
                )),
                <button key={sl.at + 'x'} className="x" disabled={slots.length < 2} aria-label={`Remove the ${sl.at} slot`}
                  onClick={() => setSlots(ss => ss.filter(x => x.at !== sl.at))}>×</button>,
              ])}
            </div>
            <button className="addpath" onClick={() => setSlots(ss => {
              let h = 12; while (ss.some(x => x.at === `${String(h).padStart(2, '0')}:00`)) h = (h + 1) % 24
              return [...ss, { at: `${String(h).padStart(2, '0')}:00`, days: [...now.slot.days] }]
            })}>+ Slot</button>
          </div>
        </section>
        <section>
          <h3>Pages</h3>
          <div>
            <p className="note">Left to right, as you swipe. The pages right of the line can change places.</p>
            <ol className="order">
              {['manifesto', 'settings', 'home', ...ORDER].map((n, k) => {
                const i = k - 3, move = d => setPrefs(p => { const o = [...ORDER]; [o[i], o[i + d]] = [o[i + d], o[i]]; return { ...p, order: o } })
                return (
                  <li key={n} className={i < 0 ? 'fixed' : undefined}>
                    {i >= 0 && <button disabled={i === 0} aria-label={`Move ${n} left`} onClick={() => move(-1)}>‹</button>}
                    <span>{n}</span>
                    {i >= 0 && <button disabled={i === ORDER.length - 1} aria-label={`Move ${n} right`} onClick={() => move(1)}>›</button>}
                  </li>
                )
              })}
            </ol>
          </div>
        </section>
        <Identities open={open} />
        <section>
          <h3>Title font</h3>
          <div className="fonts">
            {FONTS.map(f => (
              <button key={f.id} className="font" data-font={f.id} aria-pressed={f.id === font} onClick={() => setFont(f.id)}>{f.name}</button>
            ))}
          </div>
        </section>
      </section>
    </>
  )
}
// The address names the place: #studio/tesi, #bullets, #settings. Reloading or sharing it opens the same place.
const BOOT = (() => {
  const h = decodeURIComponent(location.hash.slice(1)).split('/').filter(Boolean)
  const at = pageNames().findIndex(n => n && h.includes(n))
  return { route: ['vita', ...h.filter(x => byId[x])], side: at < 0 ? 0 : at + FIRST }
})()
// The level the line opens at, by hour and by weekday or weekend; yours to change in the settings.
// Opening level: time slots, each from its hour to the next one's; one column per weekday, Monday first.
// Before the day's first slot, the night still belongs to the day before.
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const fromWhen = ({ week: w, end: e }) => [['01:00', 4], ['06:00', 0], ['09:00', 1], ['18:00', 2], ['22:00', 3]]
  .map(([at, k]) => ({ at, days: [w[k], w[k], w[k], w[k], w[k], e[k], e[k]] }))
const slotsOf = p => p.open ?? fromWhen(p.when ?? { week: [1, 1, 2, 3, 0], end: [0, 2, 2, 3, 0] })
const slotNow = (slots, d = new Date()) => {
  const s = [...slots].sort((a, b) => a.at.localeCompare(b.at)), m = d.toTimeString().slice(0, 5)
  let k = s.findLastIndex(x => x.at <= m), day = (d.getDay() + 6) % 7
  if (k < 0) { k = s.length - 1; day = (day + 6) % 7 }
  return { slot: s[k], day }
}
const levelNow = slots => { const { slot, day } = slotNow(slots); return slot?.days[day] ?? 2 }
// Categories of events: the three built in (by weight) and your own, to which you move single events.
const KIND_EMOJI = { 3: '🏁', 2: '📌', 1: '🔁' }
const catOf = (p, e) => (p.cats ?? []).find(c => c.id === p.cat?.[e.id])
const EMOJI = '📚🎓💼🏗️🏠❤️💪🧘🏃🚴🍳🎨🎵🎬📷✈️🌍🚗🚆🚲🚌💻📱🛠️🧪💡📝📅🎉🎂👶🐶🌱🌊⛰️🏖️🛒💰🏥🧠🙏⚽🎮📖✍️🎤🍷☕🌙☀️✨🔥⭐🚀🧳🏛️🎯🏁📌🔁'
const EMOJIS = [...new Intl.Segmenter().segment(EMOJI)].map(x => x.segment)

// Click the emoji: a grid to pick from, or type any (the system's emoji viewer works there too).
function EmojiPick({ value, set, label }) {
  const [open, setOpen] = useState(false)
  const box = useRef(null)
  useEffect(() => {
    if (!open) return
    const out = e => !box.current?.contains(e.target) && setOpen(false)
    addEventListener('pointerdown', out)
    return () => removeEventListener('pointerdown', out)
  }, [open])
  return (
    <span className="emo" ref={box} onKeyDown={e => e.key === 'Escape' && setOpen(false)}>
      <button className="emoji" aria-label={label} aria-expanded={open} onClick={() => setOpen(!open)}>{value || '·'}</button>
      {open && (
        <span className="emopop" role="dialog" aria-label={label}>
          {EMOJIS.map(x => <button key={x} aria-pressed={x === value} onClick={() => { set(x); setOpen(false) }}>{x}</button>)}
          <input placeholder="Another…" aria-label="Type an emoji"
            onKeyDown={e => e.key === 'Enter' && e.target.value && (set([...new Intl.Segmenter().segment(e.target.value)][0].segment), setOpen(false))} />
        </span>
      )}
    </span>
  )
}

const Levels = ({ value, set, name }) => (
  <span className="seg" role="group" aria-label={`${name}: shows from`}>
    {LEVELS.map((l, v) => <button key={l} aria-pressed={value === v + 1} onClick={() => set(v + 1)}>{l.split(' ')[0]}</button>)}
  </span>
)
const saved = (k, init) => read(k, init)
const uid = () => Date.now() + Math.random()
const onEnter = (e, f) => {
  const t = e.target.value.trim()
  if (e.key !== 'Enter' || !t) return
  f(t)
  e.target.value = ''
}

// The marks in mind on the line start as one list per line; after that the lists are yours.
const seedLists = () => [{ id: uid(), name: 'To do', items: [] }]

function Page({ at, name, open, children }) {
  return (
    <>
      <p className="ghost page-ghost" style={{ '--x': `var(--x${at})` }} aria-hidden="true">{name}</p>
      <section className={`page ${name}`} style={{ '--at': at }} aria-label={name} aria-hidden={!open} inert={!open}>{children}</section>
    </>
  )
}

function Todos({ at, open }) {
  const [lists, setLists] = useState(() => saved('todos', seedLists()))
  useEffect(() => write('todos', lists), [lists])
  const edit = (id, f) => setLists(ls => ls.map(l => (l.id === id ? f(l) : l)))
  // An emptied list with nothing in it goes away.
  const tidy = l => !l.name.trim() && !l.items.length && setLists(ls => ls.filter(x => x.id !== l.id))

  return (
    <Page at={at} name="bullets" open={open}>
      {lists.map(l => (
        <div key={l.id} className="list" style={{ '--l': l.color ?? 'var(--enamel)' }}>
          <input className="title" value={l.name} aria-label="List name"
            onChange={e => edit(l.id, x => ({ ...x, name: e.target.value }))} onBlur={() => tidy(l)} />
          <ul>
            {l.items.map(i => (
              <li key={i.id} className={i.done ? 'done' : ''}>
                <button aria-pressed={i.done} onClick={() => edit(l.id, x => ({ ...x, items: x.items.map(y => (y.id === i.id ? { ...y, done: !y.done } : y)) }))}>
                  <i />{i.title}{i.date && <small>{day(i.date)}</small>}
                </button>
              </li>
            ))}
          </ul>
          <input className="add" placeholder="+" aria-label={`Add to ${l.name}`}
            onKeyDown={e => onEnter(e, t => edit(l.id, x => ({ ...x, items: [...x.items, { id: uid(), title: t, date: null, done: false }] })))} />
        </div>
      ))}
      <div className="list">
        <input className="title" placeholder="+ new list" aria-label="New list"
          onKeyDown={e => onEnter(e, t => setLists(ls => [...ls, { id: uid(), name: t, items: [] }]))} />
      </div>
    </Page>
  )
}

// ---- Two places. Home: every path side by side, in its colour, its periods along it. A path: its sub-paths.
// Two pinches. On a line: into that path (out: back home). On the list: detail, Big → Main → All → Trivial things.
// One geometry for everything: y(row) for the rows, the stops, the lines and the periods; x(line, row) for the lines.

const S = 48, TR = 20, LW = 6, P = 24, PW = 20, PG = 18, GAP = 50
const LEVELS = ['Big things', 'Main things', 'All things', 'Trivial things']

// An event's insert, editable as it opens: when it happened, the paths it belongs to, from which level it
// shows, its category. It edits the row's top event.
function Inset({ r, innerRef, hides, prefs, setPrefs, editEvent, enter, nb }) {
  const e = r.top, set = v => editEvent(e.id, v)
  const ov = prefs.over[e.id] ?? 'Auto'
  const cat = prefs.cat?.[e.id] ?? 'w' + e.w
  const free = LINES.filter(l => l.id !== 'vita' && !e.lines.includes(l.id))
  return (
    <div ref={innerRef} className="inset-in">
      <div className="irow">
        <b>When</b>
        <span className="when-edit">
          <label>from <input type="date" className="field" value={e.date === HORIZON ? '' : e.date}
            onChange={x => (x.target.value || e.mind) && set({ date: x.target.value || HORIZON })} /></label>
          <label>to <input type="date" className="field" value={e.end ?? ''} min={e.date}
            onChange={x => set({ end: x.target.value && x.target.value > e.date ? x.target.value : undefined })} /></label>
          <label className="check"><input type="checkbox" checked={!e.time} onChange={x => set({ time: x.target.checked ? undefined : '09:00' })} /> all day</label>
          {e.time && <label>at <input type="time" className="field" value={e.time} onChange={x => x.target.value && set({ time: x.target.value })} /></label>}
        </span>
      </div>
      <div className="irow">
        <b>Paths</b>
        <span className="ipaths">
          {e.lines.filter(id => byId[id]).map(id => (
            <span key={id} className="pchip" style={{ '--l': byId[id].color }}>
              <button onClick={() => enter(id)}>{pathTo(id).slice(1).map(x => byId[x].name).join(' › ')}</button>
              {e.lines.length > 1 && <button className="rm" aria-label={`Remove from ${byId[id].name}`} onClick={() => set({ lines: e.lines.filter(x => x !== id) })}>×</button>}
            </span>
          ))}
          <select className="add field" value="" aria-label="Add to a path" onChange={x => x.target.value && set({ lines: [...e.lines, x.target.value] })}>
            <option value="">+ Path</option>
            {byId.vita.kids.map(top => (
              <optgroup key={top.id} label={top.name}>
                {free.filter(l => pathTo(l.id)[1] === top.id).map(l => <option key={l.id} value={l.id}>{'\u2003'.repeat(l.depth - 1)}{l.emoji} {l.name}</option>)}
              </optgroup>
            ))}
          </select>
        </span>
      </div>
      <div className="irow">
        <b>Level</b>
        <span className="seg">
          {['Auto', 1, 2, 3, 4].map(v => (
            <button key={v} aria-pressed={ov === v} title={v === 'Auto' ? 'Same as its category' : undefined}
              onClick={() => setPrefs(p => {
                const over = { ...p.over }
                if (v === 'Auto') delete over[e.id]; else over[e.id] = v
                return { ...p, over }
              })}>{v === 'Auto' ? 'Auto' : LEVELS[v - 1].split(' ')[0]}</button>
          ))}
        </span>
      </div>
      <div className="irow">
        <b>Category</b>
        <select className="field box" value={cat} aria-label="Category"
          onChange={x => {
            const v = x.target.value
            setPrefs(p => { const c = { ...p.cat }; if (v[0] === 'w') delete c[e.id]; else c[e.id] = v; return { ...p, cat: c } })
            if (v[0] === 'w') set({ w: +v.slice(1) })
          }}>
          {KINDS.map(k => <option key={k.w} value={'w' + k.w}>{KIND_EMOJI[k.w]} {k.name}</option>)}
          {(prefs.cats ?? []).map(c => <option key={c.id} value={c.id}>{c.emoji} {c.name}</option>)}
        </select>
      </div>
      <div className="irow">
        <b>Notes</b>
        <Attached it={nb.refs.find(x => x.ref === 'e:' + e.id) ?? { ref: 'e:' + e.id, name: e.title }} {...nb} />
      </div>
      {hides && <p className="heads-up" role="status">{hides}</p>}
    </div>
  )
}

function LineView({ route, anchor, go, detail, setDetail, prefs, setPrefs, mine, edit, draft, ver, editEvent, nb }) {
  const node = byId[route.at(-1)]
  const home = route.length === 1
  const focus = useRef(anchor.current)
  const lvl = e => prefs.over[e.id] ?? catOf(prefs, e)?.lv ?? prefs.kinds[e.w]
  // The open event stays where it was until you close it: what you change about it applies then.
  const [held, setHeld] = useState(null)
  const { trunk, cols, rows } = useMemo(() => buildView(route, 'e', e => lvl(e) <= detail + 1, held), [route, detail, prefs, ver, held])
  const desc = useMemo(() => toDesc(rows), [rows])
  const oggi = desc.findIndex(r => r.oggi)
  const ai = useMemo(() => anchorIndex(desc, focus.current), [desc])
  const cfg = useMemo(() => timeOf(prefs, detail), [prefs, detail])
  const space = useMemo(() => spaceOf(desc, cfg), [desc, cfg])
  const [t, setT] = useState(trunk && !calm() ? 0 : 1)
  const [hover, setHover] = useState(null)
  const [pin, setPin] = useState(null)
  const [lit, setLit] = useState(null)
  const dr = useRef(null)
  const [drawing, setDrawing] = useState(false)
  const [, frame] = useState(0)
  useEffect(() => {
    if (!drawing) return
    let raf, last = performance.now()
    const f = now => {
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
  const wrap = useRef(null)

  // Where each line runs, from all its events, whatever the detail: the geometry never depends on what is shown.
  const spans = useMemo(() => cols.map(c => {
    const ds = EVENTS.filter(e => inLine(e, c.id)).map(e => e.date).sort()
    const closed = isClosed(c)
    return { from: ds[0], to: closed ? c.to : TODAY, fut: closed ? null : ds.findLast(d => d > TODAY) ?? null, closed }
  }), [cols])
  const per = useMemo(() => cols.map(c => periodsOf(c.id, mine)), [cols, mine])
  const own = useMemo(() => (trunk && !home ? periodsOf(node.id, mine, false) : []), [mine])
  const lanesOf = ps => Math.max(0, ...ps.map(p => p.lane + 1))
  // Home has no trunk: paths are siblings. Inside a path the trunk is the path itself.
  const base = home ? TR + 26 : TR + 44 + (own.length ? PG + lanesOf(own) * P : 0)

  // A line keeps one x for its whole life: no line ever moves to make room for another. Lines running today
  // sit on the left, oldest first; going back in time, a line that has ended takes the first lane free over its span.
  const alive = (ci, d) => d >= spans[ci].from && d <= (spans[ci].fut ?? spans[ci].to)
  const lane = useMemo(() => {
    const ids = cols.flatMap((_, ci) => (spans[ci].from ? [ci] : []))
    const out = [], busy = []
    ids.filter(ci => !spans[ci].closed).sort((a, b) => spans[a].from.localeCompare(spans[b].from) || a - b)
      .forEach((ci, k) => { out[ci] = k; busy[k] = [[spans[ci].from, HORIZON]] })
    for (const ci of ids.filter(ci => spans[ci].closed).sort((a, b) => spans[b].to.localeCompare(spans[a].to))) {
      const { from, to } = spans[ci]
      let k = busy.findIndex(iv => iv.every(([f, e]) => e < from || f > to))
      if (k < 0) busy[k = busy.length] = []
      busy[k].push([from, to])
      out[ci] = k
    }
    return out
  }, [cols])
  // A line's periods ride on its right, so the line grows as thick as its periods: its slot is that much wider.
  const slot = []
  const wide = ps => (ps.length ? PG + lanesOf(ps) * P : 0)
  cols.forEach((_, ci) => { if (lane[ci] != null) slot[lane[ci]] = Math.max(slot[lane[ci]] ?? S, wide(per[ci]) + (per[ci].length ? 16 : S)) })
  const x0 = ci => (trunk ? base + slot.slice(0, lane[ci]).reduce((a, w) => a + (w ?? S), 0) : TR)
  const right = ci => x0(ci) + wide(per[ci])
  const X = ci => TR + (x0(ci) - TR) * t

  // Hovering a row opens a little room under it for its hint; opening a row (a click) splits the line under it
  // for its insert, like a folder opening, and it stays open while you hover elsewhere.
  const at = hover ?? pin
  const [gaps, setGaps] = useState({})
  const gapRef = useRef({})
  const pinned = useRef(null)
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
  const hidesOf = e => !cols.some(c => inLine(e, c.id)) ? 'Once you close it, this event leaves this view: it is no longer on any path shown here.'
    : lvl(e) > detail + 1 ? `Once you close it, this event leaves ${LEVELS[detail]}: it now shows from ${LEVELS[lvl(e) - 1]}.` : null
  const shut = useRef(null)
  if (pin != null) shut.current = pin
  else if (!(gaps[shut.current] > 1)) shut.current = null
  const insetRef = useRef(null)
  useLayoutEffect(() => { if (insetRef.current) setPh(insetRef.current.scrollHeight + 22) }, [pin, prefs, ver])
  // An open event holds the stage: Esc, or a press anywhere outside it, closes it.
  useEffect(() => {
    // Closed: once the insert has slid shut, the event goes where its changes put it.
    if (pin == null) { const t = setTimeout(() => setHeld(null), 400); return () => clearTimeout(t) }
    setHover(null)
    const k = e => e.key === 'Escape' && !document.querySelector('dialog[open]') && setPin(null)
    const out = e => !e.target.closest?.('.item.pinned') && setPin(null)
    addEventListener('keydown', k)
    addEventListener('pointerdown', out)
    return () => { removeEventListener('keydown', k); removeEventListener('pointerdown', out) }
  }, [pin])
  useEffect(() => {
    const goals = {}
    if (hover != null && hover !== pin) goals[hover] = GAP
    if (pin != null) goals[pin] = ph
    let raf, last = performance.now()
    const tick = now => {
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
  const off = i => { let o = 0; for (const k in gaps) if (+k < i) o += gaps[k]; return o }
  const hoverT = useRef(0)
  const enter = i => { if (pin != null) return; clearTimeout(hoverT.current); if (hover !== null) setHover(i); else hoverT.current = setTimeout(() => setHover(i), 120) }
  const leave = () => { clearTimeout(hoverT.current); hoverT.current = setTimeout(() => setHover(null), 120) }

  // Arrive on the row you came from; the line you pinched slides over to become this view's trunk,
  // then the sub-lines fan out of it.
  useLayoutEffect(() => {
    const a = anchor.current
    anchor.current = null
    a ? restore(a) : toOggi()
    morph()
    if (a?.x != null && !calm()) {
      const dx = a.x - (wrap.current.querySelector('.tracks').getBoundingClientRect().left + TR)
      for (const el of wrap.current.querySelectorAll('.tracks, .tlabels'))
        el.animate([{ translate: `${dx}px 0` }, { translate: '0 0' }], { duration: 620, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' })
    }
    if (t === 1) return
    let raf
    const t0 = performance.now()
    const tick = now => {
      const p = Math.min(1, (now - t0) / 760)
      setT(1 - Math.pow(1 - p, 4))
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [])

  const svgBox = () => wrap.current.querySelector('.tracks').getBoundingClientRect()
  // Where the lines sit across the page. A pinch is vertical and never moves them sideways, so one measure serves
  // until the lines or the window change; measuring on every pinch event forced a full layout each time.
  const xBox = useRef(null)
  const svgX = () => {
    const k = `${width}|${t}|${innerWidth}`
    if (xBox.current?.k !== k) { const r = svgBox(); xBox.current = { k, left: r.left, right: r.right } }
    return xBox.current
  }
  // The path under the fingers: the nearest line on the row under them.
  const pathAt = (x, y) => {
    const i = +(rowAt(y, x)?.dataset.i ?? oggi)
    const left = svgX().left
    const near = cols.map((c, ci) => [Math.abs(left + X(ci, i) - x), ci]).filter((_, ci) => spans[ci].from && alive(ci, desc[i].date)).sort((a, b) => a[0] - b[0])[0]
    return near && { c: cols[near[1]], x: left + X(near[1], i) }
  }
  // The hover's room closes in the same render as the new level, so the anchor is placed where it will stay.
  const more = (d, a) => { shot(); focus.current = a; gapRef.current = {}; setGaps({}); setHover(null); setPin(null); setDetail(d); return true }
  const toHome = a => { go(['vita'], { ...a, x: svgX().left + TR }); return true }
  // A pinch keeps one anchor from start to end: the event it began on, the same one its preview holds still.
  const step = d => Object.assign(a => {
    const pa = pinchAt.current, id = pa && performance.now() - pa.t < 400 && pa.id
    const el = id && [...document.querySelectorAll('.line [data-id]')].find(e => e.dataset.id === id)
    return more(d, (el && mark(el)) || a)
  }, { level: true })
  // What a pinch does, from where it happens: over the lines it moves between places; over the list it changes detail.
  const plan = (dir, x, y) => {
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
  const pinchAt = useRef(null)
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
  const next = useMemo(() => {
    if (d2 == null) return null
    const c2 = timeOf(prefs, d2)
    const desc2 = toDesc(buildView(route, 'e', e => lvl(e) <= d2 + 1, held).rows)
    const sp2 = spaceOf(desc2, c2)
    const Y2 = placeRows(sp2, rowOf(c2, d2))
    const at = new Map(desc2.flatMap((r, j) => (r.oggi ? [['oggi', j]] : r.events.map(e => [e.id, j]))))
    const of = desc.map(r => at.get(r.oggi ? 'oggi' : r.top.id))
    // A row that stays lands on its new place; one that goes folds into the next older row that stays.
    const to = desc.map((r, i) => (of[i] != null ? Y2.y[of[i]] : Y2.y[desc2.findIndex(q => q.date <= r.date)] ?? Y2.h))
    const kept = desc.flatMap((_, i) => (of[i] != null ? [i] : []))
    const taken = new Set(of)
    const incoming = desc2.flatMap((r, j) => (taken.has(j) || r.oggi || r.date === HORIZON ? [] : [{ r, y: Y2.y[j] }]))
    // The day ticks the next level adds, where it has empty days and this one has none.
    const ticks = c2.dividers === 'day' && c2.empty !== cfg.empty
      ? sp2.flatMap((g, j) => (g && !g.fold && g.p >= 4 ? Array.from({ length: g.n }, (_, k) => Y2.y[j] + rowOf(c2, d2) / 2 + (k + 0.5) * g.p) : [])) : []
    return { to, gone: of.map(j => j == null), kept, incoming, ticks, empty: sp2.some(Boolean) }
  }, [d2, desc, route, prefs, ver, held, cfg])
  const a0 = useMemo(() => {
    const id = pa?.id
    // The id comes from the page as text; the events' ids may be numbers.
    const i = id ? desc.findIndex(r => (r.oggi ? id === 'oggi' : String(r.top.id) === id || r.events.some(e => String(e.id) === id))) : -1
    return i >= 0 ? i : Math.max(0, oggi)
  }, [pa?.id, desc, oggi])
  const pre = next ? desc.map((_, i) => p * (next.to[i] - next.to[a0] - (Y.y[i] - Y.y[a0]))) : null
  const yOf = i => Y.y[i] + off(i) + (pre?.[i] ?? 0)
  // The rows ride the preview through CSS, with no re-render of the list: --pre moves them, the ones that go fade.
  const previewed = useRef(false)
  useLayoutEffect(() => {
    if (!pre && !previewed.current) return
    previewed.current = !!pre
    for (const li of wrap.current.querySelectorAll('.line > li')) {
      const k = +li.dataset.k
      li.style.setProperty('--pre', (pre?.[k] ?? 0) + 'px')
      li.style.opacity = !pre ? '' : li.classList.contains('gap') ? (next.empty ? '' : String(1 - p)) : next.gone[k] ? String(1 - p) : ''
    }
  })
  // The month you are in keeps the top of its lane while you scroll through it; the next month's label pushes it off.
  const floatRef = useRef(null)
  useEffect(() => {
    const el = floatRef.current
    if (!el) return
    let raf = 0, hid = null
    const place = () => {
      const top = 14, ms = wrap.current.querySelectorAll('.line .mon')
      let cur = null, below = Infinity
      // Measured by the row that holds it: a row off screen skips drawing its contents, so they measure as nothing.
      for (const m of ms) { const t = m.parentElement.getBoundingClientRect().top + (parseFloat(m.style.top) || 6); if (t <= top) cur = m; else { below = t; break } }
      // The label it stands in for hides, or both would show while that one slides off.
      if (hid && hid !== cur) hid.style.visibility = ''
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
  // Any place of the next level, on screen now: between the two rows that stay around it, as they move.
  const mapY = y2 => {
    const k = next.kept, to = next.to
    let lo = 0, hi = k.length
    while (lo < hi) { const m = (lo + hi) >> 1; if (to[k[m]] <= y2) lo = m + 1; else hi = m }
    const up = k[lo - 1], dn = k[lo]
    if (up != null && dn != null) return yOf(up) + ((y2 - to[up]) / (to[dn] - to[up] || 1)) * (yOf(dn) - yOf(up))
    return up != null ? yOf(up) + (y2 - to[up]) * p : yOf(dn) - (to[dn] - y2) * p
  }
  // A date's height: its row, or halfway between the rows around it.
  const yAt = d => {
    const i = desc.findIndex(r => r.date <= d)
    if (i < 0) return yOf(desc.length - 1) + H / 2
    if (desc[i].date === d) return yOf(i)
    if (!i) return yOf(0) - H / 2
    // In a run of empty days, a date sits on its own day.
    const g = space[i - 1], k = dayN(desc[i - 1].date) - dayN(d)
    if (g && k >= 1 && k <= g.n) return Y.y[i - 1] + H / 2 + off(i) + (pre?.[i - 1] ?? 0) + (k - 0.5) * g.p
    // Between two rows, a hidden date keeps its place in time, so ends falling in one gap never pile up.
    const t = s => new Date(s).getTime(), a = yOf(i - 1) + 12, b = yOf(i) - 12
    return a + ((b - a) * (t(desc[i - 1].date) - t(d))) / Math.max(1, t(desc[i - 1].date) - t(desc[i].date))
  }
  const near = y => desc.reduce((m, _, i) => (Math.abs(yOf(i) - y) < Math.abs(yOf(m) - y) ? i : m), 0)
  // A run along a line between two dates, bottom (older) to top: the rows it passes, and its ends.
  const pts = (xf, a, b) => {
    const ids = desc.flatMap((r, i) => (r.date >= a && r.date <= b ? [i] : [])).reverse()
    const bot = yAt(a), top = Math.min(yAt(b), bot - 20)
    return [{ x: xf(ids[0] ?? near(bot)), y: bot }, ...ids.map(i => ({ x: xf(i), y: yOf(i) })), { x: xf(ids.at(-1) ?? near(top)), y: top }]
  }
  // Where x changes, a switch (a soft S) halfway between the rows.
  const toD = p => p.reduce((d, q, k) => {
    if (!k) return `M${q.x} ${q.y}`
    const o = p[k - 1]
    if (Math.abs(q.x - o.x) < 0.5) return d + ` L${o.x} ${q.y}`
    const m = (o.y + q.y) / 2, h = Math.max(0, Math.min(Math.abs(q.x - o.x), Math.abs(o.y - q.y) - 4)) / 2
    return d + ` L${o.x} ${m + h} C${o.x} ${m} ${q.x} ${m} ${q.x} ${m - h} L${q.x} ${q.y}`
  }, '')

  const litPath = id => lit && pathTo(lit).includes(id)
  const tracks = cols.map((c, ci) => {
    const sp = spans[ci]
    if (!sp.from) return null
    const xf = i => X(ci, i)
    const solid = sp.from <= TODAY ? pts(xf, sp.from, sp.to) : null
    const dash = sp.fut ? pts(xf, sp.from > TODAY ? sp.from : sp.to, sp.fut) : null
    if (solid?.length === 2 && !dash) return null
    // An end a breath away from the line's own stop ends in that stop: the ring is the end, no terminus beside it.
    const stopAt = q => { const i = near(q.y); return Math.abs(yOf(i) - q.y) < 0.5 && desc[i].stations?.some(s => s.ci === ci) }
    const into = solid && solid.length > 2
    if (into && sp.closed && solid.at(-1).y > solid.at(-2).y - 30 && stopAt(solid.at(-2))) solid.pop()
    if (into && solid.length > 2 && solid[1].y > solid[0].y - 30 && stopAt(solid[1])) solid.shift()
    const all = [...(solid ?? []), ...(dash ?? [])]
    const on = (hover !== null && !!desc[hover]?.stations?.some(s => s.ci === ci)) || litPath(c.id) || dr.current?.ci === ci || (draft && !draft.id && draft.line === c.id)
    // The name rides along each straight run long enough to hold it.
    const runs = []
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
  const nearest = (k, p) => { const d = desc[near(p.y)].date; return cols.every((_, cj) => cj === k.ci || !spans[cj].from || !alive(cj, d) || X(cj) > p.x - 1) }
  const ends = trunk ? tracks.flatMap(k => (k?.solid ? [{ k, p: k.solid[0], dir: 1 }, ...(k.closed ? [{ k, p: k.solid.at(-1), dir: -1 }] : [])] : [])) : []
  const near_ = home ? [] : ends.filter(j => nearest(j.k, j.p))
  const roomOf = (j, set) => Math.min(...set.filter(o => o !== j && !(o.dir === j.dir && Math.abs(o.p.y - j.p.y) < 1)).map(o => (o.p.y - j.p.y) * j.dir).filter(d => d >= 0))
  // A joint needs room for a whole bend; squeezed between others it would wiggle, so it ends at a terminus.
  // A rejoin may not climb into Oggi (it would say the path ended today); there it ends at a terminus too.
  const yo = oggi >= 0 ? yOf(oggi) + 20 : -Infinity
  // A bend taller than the line itself, or one reaching past the last row (the trunk would grow a hook just
  // to meet it), says nothing: the line ends at a terminus.
  const run = k => k.solid[0].y - k.solid.at(-1).y, last = desc.length ? yOf(desc.length - 1) : 0
  const joints = near_.filter(j => {
    const ty = j.p.y + j.dir * (j.p.x - TR)
    return roomOf(j, near_) / 2 - 3 >= j.p.x - TR && ty > yo && ty <= last && run(j.k) >= j.p.x - TR
  })
  const termini = ends.filter(j => !joints.includes(j) && !(Math.abs(yOf(near(j.p.y)) - j.p.y) < 0.5 && desc[near(j.p.y)].stations?.some(s => s.ci === j.k.ci)))
  const jointD = j => {
    const y = j.p.y + j.dir * (j.p.x - TR), m = (y + j.p.y) / 2
    return `M${TR} ${y} C${TR} ${m} ${j.p.x} ${m} ${j.p.x} ${j.p.y}`
  }
  const running = tracks.flatMap(k => (k && !k.closed && spans[k.ci].from <= TODAY && oggi >= 0 ? [X(k.ci, oggi)] : []))
  const nx = running.length ? running : [TR]
  const width = Math.max(base, ...cols.map((_, ci) => (spans[ci].from ? right(ci) : 0))) + 40
  const height = Y.h + off(desc.length)

  const mainRef = useRef(null)
  const fit = useRef()
  fit.current = () => {
    if (!wrap.current) return
    const top = -svgBox().top, bottom = top + innerHeight
    let m = home ? base : TR
    for (const k of tracks) if (k) {
      const ys = [...(k.solid ?? []), ...(k.dash ?? [])].map(q => q.y)
      if (Math.min(...ys) < bottom && Math.max(...ys) > top) m = Math.max(m, right(k.ci))
    }
    // Written only when it changes: --track sits on <main>, and any write there restyles every row.
    if (mainRef.current.style.getPropertyValue('--track') !== m + 34 + 'px') mainRef.current.style.setProperty('--track', m + 34 + 'px')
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
  const dateAt = y => { const r = desc[near(y)]; return r.oggi ? TODAY : r.date }
  const down = (e, ci) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    const y = e.clientY - svgBox().top
    dr.current = { ci, y0: y, y1: y, sy: y, moved: false }
    setDrawing(true)
  }
  const move = e => {
    const d = dr.current
    if (!d) return
    d.y1 = e.clientY - svgBox().top
    d.moved ||= Math.abs(d.y1 - d.y0) > 6
  }
  const up = () => {
    const d = dr.current
    if (!d) return
    dr.current = null
    setDrawing(false)
    const c = cols[d.ci]
    if (d.moved) {
      const to = dateAt(Math.min(d.y0, d.y1))
      edit({ name: '', line: c.id, from: dateAt(Math.max(d.y0, d.y1)), to: to >= TODAY ? null : to })
    } else if (home) go(pathTo(c.id), { ...center(), x: svgBox().left + X(d.ci) })
  }
  // The period being made: while dragging it follows the pointer; once released it stays, from its dates, until saved.
  const ghost = (() => {
    const d = dr.current
    if (d?.moved) {
      const lo = Math.max(d.y0, d.sy), hi = Math.min(d.y0, d.sy)
      return { ci: d.ci, c: cols[d.ci], bot: lo, top: hi, a: dateAt(lo), b: dateAt(hi) }
    }
    if (!draft || draft.id || !draft.from) return null
    const ci = cols.findIndex(c => c.id === draft.line)
    if (ci < 0 && !(draft.line === node.id && !home)) return null
    const b = draft.to ?? TODAY
    return { ci, c: byId[draft.line], bot: yAt(draft.from), top: Math.min(yAt(b), yAt(draft.from) - 20), a: draft.from, b }
  })()
  const gx = ghost && (ghost.ci < 0 ? TR : X(ghost.ci))
  // A line swelling between two heights: wide in the middle, flowing back into the line at both ends.
  const swell = (x, top, bot, w = 18, r = 14) => {
    const a = x - w / 2, b = x + w / 2, l = x - LW / 2, m = x + LW / 2
    return `M${l} ${top - r} C${l} ${top - r / 3} ${a} ${top - r / 2} ${a} ${top + 4} L${a} ${bot - 4} C${a} ${bot + r / 2} ${l} ${bot + r / 3} ${l} ${bot + r}`
      + ` L${m} ${bot + r} C${m} ${bot + r / 3} ${b} ${bot + r / 2} ${b} ${bot - 4} L${b} ${top + 4} C${b} ${top - r / 2} ${m} ${top - r / 3} ${m} ${top - r} Z`
  }

  // A period grows out of its line: the line's edge bends out (a fillet, like a branch leaving) into the period's
  // top and bottom borders, which run out to its lane and close with small corners. Its name rides the outer side.
  // An outer lane passes behind the inner ones, so overlapping periods read as layers, never as a tangle.
  // A period's span on screen: its dates, kept within its line's own ends. Shape and name share it.
  const extOf = ci => {
    const ys = [...(tracks[ci]?.solid ?? []), ...(tracks[ci]?.dash ?? [])].map(q => q.y)
    return ys.length ? [Math.min(...ys), Math.max(...ys)] : [-Infinity, Infinity]
  }
  const boxOf = (p, ext) => {
    const bot = Math.min(yAt(p.from), ext[1])
    return { bot, top: Math.min(Math.max(yAt(p.to ?? TODAY), ext[0]), bot - 28) }
  }
  const Period = ({ p, x, ext = [-Infinity, Infinity] }) => {
    const { top, bot } = boxOf(p, ext)
    const L = x + LW / 2, R = x + PG + p.lane * P + PW, r = 4
    // The fillet grows out of the line: where the line ends, there is nothing above (or below) to grow from.
    const ft = Math.max(0, Math.min(9, top - ext[0])), fb = Math.max(0, Math.min(9, ext[1] - bot))
    const edge = `M${L} ${top - ft} Q${L} ${top} ${L + Math.max(ft, r)} ${top} H${R - r} Q${R} ${top} ${R} ${top + r} V${bot - r} Q${R} ${bot} ${R - r} ${bot} H${L + Math.max(fb, r)} Q${L} ${bot} ${L} ${bot + fb}`
    return (
      <g className={`period${p.id === lit ? ' lit' : ''}`} style={{ '--l': p.color }}
        onClick={() => (p.seed ? go(pathTo(p.id).slice(0, -1), center()) : edit(p))}>
        <title>{`${p.name}, ${span(p.from, p.to ?? HORIZON)}`}</title>
        <path className="fill" d={edge + ' Z'} />
        <path className="edge" d={edge} />
      </g>
    )
  }
  // Every period with its line's x, for the names that ride the screen.
  const named = [...per.flatMap((ps, ci) => ps.map(p => ({ p, x: X(ci), ext: extOf(ci) }))), ...own.map(p => ({ p, x: TR }))]
  // A period's name stays on screen while its period is: just under the top, within the period.
  const PLabel = ({ p, x, vt, ext = [-Infinity, Infinity] }) => {
    const { top, bot } = boxOf(p, ext), room = bot - top - 20
    const name = p.name.length * 6.6 > room ? p.name.slice(0, Math.max(0, Math.floor(room / 6.6) - 1)) + '…' : p.name
    const len = name.length * 6.6
    const y = Math.max(top + 10 + len, Math.min(bot - 10, vt + 60 + len))
    return <text className="plabel" style={{ '--l': p.color }} transform={`translate(${x + PG + p.lane * P + PW / 2} ${y}) rotate(-90)`}>{name}</text>
  }

  // The lines a row's bar crosses without being part of the event: they pass over it, with air around, no stop.
  const foreign = (r, i) => {
    if (r.oggi || r.stations.length < 2) return []
    const sx = r.stations.map(s => X(s.ci, i)), a = Math.min(...sx), b = Math.max(...sx)
    return cols.flatMap((c, ci) => (spans[ci].from && alive(ci, r.date) && !r.stations.some(s => s.ci === ci) && X(ci, i) > a && X(ci, i) < b ? [{ ci, c, x: X(ci, i), y: yOf(i), i }] : []))
  }
  const crossers = desc.flatMap(foreign)
  // A bar shared by its lines: each colour from its line to halfway to the next. Alive, the borders between
  // colours sway a little, one way then the other (--j breathes between -1 and 1).
  const share = (ms, a, b, h) => {
    ms = [...ms].sort((p, q) => p.x - q.x)
    const sway = k => (k > 0 && k < ms.length ? `calc(var(--j) * ${k % 2 ? 6 : -6}px)` : '0px')
    return ms.map((m, k) => {
      const last = k === ms.length - 1, l = k ? (ms[k - 1].x + m.x) / 2 : a, r = last ? b : (m.x + ms[k + 1].x) / 2
      const rr = !k && last ? `${h}px` : !k ? `${h}px 0 0 ${h}px` : last ? `0 ${h}px ${h}px 0` : '0'
      return { k, ...m, l, r, rr, clip: `inset(0 calc(${b - r}px - ${sway(k + 1)}) 0 calc(${l - a}px + ${sway(k)}) round ${rr})` }
    })
  }
  const stops = desc.map((r, i) => {
            const y = yOf(i)
            if (r.oggi) {
              const a = Math.min(...nx) - 13, b = Math.max(...nx) + 13
              return <rect key="oggi" className="now" x={a} y={y - 13} width={b - a} height="26" rx="13" />
            }
            const sx = r.stations.map(s => X(s.ci, i))
            const cls = `stop${r.future ? ' future' : ''}${mindOf(r) ? ' mind' : ''}${at === i ? ' on' : ''}`
            const st = { '--l': r.stations[0].col.color }
            // An event on several paths: its stops ringed, joined by a link in their colours. A line not in it
            // that runs between them passes over the link (see crossing).
            if (r.stations.length > 1) return (
              <g key={i} className="bar" style={{ animationDelay: `${-((i * 0.77) % 3)}s` }}>
                {share(r.stations.map(s => ({ x: X(s.ci, i), color: s.col.color })), Math.min(...sx), Math.max(...sx), 4)
                  .map(g => <rect key={g.k} className="seg" style={{ fill: g.color, clipPath: g.clip }} x={Math.min(...sx)} y={y - 4} width={Math.max(...sx) - Math.min(...sx)} height="8" />)}
                {r.stations.map(s => <circle key={s.ci} className={cls} style={{ '--l': s.col.color }} cx={X(s.ci, i)} cy={y} r="12" />)}
              </g>
            )
            return <circle key={i} className={cls} style={st} cx={sx[0]} cy={y} r={score(r.top) >= 4 ? 13 : 10} />
          })
  // What a line's name can melt into as it slides along: its stops, the interchanges and Oggi crossing it.
  const shapes = desc.flatMap((r, i) => {
    const y = yOf(i)
    if (r.oggi) return [{ i, a: Math.min(...nx) - 13, b: Math.max(...nx) + 13, y, h: 13, now: true }]
    const sx = r.stations.map(s => X(s.ci, i)), fx = foreign(r, i).map(f => f.x)
    if (sx.length > 1) return [{ i, a: Math.min(...sx), b: Math.max(...sx), y, h: 4, link: true, foreign: fx }, ...sx.map(x => ({ i, a: x, b: x, y, r: 14.5 }))]
    return [{ i, a: sx[0], b: sx[0], y, r: (score(r.top) >= 4 ? 13 : 10) + 2.5 }]
  })
  // Each line's name: a solid pill on the line, riding down with the screen within its straight run.
  const chips = trunk ? tracks.flatMap(k => (k ? k.runs.map((r, n) => ({
    key: k.c.id + n, id: k.c.id, name: k.c.name, color: k.c.color, on: k.on, x: r.x, top: r.top, bot: r.bot, h: k.c.name.length * 7.4 + 26,
  })).filter(c => c.bot - c.top >= c.h + 60) : [])) : []
  // The stops a pill is touching right now: each fills with its colour. (Links are in their colours already.)
  const floods = vt => {
    const hits = new Map()
    for (const c of chips) {
      const y = chipY(c, vt)
      for (const s of nearChip(c, y, shapes))
        if (!s.now && (s.r ? Math.abs(s.y - Math.max(y, Math.min(y + c.h, s.y))) < s.r - 2 : s.y + s.h > y && s.y - s.h < y + c.h))
          hits.set(s, [...(hits.get(s) ?? []), c])
    }
    // One flood per stop, even when two shapes sit on the same stop.
    const seen = new Set()
    return [...hits].filter(([s]) => s.r).map(([s, cs]) => ({ key: `${s.i}c${s.a}`, c: cs[0], s })).filter(f => !seen.has(f.key) && seen.add(f.key))
  }
  // The bars a pill of theirs is touching right now: they take a jolt.
  const zapped = vt => new Set(chips.flatMap(c => {
    const y = chipY(c, vt)
    return nearChip(c, y, shapes).filter(s => s.link && s.y + 4 > y && s.y - 4 < y + c.h).map(s => s.i)
  }))
  const crossing = vt => crossers.map(f => {
    const push = chips.some(c => Math.abs(c.x - f.x) < 1 && f.y + 4 > chipY(c, vt) && f.y - 4 < chipY(c, vt) + c.h)
    return (
      <g key={f.i + '-' + f.ci} className={`cross${push ? ' push' : ''}`} style={{ '--l': f.c.color }}>
        <path className="air" d={`M${f.x} ${f.y - 9} V${f.y + 9}`} />
        <path className="thru" d={`M${f.x} ${f.y - 10} V${f.y + 10}`} />
      </g>
    )
  })
  const chipY = (c, vt) => Math.max(c.top + 30, Math.min(c.bot - 30 - c.h, vt + 40))

  return (
    <main ref={mainRef} className={`home lv${cfg.empty ? ' t-' + cfg.empty : ''}${pinching ? ' pinching' : ''}${ghost ? ' drafting' : ''}`} style={{ '--row': H + 'px' }}>
      <Ghost text={home ? 'home' : node.name} />
      <div className="wrap" ref={wrap}>
        {monthLane(cfg) && <b ref={floatRef} className="mon float" aria-hidden="true" hidden />}
        <svg className={`tracks${ghost ? ' focus' : ''}`} width={width} height={height} aria-hidden="true" onPointerMove={move} onPointerUp={up}>
          <defs>
            <filter id="melt" x="-100%" y="-30%" width="300%" height="160%" colorInterpolationFilters="sRGB">
              <feGaussianBlur stdDeviation="5" />
              <feColorMatrix values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 22 -9" />
            </filter>
            {/* Air around the lines, only for what passes under them: the calendar rules behind still touch the line. */}
            <mask id="underpass" maskUnits="userSpaceOnUse" x={-9999} y={-9999} width={99999} height={99999}>
              <rect x={-9999} y={-9999} width={99999} height={99999} fill="#fff" />
              {tracks.map(k => k?.solid && <path key={k.c.id} d={toD(k.solid)} fill="none" stroke="#000" strokeWidth={LW + 8} />)}
            </mask>
          </defs>
          {/* Links to the trunk pass under the lines, like an underpass; the trunk lies over them. */}
          <g mask="url(#underpass)">{joints.map(j => (
            <g key={j.k.c.id + j.dir} className={j.k.on ? 'lit' : ''} style={{ '--l': j.k.c.color }}>
              <path d={jointD(j)} className="track" strokeWidth={LW} />
            </g>
          ))}</g>
          {tracks.map(k => k && (
            <g key={k.c.id} className={k.on ? 'lit' : ''} style={{ '--l': k.c.color }}>
              {k.solid && <path d={toD(k.solid)} className="track" strokeWidth={LW} />}
              {k.dash && <path d={toD(k.dash)} className="track future" strokeWidth={LW} />}
              <path d={toD([...(k.solid ?? []), ...(k.dash ?? [])])} className="hit" onPointerDown={e => down(e, k.ci)} />
            </g>
          ))}
          {termini.map(j => (
            <path key={j.k.c.id + j.dir} d={`M${j.p.x - 9} ${j.p.y} L${j.p.x + 9} ${j.p.y}`} className={`track${j.k.on ? ' lit' : ''}`}
              style={{ '--l': j.k.c.color }} strokeWidth={LW} strokeLinecap="round" />
          ))}
          {trunk && !home && <line x1={TR} x2={TR} y1={0} y2={height} className="trunk" />}
          {per.flatMap((ps, ci) => [...ps].sort((a, b) => b.lane - a.lane).map(p => <Period key={p.id} p={p} x={X(ci)} ext={extOf(ci)} />))}
          {[...own].sort((a, b) => b.lane - a.lane).map(p => <Period key={p.id} p={p} x={TR} />)}
          {ghost && (
            <g className="draft lit" style={{ '--l': ghost.c.color }}>
              <path d={swell(gx, ghost.top, ghost.bot)} />
              <text x={gx + 18} y={ghost.top}>{ghost.b >= TODAY ? 'today' : long(ghost.b)}</text>
              <text x={gx + 18} y={ghost.bot}>{long(ghost.a)}</text>
            </g>
          )}
          <Scroll box={svgBox}>{vt => <>
            {named.map(({ p, x, ext }) => <PLabel key={p.id} p={p} x={x} vt={vt} ext={ext} />)}
            {/* The next level, showing through as the room opens: first its day ticks, then its stops, faint. */}
            {next?.ticks.length > 0 && p > 0.2 && (
              <path className="pre-ticks" style={{ opacity: Math.min(1, (p - 0.2) / 0.4) }}
                d={next.ticks.map(mapY).filter(y => y > vt - 20 && y < vt + innerHeight + 20).map(y => `M-6 ${y.toFixed(1)}h6`).join('')} />
            )}
            {next && p > 0.4 && (
              <g className="incoming" style={{ opacity: Math.min(1, (p - 0.4) / 0.2) * 0.25 }}>
                {next.incoming.map(({ r, y }) => {
                  const yy = mapY(y)
                  return yy > vt - 40 && yy < vt + innerHeight + 40 && r.stations.map(st => <circle key={r.top.id + st.ci} cx={X(st.ci)} cy={yy} r="10" style={{ '--l': st.col.color }} />)
                })}
              </g>
            )}
            {stops}
            {crossing(vt)}
            {chips.map(c => <ChipBody key={c.key} c={c} y={chipY(c, vt)} shapes={shapes} />)}
            {/* The pills stay on top: what they meet is drawn again over the melt, with every pill cut out of it. */}
            <mask id="chipmask" maskUnits="userSpaceOnUse" x={-9999} y={-9999} width={99999} height={99999}>
              <rect x={-9999} y={-9999} width={99999} height={99999} fill="#fff" />
              {chips.map(c => <rect key={c.key} x={c.x - 16} y={chipY(c, vt)} width={32} height={c.h} rx={16} fill="#000" />)}
            </mask>
            <g mask="url(#chipmask)">
              {[...new Set(chips.flatMap(c => nearChip(c, chipY(c, vt), shapes).map(s => s.i)))].map(i => (
                <g key={i} className={zapped(vt).has(i) ? 'zap' : undefined}>{stops[i]}</g>
              ))}
              {floods(vt).map(({ key, c, s }) => <circle key={key} className="flood" style={{ '--l': c.color }} cx={c.x} cy={s.y} r={s.r} />)}
              {crossing(vt)}
            </g>
            {chips.map(c => (
              <g key={c.key} className={`chip${c.on ? ' lit' : ''}`} style={{ '--l': c.color }}
                transform={`translate(${c.x} ${chipY(c, vt) + c.h / 2})`}
                onMouseEnter={() => setLit(c.id)} onMouseLeave={() => setLit(null)}
                onClick={home ? () => go(pathTo(c.id), { ...center(), x: svgBox().left + c.x }) : undefined}>
                <rect x={-11} y={-c.h / 2} width={22} height={c.h} rx={11} />
                <text transform="rotate(-90)">{c.name}</text>
              </g>
            ))}
          </>}</Scroll>
        </svg>

        {/* The open event's own stop stays in colour, over the greyed lines. */}
        {pin != null && stops[pin] && <svg className="tracks lift" width={width} height={height} aria-hidden="true">{stops[pin]}</svg>}
        {/* The rows don't change with zoom (their height comes from --row), so a pinch or a line's slide
            redraws only the tracks above, not every row. */}
        {useMemo(() => { let lastYear = null; return (<ol className="line">
          {desc.flatMap((r, i) => {
            const style = { ...unfold(i, ai), '--off': off(i) + 'px' }
            const short = monthLane(cfg)
            // The ruler at the row's top: the strongest unit that turns since the row above (or the empty day above).
            // After a fold the units compare across all of it, so the month you land in is still named.
            const newer = i && (space[i - 1] && !space[i - 1].fold ? dayS(dayN(r.end) + 1) : desc[i - 1].date)
            // Days are marked at their middle, never at a row's top.
            const u0 = i && !r.oggi ? turn(cfg, newer, r.end) : null, u = u0 === 'day' ? null : u0
            const lane = short && r.end !== HORIZON && (i === 0 || u === 'month' || u === 'year') && !r.oggi
            const tick = u && <i key="t" className={`tick ${u}`} aria-hidden="true" />
            // A week is named beside its Monday: W48 23.
            const wk = D => (cfg.empty !== 'text' && (cfg.dividers === 'day' || cfg.dividers === 'week') && weekOf(D) ? <small className="wk">{weekOf(D)}</small> : null)
            const mon = lane && <b key="m" className="mon" aria-hidden="true">{MON[+r.end.slice(5, 7) - 1]}</b>
            const g = space[i]
            const room = g && (
              <li key={'g' + (r.oggi ? 'oggi' : r.top.id)} className="gap" data-k={i} aria-hidden="true" style={{ height: g.h, '--off': off(i + 1) + 'px' }}>
                {/* Days too close to tell apart are left out; the weeks and months still mark the run. */}
                {cfg.dividers === 'day' && !g.fold && g.p >= 4 && <i className="days" style={{ top: 0, height: g.h, '--step': g.p + 'px' }} />}
                {g.marks.map(m => <i key={m.y} className={`tick ${m.u}`} style={{ top: m.y }}>{m.week && cfg.empty === 'compressed' && m.y >= 14 && <small>{m.week}</small>}</i>)}
                {/* On the calendar every day writes its number; a long empty stretch is one line that says how long. */}
                {cfg.empty === 'calendar' && (g.fold
                  ? <span className="cday fold">{since(dayS(g.A), dayS(g.A - g.n - 1))} with no events</span>
                  : Array.from({ length: g.n }, (_, k) => <span key={k} className="cday" style={{ top: k * CAL }}>{wk(g.A - k - 1)}{+dayS(g.A - k - 1).slice(8)}</span>))}
                {short && g.marks.filter(m => m.label).map(m => <b key={'m' + m.y} className="mon" style={{ top: m.y + 4 }}>{m.label}</b>)}
              </li>
            )
            if (r.oggi) return [(
              <li key="oggi" className="item oggi" data-k={i} data-id="oggi" data-date={TODAY} data-end={TODAY} style={style}>
                <span className="when">{cfg.empty === 'calendar' && <>{wk(dayN(TODAY))}{+TODAY.slice(8)}</>}</span>
                <span />
                <span className="pips" />
                <span className="name">Today <small>{long(TODAY)}</small></span>
              </li>
            ), room]
            const y = r.end.slice(0, 4), newYear = y !== lastYear && r.end !== HORIZON
            lastYear = y
            const grouped = r.stations.find(s => s.col.kids.length)
            const lines = r.stations.length > 1 ? r.stations.map(s => s.col) : grouped ? branches(grouped).map(b => b.line) : [r.stations[0].col]
            const b = desc[i + 1]
            // A second event on the day of the row above gives no date again: one day, one number.
            const sameDay = i && !desc[i - 1].oggi && desc[i - 1].date === r.end && r.date === r.end && !(r.events.length === 1 && r.top.end)
            const ago = (cfg.elapsed || cfg.empty === 'text') && b && !b.oggi && r.date !== HORIZON ? since(r.date, b.end) : null
            return [(
              <li key={r.top.id} data-i={i} data-k={i} data-id={r.top.id} data-date={r.date} data-end={r.end} style={style}
                className={`item${r.future ? ' future' : ''}${mindOf(r) ? ' mind' : ''}${score(r.top) >= 4 ? ' big' : ''}${pin === i ? ' pinned' : ''}${at === i ? ' open' : ''}`}>
                {tick}{mon}
                {cfg.dividers === 'day' && (cfg.empty === 'calendar' || cfg.empty === 'compressed') && !sameDay && r.end !== HORIZON && <i className="tick day mid" aria-hidden="true" />}
                <span className="when">{newYear && <b>{y}</b>}{!sameDay && wk(dayN(r.end))}{!sameDay && span(r.date, r.events.length === 1 && r.top.end ? r.top.end : r.end, short)}</span>
                {ago && <small className="since" title="Since the event before">{ago}</small>}
                <span />
                <Pips lines={lines} lit={setLit} go={(r, a) => r.join('/') !== route.join('/') && go(r, a)} />
                {pin === i ? (
                  // Open, the title is a field: type to rename the event.
                  <span className="name editing">
                    <input className="title-edit" autoFocus value={r.top.title} aria-label="Event title"
                      onChange={e => editEvent(r.top.id, { title: e.target.value })}
                      onKeyDown={e => e.key === 'Enter' && e.target.blur()} />
                  </span>
                ) : (
                  <button className="name" onClick={() => { pinned.current = r.top.id; setHeld({ id: r.top.id, lines: r.top.lines }); setPin(i) }}
                    onMouseEnter={() => enter(i)} onMouseLeave={leave}
                    aria-label={`${span(r.date, r.end)} ${y}, ${r.top.title}, ${eventi(r.events.length)}`} title={r.top.title}>
                    <span className="title">{r.top.title}</span>
                    <Hint lines={lines} n={count(r)} />
                  </button>
                )}
                {(pin === i || (shut.current === i && hover !== i && gaps[i] > 1)) && (
                  <div className="inset" style={{ '--h': `${gaps[i] ?? 0}px` }}>
                    <Inset r={r} innerRef={insetRef} hides={hidesOf(r.top)} prefs={prefs} setPrefs={setPrefs} editEvent={editEvent} nb={nb} enter={id => go(pathTo(id), center())} />
                  </div>
                )}
              </li>
            ), room]
          })}
        </ol>) }, [desc, ai, pin, at, hover, gaps, prefs, route, cols, detail, nb, editEvent, go, space, cfg])}
      </div>
      {cfg.dividers && cfg.empty !== 'text' && (
        <p className="ruler-key" aria-hidden="true">
          {cfg.dividers === 'day' && (cfg.empty === 'calendar' || cfg.empty === 'compressed') && <span><i className="empty" />day</span>}
          {UNITS.slice(Math.max(1, UNITS.indexOf(cfg.dividers))).map(u => <span key={u}><i className={u} />new {u}</span>)}
        </p>
      )}
      <p className="level" aria-live="polite">{LEVELS.map((l, k) => <span key={l} aria-current={k === detail || undefined}>{l}</span>)}</p>
    </main>
  )
}

// The screen's top, in the lines' own space, kept current while scrolling; only what rides with it redraws.
function Scroll({ box, children }) {
  const [vt, setVt] = useState(0)
  // After the refs are in place (a layout effect here would run before the parent's).
  useEffect(() => {
    // ponytail: the lines may be gone (hot reload, leaving the page); then there is nothing to follow.
    const on = () => { try { setVt(-box().top) } catch { /* no lines */ } }
    on()
    addEventListener('scroll', on, { passive: true })
    addEventListener('resize', on)
    return () => { removeEventListener('scroll', on); removeEventListener('resize', on) }
  }, [])
  return children(vt)
}

// A name's pill, melted (a goo filter on a small group) into its line and into whatever it meets nearby:
// as it slides, it flows into a stop or an interchange (only the piece of it close by) and back out of it.
// A line passing over a bar it is not part of never melts into it.
const nearChip = (c, y, shapes) => shapes.filter(s => s.a - 1 <= c.x && c.x <= s.b + 1 && s.y > y - 40 && s.y < y + c.h + 40 && !s.foreign?.some(x => Math.abs(x - c.x) < 1))
function ChipBody({ c, y, shapes }) {
  const a = Math.max(c.top, y - 40), b = Math.min(c.bot, y + c.h + 40)
  return (
    <g className={`chipbody${c.on ? ' lit' : ''}`} filter="url(#melt)" style={{ '--l': c.color }}>
      <rect x={c.x - LW / 2} y={a} width={LW} height={Math.max(0, b - a)} />
      <rect x={c.x - 11} y={y} width={22} height={c.h} rx={11} />
      {nearChip(c, y, shapes).map((s, k) => (s.r ? <circle key={k} cx={c.x} cy={s.y} r={s.r} />
        : <rect key={k} x={Math.max(s.a, c.x - 24)} y={s.y - s.h} width={Math.min(s.b, c.x + 24) - Math.max(s.a, c.x - 24)} height={s.h * 2} rx={s.h} />))}
    </g>
  )
}

// A period: drawn on a line or added with +. Name, path, from, to (empty: still going). It comes out of the +,
// in its path's colour, and the line shows it as you edit.
function PeriodForm({ p, set: put, save, remove, close }) {
  const set = (k, x) => put(o => ({ ...o, [k]: x }))
  const l = byId[p.line]
  return (
    <form className="pform" style={{ '--l': l?.color ?? 'var(--enamel)' }}
      onSubmit={e => { e.preventDefault(); save(p.to && p.to < p.from ? { ...p, from: p.to, to: p.from } : p) }}
      onKeyDown={e => e.key === 'Escape' && close()}>
      <p>{p.id ? 'Period' : 'New period'}{l && <i>{l.emoji} {l.name}</i>}</p>
      {p.from && <strong className="dates">{long(p.from)} → {p.to ? long(p.to) : 'ongoing'}</strong>}
      <input autoFocus required placeholder="Name" value={p.name} onChange={e => set('name', e.target.value)} aria-label="Name" />
      <select required value={p.line ?? ''} onChange={e => set('line', e.target.value)} aria-label="Path">
        <option value="" disabled>Path</option>
        {LINES.filter(l => l.depth > 0).map(l => <option key={l.id} value={l.id}>{'\u2003'.repeat(l.depth - 1) + l.name}</option>)}
      </select>
      <label>From <input type="date" required value={p.from} onChange={e => set('from', e.target.value)} /></label>
      <label>To <input type="date" value={p.to ?? ''} onChange={e => set('to', e.target.value || null)} /></label>
      <div>
        {p.id && <button type="button" className="del" onClick={() => remove(p.id)}>Delete</button>}
        <button type="button" onClick={close}>Cancel</button>
        <button className="ok">Save</button>
      </div>
    </form>
  )
}
