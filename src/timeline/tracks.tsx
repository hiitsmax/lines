import type { PointerEvent } from 'react'
import { long, mindOf, span } from '../lib/format.ts'
import { HORIZON, pathTo, score, TODAY } from '../model.ts'
import type { Line, PeriodDraft, PeriodView } from '../types.ts'
import { center, type Anchor } from './anchor.ts'
import { BAND, chipY, jointD, LW, PHONE, S, Z, nearChip, P, PG, PW, share, swell, toD, TR, type Chip, type Joint, type Shape, type Span, type Track } from './geometry.ts'
import { ChipBody, Scroll } from './parts.tsx'
import type { DescRow } from './time.ts'

// A line's name takes a tap across its lane on a phone (lanes there are narrower than a finger).
const HIT = PHONE ? S : 22

// What the lines' drawing needs from LineView: its rows, its lines and where they run, and its handlers.
export interface TracksView {
  desc: DescRow[]
  cols: Line[]
  spans: Span[]
  per: PeriodView[][]
  own: PeriodView[]
  tracks: (Track | null)[]
  joints: Joint[]
  termini: Joint[]
  trunk: Line | null
  home: boolean
  oggi: number
  width: number
  height: number
  ghost: { ci: number; c: Line; bot: number; top: number; a: string; b: string } | null
  gx: number | null
  next: { incoming: { r: DescRow; y: number }[]; ticks: number[] } | null
  p: number
  pin: number | null
  at: number | null
  lit: string | null
  X: (ci: number, i?: number) => number
  yOf: (i: number) => number
  yAt: (d: string) => number
  alive: (ci: number, d: string) => boolean
  mapY: (y2: number) => number
  svgBox: () => DOMRect
  down: (e: PointerEvent<SVGPathElement>, ci: number) => void
  move: (e: PointerEvent<SVGSVGElement>) => void
  up: (e?: { type: string }) => void
  go: (next: string[], a?: Anchor | null) => void
  edit: (p: PeriodDraft) => void
  setLit: (id: string | null) => void
}

