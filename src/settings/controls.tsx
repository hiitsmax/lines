import { useEffect, useRef, useState } from 'react'
import { long } from '../lib/format.ts'
import { countIn, EVENTS, inLine, isClosed } from '../model.ts'
import type { Line, LineDef } from '../types.ts'
import { LEVELS } from './prefs.ts'

// One path in the settings, with its sub-paths. Top level, so its inputs keep focus while you type.
const first = (id: string) => EVENTS.filter(e => inLine(e, id)).reduce<string | null>((m, e) => (!m || e.date < m ? e.date : m), null)
interface PathRowProps { l: Line; only: boolean; edit: (id: string, v: Partial<LineDef>) => void; add: (parent: string) => void; remove: (id: string) => void }
export function PathRow({ l, only, edit, add, remove }: PathRowProps) {
  const kids = l.kids.filter(k => !only || !isClosed(k))
  return (
    <li>
      <div className="prow" style={{ '--l': l.color }}>
        <EmojiPick value={l.emoji} label={`Emoji for ${l.name}`} set={emoji => edit(l.id, { emoji })} />
        <input className="pname" value={l.name} onChange={e => edit(l.id, { name: e.target.value })} aria-label="Path name" />
        <input type="color" value={l.color} onChange={e => edit(l.id, { color: e.target.value })} aria-label={`Colour of ${l.name}`} />
        <span className="since" title="The path's first event">{first(l.id) ? long(first(l.id)!) : '—'}</span>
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

const EMOJI = '📚🎓💼🏗️🏠❤️💪🧘🏃🚴🍳🎨🎵🎬📷✈️🌍🚗🚆🚲🚌💻📱🛠️🧪💡📝📅🎉🎂👶🐶🌱🌊⛰️🏖️🛒💰🏥🧠🙏⚽🎮📖✍️🎤🍷☕🌙☀️✨🔥⭐🚀🧳🏛️🎯🏁📌🔁'
const EMOJIS = [...new Intl.Segmenter().segment(EMOJI)].map(x => x.segment)

// Click the emoji: a grid to pick from, or type any (the system's emoji viewer works there too).
export function EmojiPick({ value, set, label }: { value?: string; set: (emoji: string) => void; label: string }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!open) return
    const out = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false)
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
            onKeyDown={e => e.key === 'Enter' && (e.target as HTMLInputElement).value && (set([...new Intl.Segmenter().segment((e.target as HTMLInputElement).value)][0].segment), setOpen(false))} />
        </span>
      )}
    </span>
  )
}

export const Levels = ({ value, set, name }: { value: number; set: (v: number) => void; name: string }) => (
  <span className="seg" role="group" aria-label={`${name}: shows from`}>
    {LEVELS.map((l, v) => <button key={l} aria-pressed={value === v + 1} onClick={() => set(v + 1)}>{l.split(' ')[0]}</button>)}
  </span>
)
