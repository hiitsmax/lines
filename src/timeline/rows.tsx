import type { Dispatch, RefObject, SetStateAction } from 'react'
import { count, day, eventi, long, mindOf, span } from '../lib/format.ts'
import { branches, HORIZON, pathTo, rhythm, score, TODAY } from '../model.ts'
import { reader } from '../storage.ts'
import type { LifeEvent, Period, Prefs, TimeCfg } from '../types.ts'
import { center, type Anchor } from './anchor.ts'
import { Inset, type Nb } from './Inset.tsx'
import { Hint, Pips } from './parts.tsx'
import { ahead, CAL, dayN, dayS, hereAt, monthLane, MON, since, turn, unfold, weekOf, type DescRow, type Space } from './time.ts'

// What the rows need from LineView: the rows and the room under them, which one is hovered or open, and the handlers.
export interface RowsView {
  desc: DescRow[]
  ai: number
  off: (i: number) => number
  cfg: TimeCfg
  space: (Space | null)[]
  route: string[]
  go: (next: string[], a?: Anchor | null) => void
  setLit: (id: string | null) => void
  pin: number | null
  at: number | null
  hover: number | null
  gaps: Record<string, number>
  shut: RefObject<number | null>
  pinned: RefObject<string | null>
  setHeld: (e: Pick<LifeEvent, 'id' | 'lines'>) => void
  setPin: (i: number) => void
  enter: (i: number) => void
  leave: () => void
  editEvent: (id: string, v: Partial<LifeEvent>) => void
  insetRef: RefObject<HTMLDivElement | null>
  hidesOf: (e: LifeEvent) => string | null
  prefs: Prefs
  setPrefs: Dispatch<SetStateAction<Prefs>>
  nb: Nb
  mine: Period[]
  now: string
  todays: number
}

// The small line above a title: the period the event belongs to, then in italic when it happens (its rhythm, its time).
export const kickOf = (e: LifeEvent | undefined, mine: Period[]) =>
  [e?.period != null && mine.find(p => String(p.id) === String(e.period))?.name, e && rhythm(e)] as const