// The lines, their stops and periods, the names riding them: everything drawn in the SVG under the rows.
export function drawTracks(v: TracksView) {
  const { desc, cols, spans, per, own, tracks, joints, termini, trunk, home, oggi, width, height, ghost, gx, next, p, pin, at, lit,
    X, yOf, yAt, alive, mapY, svgBox, down, move, up, go, edit, setLit } = v
  const running = tracks.flatMap(k => (k && !k.closed && spans[k.ci].from <= TODAY && oggi >= 0 ? [X(k.ci, oggi)] : []))
  const nx = running.length ? running : [TR]
  // A period grows out of its line: the line's edge bends out (a fillet, like a branch leaving) into the period's
  // top and bottom borders, which run out to its lane and close with small corners. Its name rides the outer side.
  // An outer lane passes behind the inner ones, so overlapping periods read as layers, never as a tangle.
  // A period's span on screen: its dates, kept within its line's own ends. Shape and name share it.
  const extOf = (ci: number) => {
    const ys = [...(tracks[ci]?.solid ?? []), ...(tracks[ci]?.dash ?? [])].map(q => q.y)
    return ys.length ? [Math.min(...ys), Math.max(...ys)] : [-Infinity, Infinity]
  }
  const boxOf = (p: PeriodView, ext: number[]) => {
    const bot = Math.min(yAt(p.from), ext[1])
    return { bot, top: Math.min(Math.max(yAt(p.to ?? TODAY), ext[0]), bot - 28) }
  }
  const Period = ({ p, x, ext = [-Infinity, Infinity] }: { p: PeriodView; x: number; ext?: number[] }) => {
    const { top, bot } = boxOf(p, ext)
    const L = x + LW / 2, R = x + PG + p.lane * P + PW, r = 4
    // The fillet grows out of the line: where the line ends, there is nothing above (or below) to grow from.
    const ft = Math.max(0, Math.min(9, top - ext[0])), fb = Math.max(0, Math.min(9, ext[1] - bot))
    const edge = `M${L} ${top - ft} Q${L} ${top} ${L + Math.max(ft, r)} ${top} H${R - r} Q${R} ${top} ${R} ${top + r} V${bot - r} Q${R} ${bot} ${R - r} ${bot} H${L + Math.max(fb, r)} Q${L} ${bot} ${L} ${bot + fb}`
    return (
      <g className={`period${p.id === lit ? ' lit' : ''}`} style={{ '--l': p.color }}
        onClick={() => (p.seed ? go(pathTo(p.id as string).slice(0, -1), center()) : edit(p))}>
        <title>{`${p.name}, ${span(p.from, p.to ?? HORIZON)}`}</title>
        <path className="fill" d={edge + ' Z'} />
        <path className="edge" d={edge} />
      </g>
    )
  }
  // Where the periods lie: a link passes under them, with air around, as under a line (see the overpass mask).
  const boxes = [...per.flatMap((ps, ci) => ps.map(p => ({ p, x: X(ci), ext: extOf(ci) }))), ...own.map(p => ({ p, x: TR, ext: undefined }))]
    .map(({ p, x, ext }) => ({ id: p.id, L: x + LW / 2, R: x + PG + p.lane * P + PW, ...boxOf(p, ext ?? [-Infinity, Infinity]) }))
  // Every period with its line's x, for the names that ride the screen.
  const named: { p: PeriodView; x: number; ext?: number[] }[] = [...per.flatMap((ps, ci) => ps.map(p => ({ p, x: X(ci), ext: extOf(ci) }))), ...own.map(p => ({ p, x: TR }))]
  // A period's name stays on screen while its period is: just under the top, within the period.
  const PLabel = ({ p, x, vt, ext = [-Infinity, Infinity] }: { p: PeriodView; x: number; vt: number; ext?: number[] }) => {
    const { top, bot } = boxOf(p, ext), room = bot - top - 20
    const name = p.name.length * 6.6 > room ? p.name.slice(0, Math.max(0, Math.floor(room / 6.6) - 1)) + '…' : p.name
    const len = name.length * 6.6
    const y = Math.max(top + 10 + len, Math.min(bot - 10, vt + 60 + BAND + len))
    return <text className="plabel" style={{ '--l': p.color }} transform={`translate(${x + PG + p.lane * P + PW / 2} ${y}) rotate(-90)`}>{name}</text>
  }

  // The lines a row's bar crosses without being part of the event: they pass over it, with air around, no stop.
  const foreign = (r: DescRow, i: number) => {
    if (r.oggi || r.stations.length < 2) return []
    const sx = r.stations.map(s => X(s.ci, i)), a = Math.min(...sx), b = Math.max(...sx)
    return cols.flatMap((c, ci) => (spans[ci].from && alive(ci, r.date) && !r.stations.some(s => s.ci === ci) && X(ci, i) > a && X(ci, i) < b ? [{ ci, c, x: X(ci, i), y: yOf(i), i }] : []))
  }
  const crossers = desc.flatMap(foreign)
  // A bar shared by its lines: each colour from its line to halfway to the next. Alive, the borders between
  // colours sway a little, one way then the other (--j breathes between -1 and 1).
  const stops = desc.map((r, i) => {
    const y = yOf(i)
    if (r.oggi) {
      const a = Math.min(...nx) - 13 * Z, b = Math.max(...nx) + 13 * Z
      return <rect key="oggi" className="now" x={a} y={y - 13 * Z} width={b - a} height={26 * Z} rx={13 * Z} />
    }
    const sx = r.stations.map(s => X(s.ci, i))
    const cls = `stop${r.future ? ' future' : ''}${mindOf(r) ? ' mind' : ''}${at === i ? ' on' : ''}`
    const st = { '--l': r.stations[0].col.color }
    // An event on several paths: its stops ringed, joined by a link in their colours. A line not in it
    // that runs between them passes over the link (see crossing).
    if (r.stations.length > 1) return (
      <g key={i} className="bar" style={{ animationDelay: `${-((i * 0.77) % 3)}s` }}>
        {share(r.stations.map(s => ({ x: X(s.ci, i), color: s.col.color })), Math.min(...sx), Math.max(...sx), 4)
          .map(g => <rect key={g.k} className="seg" mask="url(#overpass)" style={{ fill: g.color, clipPath: g.clip }} x={Math.min(...sx)} y={y - 4} width={Math.max(...sx) - Math.min(...sx)} height="8" />)}
        {r.stations.map(s => <circle key={s.ci} className={cls} style={{ '--l': s.col.color }} cx={X(s.ci, i)} cy={y} r={12 * Z} />)}
      </g>
    )
    return <circle key={i} className={cls} style={st} cx={sx[0]} cy={y} r={(score(r.top) >= 4 ? 13 : 10) * Z} />
  })
  // What a line's name can melt into as it slides along: its stops, the interchanges and Oggi crossing it.
  const shapes = desc.flatMap((r, i): Shape[] => {
    const y = yOf(i)
    if (r.oggi) return [{ i, a: Math.min(...nx) - 13 * Z, b: Math.max(...nx) + 13 * Z, y, h: 13 * Z, now: true }]
    const sx = r.stations.map(s => X(s.ci, i)), fx = foreign(r, i).map(f => f.x)
    if (sx.length > 1) return [{ i, a: Math.min(...sx), b: Math.max(...sx), y, h: 4, link: true, foreign: fx }, ...sx.map(x => ({ i, a: x, b: x, y, r: 14.5 * Z }))]
    return [{ i, a: sx[0], b: sx[0], y, r: ((score(r.top) >= 4 ? 13 : 10) + 2.5) * Z }]
  })
  // Each line's name: a solid pill on the line, riding down with the screen within its straight run.
  const chips: Chip[] = trunk ? tracks.flatMap(k => (k ? k.runs.map((r, n) => ({
    key: k.c.id + n, id: k.c.id, name: k.c.name, color: k.c.color, on: k.on, x: r.x, top: r.top, bot: r.bot, h: k.c.name.length * 7.4 + 26,
  })).filter(c => c.bot - c.top >= c.h + 60) : [])) : []
  // The stops a pill is touching right now: each fills with its colour. (Links are in their colours already.)
  const floods = (vt: number) => {
    const hits = new Map<Shape, Chip[]>()
    for (const c of chips) {
      const y = chipY(c, vt)
      for (const s of nearChip(c, y, shapes))
        if (!s.now && (s.r ? Math.abs(s.y - Math.max(y, Math.min(y + c.h, s.y))) < s.r - 2 : s.y + s.h! > y && s.y - s.h! < y + c.h))
          hits.set(s, [...(hits.get(s) ?? []), c])
    }
    // One flood per stop, even when two shapes sit on the same stop.
    const seen = new Set<string>()
    return [...hits].filter(([s]) => s.r).map(([s, cs]) => ({ key: `${s.i}c${s.a}`, c: cs[0], s })).filter(f => !seen.has(f.key) && seen.add(f.key))
  }
  // The bars a pill of theirs is touching right now: they take a jolt.
  const zapped = (vt: number) => new Set(chips.flatMap(c => {
    const y = chipY(c, vt)
    return nearChip(c, y, shapes).filter(s => s.link && s.y + 4 > y && s.y - 4 < y + c.h).map(s => s.i)
  }))
  const crossing = (vt: number) => crossers.map(f => {
    const push = chips.some(c => Math.abs(c.x - f.x) < 1 && f.y + 4 > chipY(c, vt) && f.y - 4 < chipY(c, vt) + c.h)
    return (
      <g key={f.i + '-' + f.ci} className={`cross${push ? ' push' : ''}`} style={{ '--l': f.c.color }}>
        <path className="air" mask="url(#overpass)" d={`M${f.x} ${f.y - 9} V${f.y + 9}`} />
        <path className="thru" d={`M${f.x} ${f.y - 10} V${f.y + 10}`} />
      </g>
    )
  })

  return (
    <>
        <svg className={`tracks${ghost ? ' focus' : ''}`} width={width} height={height} aria-hidden="true" onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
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
            {/* The periods, with the same air around them: the links between lines pass under them too. */}
            <mask id="overpass" maskUnits="userSpaceOnUse" x={-9999} y={-9999} width={99999} height={99999}>
              <rect x={-9999} y={-9999} width={99999} height={99999} fill="#fff" />
              {boxes.map(b => <rect key={b.id} x={b.L} y={b.top - 4} width={b.R - b.L + 4} height={b.bot - b.top + 8} fill="#000" />)}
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
              <path d={swell(gx!, ghost.top, ghost.bot)} />
              <text x={gx! + 18} y={ghost.top}>{ghost.b >= TODAY ? 'today' : long(ghost.b)}</text>
              <text x={gx! + 18} y={ghost.bot}>{long(ghost.a)}</text>
            </g>
          )}
          <Scroll box={svgBox}>{vt => <>
            {named.map(({ p, x, ext }) => <PLabel key={p.id} p={p} x={x} vt={vt} ext={ext} />)}
            {/* The next level, showing through as the room opens: first its day ticks, then its stops, faint. */}
            {next?.ticks.length! > 0 && p > 0.2 && (
              <path className="pre-ticks" style={{ opacity: Math.min(1, (p - 0.2) / 0.4) }}
                d={next!.ticks.map(mapY).filter(y => y > vt - 20 && y < vt + innerHeight + 20).map(y => `M-6 ${y.toFixed(1)}h6`).join('')} />
            )}
            {next && p > 0.4 && (
              <g className="incoming" style={{ opacity: Math.min(1, (p - 0.4) / 0.2) * 0.25 }}>
                {next.incoming.map(({ r, y }) => {
                  const yy = mapY(y)
                  return yy > vt - 40 && yy < vt + innerHeight + 40 && r.stations.map(st => <circle key={r.top.id + st.ci} cx={X(st.ci)} cy={yy} r={10 * Z} style={{ '--l': st.col.color }} />)
                })}
              </g>
            )}
            {stops}
            {crossing(vt)}
            {chips.map(c => <ChipBody key={c.key} c={c} y={chipY(c, vt)} shapes={shapes} />)}
            {/* The pills stay on top: what they meet is drawn again over the melt, with every pill cut out of it. */}
            <mask id="chipmask" maskUnits="userSpaceOnUse" x={-9999} y={-9999} width={99999} height={99999}>
              <rect x={-9999} y={-9999} width={99999} height={99999} fill="#fff" />
              {chips.map(c => <rect key={c.key} x={c.x - 16 * Z} y={chipY(c, vt)} width={32 * Z} height={c.h} rx={16 * Z} fill="#000" />)}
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
                onClick={home ? () => go(pathTo(c.id), { ...center(), x: svgBox().left + c.x } as Anchor) : undefined}>
                <rect x={-HIT / 2} y={-c.h / 2} width={HIT} height={c.h} rx={HIT / 2} />
                <text transform="rotate(-90)">{c.name}</text>
              </g>
            ))}
          </>}</Scroll>
        </svg>

        {/* The open event's own stop stays in colour, over the greyed lines. */}
        {pin != null && stops[pin] && <svg className="tracks lift" width={width} height={height} aria-hidden="true">{stops[pin]}</svg>}
    </>
  )
}
