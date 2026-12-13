import type { Dispatch, SetStateAction } from 'react'
import { long } from '../lib/format.ts'
import { byId, LINES } from '../model.ts'
import type { PeriodDraft } from '../types.ts'

// A period: drawn on a line or added with +. Name, path, from, to (empty: still going). It comes out of the +,
// in its path's colour, and the line shows it as you edit.
interface PeriodFormProps {
  p: PeriodDraft
  set: Dispatch<SetStateAction<PeriodDraft | null>>
  save: (v: PeriodDraft) => void
  remove: (id: string | number) => void
  close: () => void
}
export function PeriodForm({ p, set: put, save, remove, close }: PeriodFormProps) {
  const set = (k: string, x: unknown) => put(o => ({ ...o, [k]: x }) as PeriodDraft)
  const l = byId[p.line!]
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
        {p.id && <button type="button" className="del" onClick={() => remove(p.id!)}>Delete</button>}
        <button type="button" onClick={close}>Cancel</button>
        <button className="ok">Save</button>
      </div>
    </form>
  )
}