// The colours of a row's lines, one above the other in even parts.
const tabs = (cs: string[]) => `linear-gradient(${cs.map((c, k) => `${c} ${(k / cs.length) * 100}% ${((k + 1) / cs.length) * 100}%`).join(', ')})`
// The list beside the lines: a row per stop, newest first, with the room under each (its empty days, its ruler).
export function drawRows(v: RowsView) {
  const { desc, ai, off, cfg, space, route, go, setLit, pin, at, hover, gaps, shut, pinned, setHeld, setPin, enter, leave,
    editEvent, insetRef, hidesOf, prefs, setPrefs, nb, mine, now, todays } = v
  const here = hereAt(desc, now)
  // Under a row of today: the time now, on a red line across the band.
  const mark = <span className="here"><b><span>You are here </span>{now}</b></span>
  let lastYear: string | null = null
  return (<ol className="line">
    {desc.flatMap((r, i) => {
      const style = { ...unfold(i, ai), '--off': off(i) + 'px' }
      const short = monthLane(cfg)
      // The ruler at the row's top: the strongest unit that turns since the row above (or the empty day above).
      // After a fold the units compare across all of it, so the month you land in is still named.
      const newer = i && (space[i - 1] && !space[i - 1]!.fold ? dayS(dayN(r.end) + 1) : desc[i - 1].date)
      // Days are marked at their middle, never at a row's top.
      const u0 = i && !r.oggi ? turn(cfg, newer as string, r.end) : null, u = u0 === 'day' ? null : u0
      const lane = short && r.end !== HORIZON && (i === 0 || u === 'month' || u === 'year') && !r.oggi
      const tick = u && <i key="t" className={`tick ${u}`} aria-hidden="true" />
      // A week is named beside its Monday: W48 23.
      const wk = (D: number) => (cfg.empty !== 'text' && (cfg.dividers === 'day' || cfg.dividers === 'week') && weekOf(D) ? <small className="wk">{weekOf(D)}</small> : null)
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
          <span className="name">Today <small>{desc[i + 1]?.date === TODAY ? long(TODAY) : `${day(TODAY)} · ${todays ? `${eventi(todays)} hidden` : 'no events'}`}</small></span>
          {here === i && mark}
        </li>
      ), room]
      // A row of today is a panel in the Today band, in its lines' colours; Today gives the date, so the row gives its time.
      const today = r.date === TODAY, next = today && ahead(r, now)
      const y = r.end.slice(0, 4), newYear = !today && y !== lastYear && r.end !== HORIZON
      if (!today) lastYear = y
      const grouped = r.stations.find(s => s.col.kids.length)
      const lines = r.stations.length > 1 ? r.stations.map(s => s.col) : grouped ? branches(grouped).map(b => b.line) : [r.stations[0].col]
      const b = desc[i + 1]
      // A second event on the day of the row above gives no date again: one day, one number.
      const sameDay = (today && r.end === TODAY && !r.top.end) || i && !desc[i - 1].oggi && desc[i - 1].date === r.end && r.date === r.end && !(r.events.length === 1 && r.top.end)
      const end = r.events.length === 1 && r.top.end ? r.top.end : r.end
      const month = lane && r.date.slice(0, 7) === end.slice(0, 7) ? MON[+end.slice(5, 7) - 1] : null
      const [kick, when] = kickOf(today ? { ...r.top, time: undefined } : r.top, mine)
      const ago = (cfg.elapsed || cfg.empty === 'text') && b && !b.oggi && r.date !== HORIZON ? since(r.date, b.end) : null
      return [(
        <li key={r.top.id} data-i={i} data-k={i} data-id={r.top.id} data-date={r.date} data-end={r.end}
          style={today ? { ...style, '--l': r.stations.at(-1)!.col.color, '--tabs': tabs(r.stations.map(s => s.col.color)) } : style}
          className={`item${today ? ` today${next ? '' : ' done'}` : ''}${r.future ? ' future' : ''}${mindOf(r) ? ' mind' : ''}${score(r.top) >= 4 ? ' big' : ''}${pin === i ? ' pinned' : ''}${at === i ? ' open' : ''}`}>
          {tick}{mon}
          {cfg.dividers === 'day' && (cfg.empty === 'calendar' || cfg.empty === 'compressed') && !sameDay && r.end !== HORIZON && <i className="tick day mid" aria-hidden="true" />}
          <span className="when">{newYear && <b>{y}</b>}{!sameDay && wk(dayN(r.end))}{!sameDay && <span className="when-date">{month && <span className="row-month">{month} </span>}{span(r.date, end, short)}</span>}{today && <span className="at">{r.top.time ?? 'all day'}</span>}</span>
          {ago && <small className="since" title="Since the event before">{ago}</small>}
          <span />
          <Pips lines={lines} again={!!r.top.repeat?.length} lit={setLit} go={(r, a) => r.join('/') !== route.join('/') && go(r, a)} />
          {pin === i ? (
            // Open, the title is a field: type to rename the event.
            <span className="name editing">
              {(kick || when) && <small className="kick">{kick}{kick && when && ' · '}{when && <i>{when}</i>}</small>}
              {reader ? <span className="title">{r.top.title}</span> : <input className="title-edit" autoFocus value={r.top.title} aria-label="Event title"
                onChange={e => editEvent(r.top.id, { title: e.target.value })}
                onKeyDown={e => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />}
            </span>
          ) : (
            <button className="name" onClick={() => { pinned.current = r.top.id; setHeld({ id: r.top.id, lines: r.top.lines }); setPin(i) }}
              onPointerEnter={e => e.pointerType !== 'touch' && enter(i)} onPointerLeave={leave}
              aria-label={`${span(r.date, r.end)} ${y}, ${r.top.title}, ${eventi(r.events.length)}`} title={r.top.title}>
              {(kick || when) && <small className="kick">{kick}{kick && when && ' · '}{when && <i>{when}</i>}</small>}
              <span className="title">{r.top.title}</span>
              <Hint lines={lines} n={count(r)} />
            </button>
          )}
          {today && r.top.time && (next || !mindOf(r)) && <i className="state" aria-hidden="true">{next ? '→' : '✓'}</i>}
          {here === i && mark}
          {(pin === i || (shut.current === i && hover !== i && gaps[i] > 1)) && (
            <div className="inset" style={{ '--h': `${gaps[i] ?? 0}px` }}>
              <Inset r={r} mine={mine} innerRef={insetRef} hides={hidesOf(r.top)} prefs={prefs} setPrefs={setPrefs} editEvent={editEvent} nb={nb} enter={id => go(pathTo(id), center())} />
            </div>
          )}
        </li>
      ), room]
    })}
  </ol>)
}
