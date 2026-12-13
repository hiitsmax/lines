import { useEffect, useState, type ReactNode } from 'react'
import { pathTo } from '../model.ts'
import type { Line } from '../types.ts'
import { mark, type Anchor } from './anchor.ts'
import { LW, nearChip, type Chip, type Shape } from './geometry.ts'

// What a row holds, under its title: how many events, then the lines it touches.
export function Hint({ lines, n }: { lines: Line[]; n: string }) {
  return (
    <span className="hint">
      <span className="count">{n}</span>
      <span className="tags">{lines.map(l => <i key={l.id} style={{ '--l': l.color }}>{l.name}</i>)}</span>
    </span>
  )
}

// The lines a row belongs to, at most three, in a fixed slot so the titles align. A pip opens its line.
export function Pips({ lines, go, lit }: { lines: Line[]; go: (route: string[], a: Anchor | null | undefined) => void; lit?: (id: string | null) => void }) {
  return (
    <span className="pips">
      {(lines.length > 3 ? lines.slice(0, 2) : lines).map(l => (
        <button key={l.id} className="pip" style={{ '--l': l.color }} title={l.name} aria-label={`Open ${l.name}`}
          onMouseEnter={() => lit?.(l.id)} onMouseLeave={() => lit?.(null)}
          onClick={e => go(pathTo(l.id).slice(0, 2), mark(e.currentTarget.closest<HTMLElement>('[data-end]')))}>{l.emoji}</button>
      ))}
      {lines.length > 3 && <span className="pip more" title={lines.slice(2).map(l => l.name).join(', ')}>+{lines.length - 2}</span>}
    </span>
  )
}

export function Ghost({ text }: { text: string }) {
  return <p className="ghost" key={text} aria-hidden="true" style={{ fontSize: `min(46vh, ${Math.round(170 / text.length)}vw)` }}>{text}</p>
}

// The screen's top, in the lines' own space, kept current while scrolling; only what rides with it redraws.
export function Scroll({ box, children }: { box: () => DOMRect; children: (vt: number) => ReactNode }) {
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

// A name's pill, melted into its line and into whatever it meets nearby (see nearChip).
export function ChipBody({ c, y, shapes }: { c: Chip; y: number; shapes: Shape[] }) {
  const a = Math.max(c.top, y - 40), b = Math.min(c.bot, y + c.h + 40)
  return (
    <g className={`chipbody${c.on ? ' lit' : ''}`} filter="url(#melt)" style={{ '--l': c.color }}>
      <rect x={c.x - LW / 2} y={a} width={LW} height={Math.max(0, b - a)} />
      <rect x={c.x - 11} y={y} width={22} height={c.h} rx={11} />
      {nearChip(c, y, shapes).map((s, k) => (s.r ? <circle key={k} cx={c.x} cy={s.y} r={s.r} />
        : <rect key={k} x={Math.max(s.a, c.x - 24)} y={s.y - s.h!} width={Math.min(s.b, c.x + 24) - Math.max(s.a, c.x - 24)} height={s.h! * 2} rx={s.h} />))}
    </g>
  )
}
