import { useState, type Dispatch, type SetStateAction } from 'react'
import { eventi } from '../lib/format.ts'
import { uid } from '../lib/util.ts'
import { byId, EVENTS, isClosed, KINDS, LINES, pathTo } from '../model.ts'
import { readDeviceView, saveDeviceView, type DeviceView } from '../pages/device-view.ts'
import { ORDER } from '../pages/pages.ts'
import { EMPTY, timeOf } from '../timeline/time.ts'
import type { PathsCfg, Prefs, Slot } from '../types.ts'
import { EmojiPick, Levels, PathRow } from './controls.tsx'
import { Identities } from './identities.tsx'
import { catOf, DAYS, KIND_EMOJI, LEVELS, slotNow, slotsOf } from './prefs.ts'

const FONTS = [
  { id: 'inter', name: 'Inter Tight' },
  { id: 'barlow', name: 'Barlow Condensed' },
  { id: 'selawik', name: 'Selawik' },
  { id: 'shoulders', name: 'Big Shoulders Display' },
  { id: 'bricolage', name: 'Bricolage Grotesque' },
]

// Settings: the page left of the line. Your paths (names, emoji, colours, closing, sub-paths), from which
// level each kind of event shows, the level the line opens at, and the font of the titles.
interface SettingsProps {
  open: boolean
  font: string
  setFont: (f: string) => void
  prefs: Prefs
  setPrefs: Dispatch<SetStateAction<Prefs>>
  editPaths: (f: (c: PathsCfg) => PathsCfg) => void
}
function OpeningView() {
  const [value, setValue] = useState(readDeviceView)
  const [saved, setSaved] = useState(true)
  const set = (patch: Partial<DeviceView>) => {
    const next = { ...value, ...patch }
    setValue(next)
    setSaved(saveDeviceView(next))
  }
  return (
    <section>
      <h3>Default view</h3>
      <div>
        <p className="note">Applies next time you open Lines. Saved only in this browser or installed app.</p>
        <div className="device-view">
          <label>Open to
            <select value={['home', ...ORDER].includes(value.view) || byId[value.view] ? value.view : 'home'}
              onChange={e => set({ view: e.target.value })}>
              <option value="home">Home</option>
              <option value="notes">Notes</option>
              <optgroup label="Paths">
                {LINES.filter(l => l.id !== 'vita').map(l => <option key={l.id} value={l.id}>{pathTo(l.id).slice(1).map(id => byId[id].name).join(' › ')}</option>)}
              </optgroup>
            </select>
          </label>
          <label>Timeline detail
            <select value={value.level ?? ''} onChange={e => set({ level: e.target.value === '' ? null : +e.target.value })}>
              <option value="">Follow schedule</option>
              {LEVELS.map((l, d) => <option key={l} value={d}>{l}</option>)}
            </select>
          </label>
        </div>
        {!saved && <p role="status">This browser did not save your preference.</p>}
      </div>
    </section>
  )
}

export function SettingsPage({ open, children }: {open: boolean; children?: React.ReactNode}) {
  return (
    <>
      <p className="ghost page-ghost left s" style={{ '--x': 'calc(-1 * var(--xs, 100vw))', '--at': -1 }} aria-hidden="true">settings</p>
      <section className="page settings" style={{ '--at': -1 }} aria-label="settings" aria-hidden={!open} inert={!open}>
        <OpeningView />
        {children}
      </section>
    </>
  )
}
export function Settings({ open, font, setFont, prefs, setPrefs, editPaths }: SettingsProps) {
  const edit = (id: string, v: object) => editPaths(c => ({ ...c, edit: { ...c.edit, [id]: { ...c.edit?.[id], ...v } } }))
  const add = (parent: string) => editPaths(c => ({ ...c, added: [...(c.added ?? []), { id: 'u' + String(uid()).replace('.', ''), parent, name: 'New path', ...(parent === 'vita' ? { color: '#9AA0A6', emoji: '✨' } : {}) }] }))
  const remove = (id: string) => editPaths(c => {
    const mineAdded = (c.added ?? []).some(a => a.id === id)
    return { ...c, added: (c.added ?? []).filter(a => a.id !== id), removed: mineAdded ? c.removed : [...(c.removed ?? []), id] }
  })
  // Ended paths hide unless you ask for them.
  const only = !prefs.allPaths
  const cats = prefs.cats ?? []
  const setCat = (id: string, v: object) => setPrefs(p => ({ ...p, cats: p.cats!.map(c => (c.id === id ? { ...c, ...v } : c)) }))
  const moved = Object.values(prefs.cat ?? {})
  const slots = [...slotsOf(prefs)].sort((a, b) => a.at.localeCompare(b.at)), now = slotNow(slots)
  const setSlots = (f: (ss: Slot[]) => Slot[]) => setPrefs(p => ({ ...p, open: f(slotsOf(p)) }))
  return (
    <SettingsPage open={open}>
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
                    onClick={() => setPrefs(p => ({ ...p, cats: p.cats!.filter(x => x.id !== c.id), cat: Object.fromEntries(Object.entries(p.cat ?? {}).filter(([, v]) => v !== c.id)) }))}>×</button>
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
                const c = timeOf(prefs, d), set = (v: object) => setPrefs(p => ({ ...p, time: { ...p.time, [d]: { ...p.time?.[d], ...v } } }))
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
            <p className="note">Left to right, as you swipe.</p>
            <ol className="order">
              {['manifesto', 'settings', 'home', ...ORDER].map(n => <li key={n} className="fixed"><span>{n}</span></li>)}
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
    </SettingsPage>
  )
}
