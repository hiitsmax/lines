import { useEffect, useState, type ReactNode } from 'react'
import { day } from '../lib/format.ts'
import { onEnter, uid } from '../lib/util.ts'
import { read, write } from '../storage.ts'
import type { TodoList } from '../types.ts'

// The marks in mind on the line start as one list per line; after that the lists are yours.
const seedLists = (): TodoList[] => [{ id: uid(), name: 'To do', items: [] }]

export function Page({ at, name, open, children }: { at: number; name: string; open: boolean; children: ReactNode }) {
  return (
    <>
      <p className="ghost page-ghost" style={{ '--x': `var(--x${at})` }} aria-hidden="true">{name}</p>
      <section className={`page ${name}`} style={{ '--at': at }} aria-label={name} aria-hidden={!open} inert={!open}>{children}</section>
    </>
  )
}

export function Todos({ at, open }: { at: number; open: boolean }) {
  const [lists, setLists] = useState(() => read('todos', seedLists()))
  useEffect(() => write('todos', lists), [lists])
  const edit = (id: number, f: (l: TodoList) => TodoList) => setLists(ls => ls.map(l => (l.id === id ? f(l) : l)))
  // An emptied list with nothing in it goes away.
  const tidy = (l: TodoList) => !l.name.trim() && !l.items.length && setLists(ls => ls.filter(x => x.id !== l.id))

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
