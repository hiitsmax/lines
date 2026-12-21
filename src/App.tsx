import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { WheelGestures } from 'wheel-gestures'
import { calm, uid } from './lib/util.ts'
import { byId, EVENTS, HORIZON, LINES, pathTo, setEvents, setPaths, TODAY } from './model.ts'
import { NoteBoard, Toast, useNotes, type Ref } from './notes.tsx'
import { Manifesto } from './pages/Manifesto.tsx'
import { BOOT, FIRST, ORDER, PAGES, pageNames } from './pages/pages.ts'
import { Page, PAN, rec, REC, RecBadge, setPanVar } from './pages/pan.tsx'
import { paging, type Pager } from './paging.ts'
import { levelNow, slotsOf } from './settings/prefs.ts'
import { Settings, SettingsPage } from './settings/Settings.tsx'
import { swipe } from './swipe.ts'
import { read, reader, write } from './storage.ts'
import { center, shot, type Anchor } from './timeline/anchor.ts'
import { LineView } from './timeline/LineView.tsx'
import { AppBar } from './timeline/parts.tsx'
import { PeriodForm } from './timeline/PeriodForm.tsx'
import type { LifeEvent, PathsCfg, Period, PeriodDraft, Prefs } from './types.ts'

export default function App() {
  // The owner's paths (edited in the settings) over the curated ones; a path that is gone sends you home.
  const [paths, setPathsCfg] = useState<PathsCfg>(() => read('paths', {}))
  const editPaths = (f: (c: PathsCfg) => PathsCfg) => setPathsCfg(c => {
    const n = f(c)
    write('paths', n)
    setPaths(n)
    return n
  })
  // The owner's edits to single events, made in their insert, over the curated ones.
  const [evEdit, setEvEdit] = useState<Record<string, Partial<LifeEvent>>>(() => read('events', {}))
  const editEvent = (id: string, v: Partial<LifeEvent>) => setEvEdit(c => {
    const n = { ...c, [id]: { ...c[id], ...v } }
    write('events', n)
    setEvents(n)
    return n
  })
  const ver = useMemo(() => ({}), [paths, evEdit])
  const [rawRoute, setRoute] = useState(BOOT.route)
  const route = rawRoute.every(id => byId[id]) ? rawRoute : ['vita']
  const [prefs, setPrefs] = useState<Prefs>(() => read('prefs', { kinds: { 3: 1, 2: 2, 1: 3 }, over: {} }))
  useEffect(() => write('prefs', prefs), [prefs])
  // Detail per place: it opens at the level set for this hour of this day (a path at least at Main things).
  const [details, setDetails] = useState<Record<string, number>>({})
  const here = route.join('/')
  const start = levelNow(slotsOf(prefs))
  const detail = details[here] ?? BOOT.level ?? (route.length === 1 ? start : Math.max(1, start))
  const setDetail = (d: number) => setDetails(m => ({ ...m, [here]: d }))
  const [mine, setMine] = useState<Period[]>(() => read('periods', []))
  useEffect(() => write('periods', mine), [mine])
  const [editing, setEditing] = useState<PeriodDraft | null>(null)
  const [side, setSide] = useState(BOOT.side)
  const sideRef = useRef(BOOT.side)
  // Where you are, for the browser's history: the path, the page, the settings.
  const now_ = useRef({} as { route: string[]; side: number })
  now_.current = { route: rawRoute, side: sideRef.current }
  const here_ = useRef(() => ({ ...now_.current }))
  const push = (patch: Partial<{ route: string[]; side: number }>) => {
    const s = { ...now_.current, side: sideRef.current, ...patch }
    history.pushState(s, '', '#' + [...s.route.slice(1), pageNames()[s.side - FIRST]].filter(Boolean).join('/'))
    now_.current = s
  }
  const [font, setFont] = useState(() => read<string>('font') || 'inter')
  // Layout effect, before the titles are measured below.
  useLayoutEffect(() => {
    document.documentElement.dataset.font = font
    write('font', font)
  }, [font])

  // The big titles form one strip: each starts one space after the previous one ends, measured,
  // so no font or name can make them touch. Settled on a page, its title sits at the left edge.
  useLayoutEffect(() => {
    // Set on the titles themselves, not on <html>: a change on the root restyles every element of the page.
    const set = (k: string, v: string) => { for (const e of document.querySelectorAll<HTMLElement>('main.home .ghost, .page-ghost')) e.style.setProperty(k, v) }
    const place = () => {
      const g = [document.querySelector('main .ghost'), ...document.querySelectorAll('.page-ghost:not(.left)')] as HTMLElement[]
      if (g.some(e => !e)) return
      const gap = parseFloat(getComputedStyle(g[0]).fontSize) * 0.3
      let x = 0
      g.forEach((e, i) => {
        if (i) set(`--x${i}`, x + 'px')
        x += e.offsetWidth + gap
      })
      // Left of the line: the settings' title, then the manifesto's further out.
      const l = document.querySelector<HTMLElement>('.page-ghost.left.s'), m = document.querySelector<HTMLElement>('.page-ghost.left.m')
      if (l) set('--xs', l.offsetWidth + gap + 'px')
      if (l && m) set('--xm', l.offsetWidth + m.offsetWidth + 2 * gap + 'px')
    }
    place()
    // A face loads only once it is used: measure again when it arrives.
    document.fonts.addEventListener('loadingdone', place)
    addEventListener('resize', place)
    return () => { removeEventListener('resize', place); document.fonts.removeEventListener('loadingdone', place) }
  }, [route, font])

  // Pages side by side, like a panorama: the whole screen follows the fingers, then settles on a page.
  // --pan runs -2 (manifesto) → 0 (line) → 1 (notes).
  // CSS moves content, titles (slower) and chrome from --pan.
  const anim = useRef(0), sideT = useRef(0)
  const panNow = () => PAN
  // Something that moves and has just been drawn (a new title, say) starts where the others are.
  useLayoutEffect(() => {
    setPanVar(BOOT.side)
    document.documentElement.classList.toggle('panned', BOOT.side !== 0)
  }, [])
  useLayoutEffect(() => setPanVar(PAN))
  useLayoutEffect(() => { document.querySelector<HTMLElement>('main.home .ghost')?.style.setProperty('--top', String(Math.max(0, 1 - scrollY / 200))) })
  // Release glides on a spring that starts at the fingers' speed: no pause, no jump, no overshoot.
  // Landing is the same motion as the swipe: it starts at the speed the pages already have and only slows
  // down into the page, never a second push.
  const settle = (to: number, v = 0, silent?: boolean) => {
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
    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / 1000 / T)
      setPanVar(x0 + d * (1 - (1 - p) * (1 - p)))
      if (p < 1) anim.current = requestAnimationFrame(tick)
    }
    anim.current = requestAnimationFrame(tick)
  }
  useEffect(() => {
    const html = document.documentElement
    // Swipes: wheel-gestures tells the fingers from the OS momentum; paging.ts turns that into pages.
    const wg = WheelGestures({ preventWheelAction: 'x', reverseSign: false })
    wg.observe(html)
    const pager: Pager = {
      panNow, settle, rec, side: () => sideRef.current, width: () => innerWidth, first: FIRST, last: PAGES - 1,
      stop: () => cancelAnimationFrame(anim.current),
      setPan: p => { setPanVar(p); html.classList.toggle('panned', Math.abs(p) > 0.01) },
    }
    wg.on('wheel', paging(pager))
    // On a touch screen, one finger sideways.
    const unswipe = swipe(pager)
    const raw = (e: WheelEvent) => rec('wheel', { dx: e.deltaX, dy: e.deltaY, mode: e.deltaMode, ctrl: e.ctrlKey, ts: +e.timeStamp.toFixed(1) })
    if (REC) addEventListener('wheel', raw, { capture: true, passive: true })
    const key = (e: KeyboardEvent) => {
      if ((e.target as Element).closest?.('input, select, textarea, [contenteditable], dialog')) return
      if (e.key === 'ArrowRight') settle(Math.min(PAGES - 1, sideRef.current + 1))
      if (e.key === 'ArrowLeft') settle(Math.max(FIRST, sideRef.current - 1))
      if (e.key === 'Escape' && sideRef.current < 0) settle(0)
    }
    addEventListener('keydown', key)
    return () => { wg.disconnect(); unswipe(); removeEventListener('wheel', raw, { capture: true }); removeEventListener('keydown', key) }
  }, [])
  // A page's title reads white at the page's top and sinks into the ground as the page scrolls, over its first
  // 200 px: --top on the title, 1 → 0 (styles.css). The line scrolls the window; the other pages scroll themselves.
  useEffect(() => {
    const top = (y: number) => String(Math.max(0, 1 - y / 200))
    const on = (e?: Event) => {
      const t = e?.target
      if (t instanceof HTMLElement && t.classList.contains('page')) (t.previousElementSibling as HTMLElement | null)?.style.setProperty('--top', top(t.scrollTop))
      else document.querySelector<HTMLElement>('main.home .ghost')?.style.setProperty('--top', top(scrollY))
    }
    on()
    addEventListener('scroll', on, { capture: true, passive: true })
    return () => removeEventListener('scroll', on, { capture: true })
  }, [])
  const anchor = useRef<Anchor | null>(null)
  const pickRef = useRef<(d: number) => void>(() => {})
  // Where another page puts its controls in the app bar: its action in the middle, the rest on the right.
  const [act, setAct] = useState<HTMLElement | null>(null)
  const [end, setEnd] = useState<HTMLElement | null>(null)
  const notes = useNotes()
  // What a note can point at: paths, your periods, events. A chip opens its path.
  const refs = useMemo((): Ref[] => [
    ...LINES.filter(l => l.id !== 'vita').map(l => ({ ref: 'p:' + l.id, name: l.name, emoji: l.emoji, color: l.color, kind: 'Path' })),
    ...mine.map(p => ({ ref: 'd:' + p.id, name: p.name, emoji: byId[p.line]?.emoji, color: byId[p.line]?.color, kind: 'Period' })),
    ...[...EVENTS].sort((a, b) => b.date.localeCompare(a.date)).map(e => ({ ref: 'e:' + e.id, name: e.title, emoji: byId[e.lines[0]]?.emoji, color: byId[e.lines[0]]?.color, kind: 'Event', date: e.date === HORIZON ? '' : e.date })),
  ], [ver, mine])
  // ponytail: an event chip opens its first path, not the event itself; pin it there if that is missed.
  const openRef = (r: string) => {
    const id = r.slice(2)
    const line = r[0] === 'p' ? id : r[0] === 'd' ? mine.find(p => p.id === id)?.line : EVENTS.find(e => String(e.id) === id)?.lines[0]
    if (!byId[line!]) return
    go(pathTo(line!).slice(0, 2))
    settle(0)
  }
  const nb = { api: notes, refs, onRef: openRef }
  const go = (next: string[], a?: Anchor | null, silent?: boolean) => {
    if (!silent && next.join('/') !== route.join('/')) push({ route: next })
    shot()
    anchor.current = a ?? null
    setRoute(next)
  }
  useEffect(() => {
    history.replaceState(here_.current(), '')
    const pop = (e: PopStateEvent) => {
      const s = e.state ?? { route: ['vita'], side: 0 }
      if (s.route.join('/') !== now_.current.route.join('/')) go(s.route, null, true)
      rec('popstate', { side: s.side })
      if (s.side !== sideRef.current) settle(s.side, 0, true)
    }
    addEventListener('popstate', pop)
    return () => removeEventListener('popstate', pop)
  }, [])
  return (
    <>
      <h1 className="sr">Life lines</h1>
      {REC && <RecBadge />}
      <LineView key={here} route={route} anchor={anchor} go={go} detail={detail} setDetail={setDetail}
        prefs={prefs} setPrefs={setPrefs} mine={mine} edit={reader ? () => {} : setEditing} draft={editing} ver={ver} editEvent={editEvent} nb={nb} pickRef={pickRef} />
      {editing && <PeriodForm p={editing} set={setEditing} close={() => setEditing(null)}
        save={v => { setMine(ms => (v.id ? ms.map(x => (x.id === v.id ? v as Period : x)) : [...ms, { ...v, id: 'u' + uid() } as Period])); setEditing(null) }}
        remove={id => { setMine(ms => ms.filter(x => x.id !== id)); setEditing(null) }} />}
      <Manifesto open={side === -2} />
      {reader ? <SettingsPage open={side === -1} />
        : <Settings open={side === -1} font={font} setFont={setFont} prefs={prefs} setPrefs={setPrefs} editPaths={editPaths} />}
      <Page at={1} name="notes" open={side === 1}><NoteBoard {...nb} slots={{ act, end }} open={side === 1} /></Page>
      <Toast api={notes} />
      {reader && <button className="device-settings-button" aria-label={side === -1 ? 'Back to timeline' : 'Settings'}
        title={side === -1 ? 'Back to timeline' : 'Settings'} onClick={() => settle(sideRef.current === -1 ? 0 : -1)}>
        {side === -1 ? '←' : '⚙'}
      </button>}
      <AppBar route={route} go={r => go(r, center())} detail={detail} pick={d => pickRef.current(d)}
        page={pageNames()[side - FIRST]} slot={setAct} end={setEnd}
        add={reader ? undefined : { open: !!editing, toggle: () => setEditing(e => (e ? null : { name: '', line: route.length > 1 ? route.at(-1) : null, from: TODAY, to: null })) }} />
    </>
  )
}
