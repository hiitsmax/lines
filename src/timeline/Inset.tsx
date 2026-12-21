import type { Dispatch, RefObject, SetStateAction } from 'react'
import { byId, DAYS, HORIZON, KINDS, LINES, pathTo } from '../model.ts'
import { Attached, type NotesApi, type Ref } from '../notes.tsx'
import { KIND_EMOJI, LEVELS } from '../settings/prefs.ts'
import type { LifeEvent, Period, Prefs } from '../types.ts'
import { reader } from '../storage.ts'
import type { DescRow } from './time.ts'

// What the event's notes need: the notes, what they can point at, and how a chip opens its path.
export interface Nb { api: NotesApi; refs: Ref[]; onRef: (r: string) => void }
interface InsetProps {
  r: DescRow
  mine: Period[]
  innerRef: RefObject<HTMLDivElement | null>
  hides: string | null
  prefs: Prefs
  setPrefs: Dispatch<SetStateAction<Prefs>>
  editEvent: (id: string, v: Partial<LifeEvent>) => void
  enter: (id: string) => void
  nb: Nb
}

// An event's insert, editable as it opens: when it happened, the paths it belongs to, from which level it
// shows, its category. It edits the row's top event.
export function Inset({ r, mine, innerRef, hides, prefs, setPrefs, editEvent, enter, nb }: InsetProps) {
  const e = r.top, set = (v: Partial<LifeEvent>) => editEvent(e.id, v)
  const ov = prefs.over[e.id] ?? 'Auto'
  const cat = prefs.cat?.[e.id] ?? 'w' + e.w
  const free = LINES.filter(l => l.id !== 'vita' && !e.lines.includes(l.id))
  // The periods it can belong to: those of its paths and of the paths above them.
  const ups = new Set(e.lines.flatMap(pathTo)), its = mine.filter(p => ups.has(p.line))
  return (
    <div ref={innerRef} className="inset-in">
      <div className="irow">
        <b>When</b>
        <span className="when-edit">
          <label>from <input disabled={reader} type="date" className="field" value={e.date === HORIZON ? '' : e.date}
            onChange={x => (x.target.value || e.mind) && set({ date: x.target.value || HORIZON })} /></label>
          <label>to <input disabled={reader} type="date" className="field" value={e.end ?? ''} min={e.date}
            onChange={x => set({ end: x.target.value && x.target.value > e.date ? x.target.value : undefined })} /></label>
          <label className="check"><input disabled={reader} type="checkbox" checked={!e.time} onChange={x => set({ time: x.target.checked ? undefined : '09:00' })} /> all day</label>
          {e.time && <label>at <input disabled={reader} type="time" className="field" value={e.time} onChange={x => x.target.value && set({ time: x.target.value })} /></label>}
        </span>
      </div>
      <div className="irow">
        <b>Paths</b>
        <span className="ipaths">
          {e.lines.filter(id => byId[id]).map(id => (
            <span key={id} className="pchip" style={{ '--l': byId[id].color }}>
              <button onClick={() => enter(id)}>{pathTo(id).slice(1).map(x => byId[x].name).join(' › ')}</button>
              {!reader && e.lines.length > 1 && <button className="rm" aria-label={`Remove from ${byId[id].name}`} onClick={() => set({ lines: e.lines.filter(x => x !== id) })}>×</button>}
            </span>
          ))}
          <select disabled={reader} className="add field" value="" aria-label="Add to a path" onChange={x => x.target.value && set({ lines: [...e.lines, x.target.value] })}>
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
        <b>Repeat</b>
        <span className="when-edit">
          {DAYS.map((d, i) => (
            <label key={d} className="check"><input disabled={reader} type="checkbox" checked={!!e.repeat?.includes(i + 1)}
              onChange={x => { const r = (e.repeat ?? []).filter(n => n !== i + 1).concat(x.target.checked ? [i + 1] : []).sort(); set({ repeat: r.length ? r : undefined }) }} /> {d}</label>
          ))}
        </span>
      </div>
      {its.length > 0 && (
        <div className="irow">
          <b>Period</b>
          <select disabled={reader} className="field box" value={e.period ?? ''} aria-label="Period"
            onChange={x => set({ period: its.find(p => String(p.id) === x.target.value)?.id })}>
            <option value="">None</option>
            {its.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
      )}
      <div className="irow">
        <b>Level</b>
        <span className="seg">
          {(['Auto', 1, 2, 3, 4] as const).map(v => (
            <button disabled={reader} key={v} aria-pressed={ov === v} title={v === 'Auto' ? 'Same as its category' : undefined}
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
        <select disabled={reader} className="field box" value={cat} aria-label="Category"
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
