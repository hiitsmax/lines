import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { createPortal, flushSync } from 'react-dom'
import { Face, usePeople } from './faces.tsx'
import { api as server, onNotes, read, reader, write } from './storage.ts'
import type { HeadsUp, Note } from './types.ts'

// ---- Notes: Keep's model on Metro tiles. A note is a title and a bit of rich text (lists, checklists, headings,
// bold), #tags written in the text, and @references to events, periods and paths kept as chips in the text.

const uid = () => Date.now() + Math.random()
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
export const textOf = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ')
export const tagsOf = (html: string) => [...new Set((textOf(html).match(/(?:^|\s)#[\p{L}\d_-]+/gu) ?? []).map(t => t.trim().slice(1).toLowerCase()))]
const refsIn = (html: string) => [...html.matchAll(/data-ref="([^"]+)"/g)].map(m => m[1])
// Tags show as tags where the note is read; the stored text stays plain.
const deco = (html: string) => html.replace(/(^|>)([^<]+)/g, (m, a, t) => a + t.replace(/(^|\s|&nbsp;)#([\p{L}\d_-]+)/gu, '$1<span class="tag" data-tag="$2">#$2</span>'))
const when = (at: number) => {
  const d = new Date(at), today = new Date().toDateString() === d.toDateString()
  return today ? d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}
// Metro's flat colours; none is the dark tile.
const COLORS = ['', '#a4262c', '#ca5010', '#8e8cd8', '#038387', '#0063b1', '#5c2e91', '#c30052', '#498205', '#7e735f']
// Layout changes (a note pinned, archived, deleted, filtered) glide; without View Transitions they just happen.
// Only the shown panel's tiles are named: a note that leaves it (archived, unarchived) fades where it was, not across the screen.
// A tile that only shifts up or down its column glides; one the columns rebalance into another column would fly
// across the others, so it fades out where it was and in where it lands (keep: the note acted on still flies).
const vtName = (id: number) => 'n' + String(id).replace('.', '_')
// During a transition WebKit draws every tile in the first column. So for that time each tile stands at its place
// on its own, out of the columns: it looks the same.
const stand = (on: boolean) => {
  const boards = [...document.querySelectorAll<HTMLElement>('.tiles')]
  for (const b of boards) for (const e of [b, ...b.children] as HTMLElement[]) for (const k of ['columns', 'position', 'height', 'width', 'left', 'top', 'box-sizing']) e.style.removeProperty(k)
  if (!on) return
  const at = boards.map(b => [b, b.getBoundingClientRect(), ([...b.children] as HTMLElement[]).map(t => [t, t.getBoundingClientRect()] as const)] as const)
  for (const [b, o, ts] of at) {
    Object.assign(b.style, { columns: 'auto', position: 'relative', height: `${o.height}px` })
    for (const [t, r] of ts) Object.assign(t.style, { position: 'absolute', boxSizing: 'border-box', left: `${r.left - o.left}px`, top: `${r.top - o.top}px`, width: `${r.width}px`, height: `${r.height}px` })
  }
}
let turn = 0
const vt = (f: () => void, keep?: number) => {
  if (!document.startViewTransition) return f()
  const mine = ++turn
  stand(true)
  // A transition cut short by the next one can leave its marks: the name is the part before the trailing _.
  const tiles = () => [...document.querySelectorAll<HTMLElement>('.tile')].filter(t => t.style.viewTransitionName)
  const name = (t: HTMLElement) => t.style.viewTransitionName.replace(/_+$/, '')
  const was = new Map(tiles().map(t => [name(t), t.getBoundingClientRect().left]))
  const moved: [HTMLElement, string][] = []
  document.startViewTransition(() => {
    stand(false)
    flushSync(f)
    // A tile that changes place is new to the page, its heads-up is not: no second entrance.
    for (const a of document.getAnimations()) if ((a.effect as KeyframeEffect).target?.closest('.tile.unread') && a.effect!.getComputedTiming().endTime !== Infinity) a.finish()
    stand(true)
    for (const t of tiles()) {
      const n = name(t), x = was.get(n)
      t.style.viewTransitionName = n
      if (n === (keep && vtName(keep)) || x == null || Math.abs(x - t.getBoundingClientRect().left) < 2) continue
      t.style.viewTransitionName = n + '_'
      moved.push([t, n])
    }
  }).finished.finally(() => { if (mine === turn) stand(false); for (const [t, n] of moved) if (t.style.viewTransitionName.startsWith(n)) t.style.viewTransitionName = n })
}
// While a tile makes room for a heads-up (or takes it back), the columns would rebalance halfway and throw notes from
// one to the other. So each column starts, from the first frame, with the note it will start with at the end.
const making = () => document.getAnimations().filter(a => ['room', 'border-top-width', 'padding-top'].includes((a as CSSAnimation).animationName ?? (a as CSSTransition).transitionProperty))
const holdColumns = () => {
  const moving = making()
  if (!moving.length) return
  const tiles = [...document.querySelectorAll<HTMLElement>('.tiles > .tile')], now = moving.map(a => a.currentTime)
  const free = () => { for (const t of tiles) t.style.breakBefore = '' }
  free()
  for (const a of moving) a.currentTime = Number(a.effect!.getComputedTiming().endTime) - 1
  const x = tiles.map(t => t.getBoundingClientRect().left)
  moving.forEach((a, i) => { a.currentTime = now[i] })
  tiles.forEach((t, i) => { if (t.previousElementSibling && x[i] !== x[i - 1]) t.style.breakBefore = 'column' })
  Promise.allSettled(moving.map(a => a.finished)).then(() => { if (!making().length) free() })
}

export function useNotes() {
  const [notes, setNotes] = useState<Note[]>(() => {
    try {
      // Notes saved before rich text had a plain body.
      return read<(Note & { body?: string })[]>('notes', []).map(n => (n.html != null ? n
        : { id: n.id, title: n.title ?? '', html: esc(n.body ?? '').replace(/\n/g, '<br>'), at: Date.now() }))
    } catch { return [] }
  })
  const [toast, setToast] = useState<{ text: string; k: number } | null>(null)
  const snap = useRef<Note[] | null>(null), timer = useRef(0)
  useEffect(() => write('notes', notes), [notes])
  useEffect(() => onNotes(setNotes), []) // an agent changed them
  const map = (id: number, f: (n: Note) => Note) => setNotes(ns => ns.map(n => (n.id === id ? f(n) : n)))
  // Archive and delete say so, with a way back, for five seconds.
  const tell = (text: string) => {
    snap.current = notes
    setToast({ text, k: uid() })
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setToast(null), 5000)
  }
  return {
    notes, toast,
    edit: (id: number, v: Partial<Note>) => map(id, n => ({ ...n, ...v, at: Date.now(), by: 'me' })),
    // The note was read (opened, then closed): its heads-up leaves the top. Neither the date nor the editor changes.
    seen: (id: number) => {
      const hu = notes.find(n => n.id === id)?.hu
      if (hu && !hu.seen) map(id, n => (n.hu ? { ...n, hu: { ...n.hu, seen: true } } : n))
    },
    add: (v: Partial<Note> = {}) => { const n = { id: uid(), title: '', html: '', at: Date.now(), by: 'me', ...v }; vt(() => setNotes(ns => [n, ...ns])); return n.id },
    copy: (n: Note) => vt(() => setNotes(ns => [{ ...n, id: uid(), pin: false, at: Date.now(), by: 'me', hu: undefined }, ...ns])),
    pin: (id: number) => vt(() => map(id, n => ({ ...n, pin: !n.pin })), id),
    archive: (id: number, a: boolean) => { tell(a ? 'Note archived' : 'Note unarchived'); vt(() => map(id, n => ({ ...n, arch: a, pin: false }))) },
    // Dragged onto another note: it takes that note's place (and its pinned or not), the rest make room.
    move: (id: number, to: number) => vt(() => setNotes(ns => {
      const m = ns.find(n => n.id === id), t = ns.find(n => n.id === to)
      if (!m || !t || m === t) return ns
      const rest = ns.filter(n => n !== m)
      rest.splice(ns.indexOf(t), 0, { ...m, pin: t.pin })
      return rest
    })),
    drop: (id: number) => { tell('Note deleted'); vt(() => setNotes(ns => ns.filter(n => n.id !== id))) },
    undo: () => { const s = snap.current; setToast(null); vt(() => setNotes(s!)) },
    // A note left empty (a link alone is empty) is not kept.
    tidy: (id: number) => setNotes(ns => ns.filter(n => n.id !== id || n.title.trim() || textOf(n.html.replace(/<span class="ref"[^>]*>[^<]*<\/span>/g, '')).trim())),
  }
}

const I = {
  pin: 'M9 4h6l-1 5 3 3v2h-4v6l-1 1-1-1v-6H7v-2l3-3z',
  color: 'M12 4a8 8 0 1 0 0 16c1 0 1.5-.8 1.2-1.6-.4-1 .2-2.4 1.6-2.4H17a3 3 0 0 0 3-3c0-5-3.6-9-8-9zM7.5 12h.01M10 8h.01M14.5 8h.01',
  archive: 'M4 5h16v4H4zM5.5 9v10h13V9M10 13h4',
  unarchive: 'M4 5h16v4H4zM5.5 9v10h13V9M12 17v-5M9.5 14.5 12 12l2.5 2.5',
  trash: 'M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13',
  copy: 'M8 8h11v11H8zM5 16V5h11',
  list: 'M9 7h11M9 12h11M9 17h11M4.5 7h.01M4.5 12h.01M4.5 17h.01',
  check: 'M4 5h6v6H4zM4 14h6v6H4zM5.5 8l1.2 1.2L9 6.5M13 8h7M13 17h7',
}
const Icon = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>

// Type "- " or "* " for a list, "[] " for a checklist, "1. " for a numbered one, at the start of a line.
const SHORT: Record<string, string> = { '-': 'ul', '*': 'ul', '[]': 'check', '1.': 'ol' }
const blockOf = (n: Node) => (n.nodeType === 1 ? n as Element : n.parentElement!)

// What a note can point at: a path, a period or an event (App builds the list).
export interface Ref { ref: string; name: string; emoji?: string; color?: string; kind?: string; date?: string }
export type NotesApi = ReturnType<typeof useNotes>

function Editor({ html, set, refs, edRef, autoFocus }: { html: string; set: (html: string) => void; refs: Ref[]; edRef?: RefObject<HTMLDivElement | null>; autoFocus?: boolean }) {
  const el = useRef<HTMLDivElement>(null!)
  const [q, setQ] = useState<{ text: string; x: number; y: number; k: number } | null>(null)
  useLayoutEffect(() => { if (el.current.innerHTML !== html) el.current.innerHTML = html }, [html])
  useEffect(() => {
    if (edRef) edRef.current = el.current
    if (!autoFocus) return
    el.current.focus()
    getSelection()!.selectAllChildren(el.current)
    getSelection()!.collapseToEnd()
  }, [])
  const save = () => set(el.current.innerHTML)
  const found = q ? refs.filter(r => r.name.toLowerCase().includes(q.text.toLowerCase())).slice(0, 7) : []

  const onInput = () => {
    const s = getSelection()!, r = s.rangeCount && s.getRangeAt(0), n = r ? r.startContainer : undefined
    // A checked item split by Enter makes a new item that starts unchecked.
    for (const li of el.current.querySelectorAll('li.done')) if (!li.textContent.trim()) li.classList.remove('done')
    if (n?.nodeType === 3 && r) {
      const t = n as Text
      const before = t.data.slice(0, r.startOffset).replace(/ /g, ' ')
      const k = before.endsWith(' ') && SHORT[before.slice(0, -1)]
      // The line becomes the list first (an empty line would merge with the one above), then loses the shortcut.
      if (k && !n.previousSibling && !n.parentElement!.closest('li')) {
        document.execCommand(k === 'ol' ? 'insertOrderedList' : 'insertUnorderedList')
        const li = blockOf(getSelection()!.anchorNode!).closest('li')
        if (li) {
          if (k === 'check') li.parentElement!.classList.add('check')
          if (li.firstChild?.nodeType === 3) (li.firstChild as Text).data = (li.firstChild as Text).data.replace(/^(\[\]|[-*]|1\.)[\s\u00a0]/, '')
          if (!li.textContent) li.innerHTML = '<br>'
          getSelection()!.collapse(li.firstChild?.nodeType === 3 ? li.firstChild : li, 0)
        }
      }
      const m = before.match(/(?:^|\s)@([^@\n]{0,24})$/)
      if (m) {
        // Fixed to the screen, so the note's own scroll never clips it.
        const b = r.getBoundingClientRect()
        setQ(o => ({ text: m[1], x: Math.min(b.left, innerWidth - 360), y: b.bottom + 6, k: o?.text === m[1] ? o.k : 0 }))
      } else setQ(null)
    } else setQ(null)
    save()
  }
  const pick = (it: Ref) => {
    const s = getSelection()!, r = s.getRangeAt(0), n = r.startContainer as Text
    r.setStart(n, n.data.lastIndexOf('@', r.startOffset))
    r.deleteContents()
    const chip = document.createElement('span')
    Object.assign(chip, { className: 'ref', contentEditable: 'false', textContent: `${it.emoji ?? ''} ${it.name}`.trim() })
    chip.dataset.ref = it.ref
    chip.style.setProperty('--l', it.color ?? '#9aa0a6')
    const after = document.createTextNode(' ')
    r.insertNode(after)
    r.insertNode(chip)
    r.setStartAfter(after)
    r.collapse(true)
    s.removeAllRanges()
    s.addRange(r)
    setQ(null)
    save()
  }
  const onKeyDown = (e: React.KeyboardEvent) => {
    // Tab nests a list item under the one above, Shift+Tab moves it back out. A checklist stays a checklist.
    if (e.key === 'Tab' && !(q && found.length)) {
      const li = blockOf(getSelection()!.anchorNode!)?.closest('li')
      if (!li) return
      e.preventDefault()
      const check = li.parentElement!.classList.contains('check')
      document.execCommand(e.shiftKey ? 'outdent' : 'indent')
      const s = getSelection()!, [n, o] = [s.anchorNode!, s.anchorOffset], at = blockOf(n)
      if (check) at.closest('ul')?.classList.add('check')
      // WebKit wraps the moved text in a span with its computed colour; drop it so the note's colour still applies.
      for (const sp of at.closest('li')?.querySelectorAll('span[style]:not(.ref)') ?? []) sp.replaceWith(...sp.childNodes)
      if (n.isConnected) s.collapse(n, o)
      save()
      return
    }
    if (!q || !found.length) return
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      setQ({ ...q, k: (q.k + (e.key === 'ArrowDown' ? 1 : found.length - 1)) % found.length })
    }
    if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); pick(found[q.k] ?? found[0]) }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setQ(null) }
  }
  const onClick = (e: React.MouseEvent) => {
    const li = (e.target as Element).closest('ul.check > li')
    if (!reader && li && e.clientX - li.getBoundingClientRect().left < 2) { li.classList.toggle('done'); save() }
  }

  return (
    <div className="ed-wrap">
      <div ref={el} className="rt ed" contentEditable suppressContentEditableWarning role="textbox" aria-multiline="true"
        aria-label="Note" data-ph="Take a note… #tag, @ to link an event, a period or a path"
        onInput={onInput} onKeyDown={onKeyDown} onClick={onClick} onBlur={() => setTimeout(() => setQ(null), 120)}
        onPaste={e => { e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain')) }} />
      {q && found.length > 0 && (
        <ul className="mention" style={{ left: q.x, top: q.y }} role="listbox">
          {found.map((it, k) => (
            <li key={it.ref} role="option" aria-selected={k === q!.k} style={{ '--l': it.color, '--i': k }}
              onMouseDown={e => { e.preventDefault(); pick(it) }}>
              <i>{it.emoji}</i><span>{it.name}</span><small>{it.kind}{it.date ? ' · ' + it.date : ''}</small>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

// Heading, subheading, plain; bold, italic, underline; list, checklist. The note's own text keeps the focus.
function Tools({ ed }: { ed: RefObject<HTMLDivElement | null> }) {
  const run = (cmd: string, v?: string) => {
    ed.current!.focus()
    if (cmd === 'check') {
      document.execCommand('insertUnorderedList')
      blockOf(getSelection()!.anchorNode!).closest('ul')?.classList.toggle('check', true)
    } else document.execCommand(cmd, false, v)
    ed.current!.dispatchEvent(new Event('input', { bubbles: true }))
  }
  const T = ({ cmd, v, label, children }: { cmd: string; v?: string; label: string; children: ReactNode }) => (
    <button type="button" title={label} aria-label={label} onMouseDown={e => e.preventDefault()} onClick={() => run(cmd, v)}>{children}</button>
  )
  return (
    <span className="tools">
      <T cmd="formatBlock" v="h3" label="Heading"><b>H1</b></T>
      <T cmd="formatBlock" v="h4" label="Subheading"><b>H2</b></T>
      <T cmd="formatBlock" v="div" label="Normal text">Aa</T>
      <T cmd="bold" label="Bold"><b>B</b></T>
      <T cmd="italic" label="Italic"><i>I</i></T>
      <T cmd="underline" label="Underline"><u>U</u></T>
      <T cmd="insertUnorderedList" label="List"><Icon d={I.list} /></T>
      <T cmd="check" label="Checklist"><Icon d={I.check} /></T>
    </span>
  )
}

function Actions({ n, api, after = () => {} }: { n: Note; api: NotesApi; after?: () => void }) {
  const [paint, setPaint] = useState(false)
  if (paint) {
    return (
      <span className="acts swatches" onMouseLeave={() => setPaint(false)}>
        {COLORS.map((c, i) => (
          <button key={c || 'none'} className="sw" style={{ '--sw': c || '#1b1e22', '--i': i }} aria-pressed={(n.color ?? '') === c}
            aria-label={c ? `Colour ${c}` : 'No colour'} onClick={e => { e.stopPropagation(); api.edit(n.id, { color: c }); setPaint(false) }} />
        ))}
      </span>
    )
  }
  const A = ({ d, label, on }: { d: string; label: string; on: () => void }) => (
    <button title={label} aria-label={label} onClick={e => { e.stopPropagation(); on() }}><Icon d={d} /></button>
  )
  return (
    <span className="acts">
      <A d={I.color} label="Colour" on={() => setPaint(true)} />
      <A d={n.arch ? I.unarchive : I.archive} label={n.arch ? 'Unarchive' : 'Archive'} on={() => { after(); api.archive(n.id, !n.arch) }} />
      <A d={I.copy} label="Make a copy" on={() => api.copy(n)} />
      <A d={I.trash} label="Delete" on={() => { after(); api.drop(n.id) }} />
    </span>
  )
}

// An agent's heads-up along the top of the note: its face, then the line, which runs only when it does not fit.
function Bubble({ hu }: { hu: HeadsUp }) {
  const from = usePeople()[hu.by]
  const box = useRef<HTMLSpanElement>(null!), line = useRef<HTMLSpanElement>(null!)
  const [run, setRun] = useState(false)
  useLayoutEffect(() => {
    const o = new ResizeObserver(() => setRun(line.current.offsetWidth > box.current.clientWidth))
    o.observe(box.current)
    o.observe(line.current)
    return () => o.disconnect()
  }, [])
  return (
    <p className={`bubble${run ? ' run' : ''}`} style={{ '--d': `${Math.max(6, hu.text.length * 0.17)}s` }}>
      <Face {...from} />
      <span className="win" ref={box}><span className="belt"><span ref={line}>{hu.text}</span>{run && <span aria-hidden="true">{hu.text}</span>}</span></span>
    </p>
  )
}

// The note being dragged; only one at a time.
let dragged: number | null = null

// A tile: the note as you read it. Checkboxes, tags and chips answer right on the tile; the rest opens it.
// Pressed, it tilts toward the finger, like a Metro tile. Held and moved, it drags (not its text) to a new place.
function Tile({ n, api, open, onRef, onTag, named }: { n: Note; api: NotesApi; open: (id: number) => void; onRef: (r: string) => void; onTag?: (t: string) => void; named?: boolean }) {
  // The icons and the strip around them are not the note: a press there neither tilts the tile (the icon would
  // move from under the finger) nor opens it.
  const onTools = (e: React.SyntheticEvent) => !!(e.target as Element).closest('button, .acts')
  const press = (e: React.PointerEvent<HTMLElement>) => {
    if (onTools(e)) return
    const r = e.currentTarget.getBoundingClientRect()
    e.currentTarget.style.setProperty('--tx', `${((e.clientY - r.top) / r.height - 0.5) * -10}deg`)
    e.currentTarget.style.setProperty('--ty', `${((e.clientX - r.left) / r.width - 0.5) * 10}deg`)
    e.currentTarget.classList.add('press')
  }
  const lift = (e: React.PointerEvent<HTMLElement>) => e.currentTarget.classList.remove('press')
  const click = (e: React.MouseEvent<HTMLElement>) => {
    const at = e.target as Element
    if (onTools(e)) return
    const ref = at.closest<HTMLElement>('.ref'), tag = at.closest<HTMLElement>('.tag'), li = at.closest('ul.check > li')
    if (ref) return onRef(ref.dataset.ref!)
    if (tag && onTag) return onTag(tag.dataset.tag!.toLowerCase())
    if (li && e.clientX - li.getBoundingClientRect().left < 2) {
      const i = [...e.currentTarget.querySelectorAll('ul.check > li')].indexOf(li)
      const t = document.createElement('template')
      t.innerHTML = n.html
      t.content.querySelectorAll('ul.check > li')[i]?.classList.toggle('done')
      return api.edit(n.id, { html: t.innerHTML })
    }
    open(n.id)
  }
  const hu = n.hu && !n.hu.seen ? n.hu : undefined, folk = usePeople()
  return (
    <article className={`tile${n.pin ? ' pinned' : ''}${hu ? ' unread' : ''}`} tabIndex={0}
      aria-label={(n.title || textOf(n.html).slice(0, 60)) + (hu ? `. Heads-up from ${folk[hu.by]?.name ?? 'an agent'}: ${hu.text}` : '')}
      style={{ '--c': n.color || undefined, viewTransitionName: named ? vtName(n.id) : undefined }}
      onPointerDown={press} onPointerUp={lift} onPointerLeave={lift} onClick={click}
      draggable={!reader}
      onDragStart={e => { dragged = n.id; e.currentTarget.classList.remove('press'); e.currentTarget.classList.add('drag'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', n.title || textOf(n.html).trim()) }}
      onDragEnd={e => { dragged = null; e.currentTarget.classList.remove('drag') }}
      onDragOver={e => { if (dragged != null && dragged !== n.id) { e.preventDefault(); e.currentTarget.classList.add('over') } }}
      onDragLeave={e => e.currentTarget.classList.remove('over')}
      onDrop={e => { e.preventDefault(); e.currentTarget.classList.remove('over'); if (dragged != null) api.move(dragged, n.id) }}
      onKeyDown={e => e.key === 'Enter' && e.target === e.currentTarget && open(n.id)}>
      {hu && <Bubble key={hu.at} hu={hu} />}
      {n.title && <h3>{n.title}</h3>}
      <div className="rt" dangerouslySetInnerHTML={{ __html: deco(n.html) }} />
      {!reader && !n.arch && (
        <button className="pin" aria-pressed={!!n.pin} title={n.pin ? 'Unpin' : 'Pin'} aria-label={n.pin ? 'Unpin' : 'Pin'}
          onClick={e => { e.stopPropagation(); api.pin(n.id) }}><Icon d={I.pin} /></button>
      )}
      {!reader && <Actions n={n} api={api} />}
    </article>
  )
}

// What happened to the note (server: note_log): the heads-ups it had, and between them who edited what.
interface Past { id: number; at: number; by: string; by_id: string | null; did: string; changed: Record<string, unknown>; heads_up?: string }
function Log({ n, label }: { n: Note; label: ReactNode }) {
  const pop = useRef<HTMLDivElement>(null!), folk = usePeople()
  const [past, setPast] = useState<Past[] | null>(null)
  const show = (e: React.MouseEvent) => {
    const r = e.currentTarget.getBoundingClientRect()
    Object.assign(pop.current.style, { right: `${Math.max(8, innerWidth - r.right)}px`, bottom: `${innerHeight - r.top + 6}px`, maxHeight: `${Math.min(420, r.top - 20)}px` })
    server(`notes/${n.id}/history`).catch(() => [ // no server (the static demo, the reader): what the note itself knows
      ...(n.hu ? [{ id: 1, at: n.hu.at / 1000, by_id: n.hu.by, did: 'changed', changed: {}, heads_up: n.hu.text }] : []),
      ...(n.by && n.by !== n.hu?.by ? [{ id: 0, at: n.at / 1000, by_id: n.by, did: 'changed', changed: { text: 0 } }] : []),
    ]).then(setPast)
  }
  // One line for a run of edits by the same writer; a reading is not news.
  const rows = (past ?? []).filter(p => p.heads_up || p.did !== 'changed' || Object.keys(p.changed).length)
    .filter((p, i, ps) => p.heads_up || p.did !== 'changed' || !i || ps[i - 1].by_id !== p.by_id || !!ps[i - 1].heads_up)
  return (
    <>
      <button className="edited" popoverTarget={`log-${n.id}`} title="What happened to this note" onClick={show}>{label}</button>
      <div ref={pop} id={`log-${n.id}`} popover="auto" className="log" aria-label="History of this note">
        <h4>History</h4>
        {past && !rows.length && <p>Nothing recorded yet.</p>}
        <ol>
          {rows.map(p => {
            const who = folk[p.by_id ?? ''], mine = p.by_id === 'me'
            return (
              <li key={p.id} className={p.heads_up ? 'hu' : undefined}>
                <Face {...(who ?? { name: p.by })} />
                <p>{p.heads_up && <b>{p.heads_up}</b>}
                  <small>{mine ? 'You' : who?.name ?? p.by}{!p.heads_up && ` ${p.did === 'changed' ? `edited the ${Object.keys(p.changed).join(', ')}` : `${p.did} the note`}`} · {when(p.at * 1000)}</small></p>
              </li>
            )
          })}
        </ol>
      </div>
    </>
  )
}

// The note open, over everything: title, text, tools, the same actions as its tile.
function Sheet({ n, api, refs, onRef, close }: { n: Note; api: NotesApi; refs: Ref[]; onRef: (r: string) => void; close: () => void }) {
  const d = useRef<HTMLDialogElement>(null), ed = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => { d.current!.showModal() }, [])
  const shut = () => d.current?.open && d.current.close()
  // First time in: the heads-up is on top. Next times: at the bottom right, until you are the one who edits.
  const folk = usePeople()
  const { hu, by } = n, agent = by && by !== 'me' ? folk[by]?.name ?? 'an agent' : ''
  const last = hu?.seen && (agent || hu.at >= n.at) ? hu : undefined
  return (
    <dialog ref={d} className="sheet-note" style={{ '--c': n.color || undefined }}
      onClose={() => { api.tidy(n.id); api.seen(n.id); close() }} onClick={e => e.target === d.current && shut()}>
      {hu && !hu.seen && <Bubble key={hu.at} hu={hu} />}
      <div className="in">
        <input readOnly={reader} className="nt" value={n.title} placeholder="Title" aria-label="Title" onChange={e => api.edit(n.id, { title: e.target.value })} />
        {reader ? <div className="rt" dangerouslySetInnerHTML={{ __html: deco(n.html) }} /> : <Editor html={n.html} set={html => api.edit(n.id, { html })} refs={refs} edRef={ed} autoFocus={!n.html || n.html.startsWith('<span class="ref"')} />}
        <p className="refs">{refsIn(n.html).map(r => refs.find(x => x.ref === r)).filter(Boolean).map(r => (
          <button key={r!.ref} className="ref" style={{ '--l': r!.color }} onClick={() => { shut(); onRef(r!.ref) }}>{r!.emoji} {r!.name} →</button>
        ))}</p>
      </div>
      <footer>
        {!reader && <Tools ed={ed} />}
        {!reader && <Actions n={n} api={api} after={shut} />}
        <Log n={n} label={<>
          {last && <><Face {...folk[last.by]} /><q>{last.text}</q></>}
          <span>Edited {by && `by ${agent || 'you'} · `}{when(n.at)}</span>
        </>} />
        <button className="shut" onClick={shut}>Close</button>
      </footer>
    </dialog>
  )
}

// The page: the notes, and at the right a link to the archive. Opening the archive slides the whole board left,
// Taking a note (the + in the middle) and the archive (on the right) are in the app bar, through its slots.
export function NoteBoard({ api, refs, onRef, slots, open }: { api: NotesApi; refs: Ref[]; onRef: (r: string) => void; slots: { act: HTMLElement | null; end: HTMLElement | null }; open: boolean }) {
  const [arch, setArch] = useState(false)
  const [tag, setTag] = useState<string | null>(null)
  const [openId, setOpenId] = useState<number | null>(null)
  const sheet = api.notes.find(n => n.id === openId)
  // The heads-ups wait for the first time the page is open, so you see them come.
  const [seen, setSeen] = useState(open)
  useEffect(() => { if (open) setSeen(true) }, [open])
  useLayoutEffect(holdColumns, [api.notes, tag, arch])
  const turn = (a: boolean) => { setArch(a); setTag(null) }

  const panel = (mine: boolean) => {
    const live = api.notes.filter(n => !!n.arch === mine)
    const counts: Record<string, number> = {}
    for (const n of live) for (const t of tagsOf(n.html)) counts[t] = (counts[t] ?? 0) + 1
    const shown = live.filter(n => !tag || tagsOf(n.html).includes(tag))
    const groups: [string, Note[]][] = mine ? [['', shown]] : [['Pinned', shown.filter(n => n.pin)], ['Others', shown.filter(n => !n.pin)]]
    const both = groups.filter(g => g[1].length).length > 1
    return (
      <div className="panel" inert={mine !== arch}>
        {Object.keys(counts).length > 0 && (
          <p className="tags">
            {Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([t, c]) => (
              <button key={t} aria-pressed={tag === t} onClick={() => vt(() => setTag(tag === t ? null : t))}>#{t}<small>{c}</small></button>
            ))}
          </p>
        )}
        {!shown.length && (mine || tag) && <p className="empty">{mine ? 'Archived notes appear here.' : `No notes with #${tag}.`}</p>}
        {groups.map(([label, ns]) => ns.length > 0 && (
          <section key={label || 'all'}>
            {both && <h4 className="group">{label}</h4>}
            <div className="tiles">
              {ns.map(n => <Tile key={n.id} n={n} api={api} open={setOpenId} onRef={onRef} onTag={t => vt(() => setTag(t))} named={n.id !== openId && mine === arch} />)}
            </div>
          </section>
        ))}
      </div>
    )
  }

  return (
    <div className={`board${arch ? ' arch' : ''}${seen ? '' : ' wait'}`}>
      <div className="track">
        {panel(false)}
        {panel(true)}
      </div>
      {sheet && <Sheet key={sheet.id} n={sheet} api={api} refs={refs} onRef={onRef} close={() => setOpenId(null)} />}
      {open && slots.end && createPortal(
        <nav aria-label="Notes"><button onClick={() => turn(!arch)} aria-pressed={arch}>archive <small>{api.notes.filter(n => n.arch).length || ''}</small></button></nav>, slots.end)}
      {!reader && open && !arch && slots.act && createPortal(
        <button className="add" aria-label="Take a note" title="Take a note" onClick={() => setOpenId(api.add({ html: tag ? `#${tag}&nbsp;` : '' }))}>
          <i aria-hidden="true" />
        </button>, slots.act)}
    </div>
  )
}

// In an event: a link to its notes, which open over the line; a new note there starts linked to it.
export function Attached({ it, api, refs, onRef }: { it: Ref; api: NotesApi; refs: Ref[]; onRef: (r: string) => void }) {
  const [list, setList] = useState(false)
  const [openId, setOpenId] = useState<number | null>(null)
  const d = useRef<HTMLDialogElement>(null!)
  useLayoutEffect(() => { if (list) { d.current.showModal(); holdColumns() } }, [list])
  const ns = api.notes.filter(n => refsIn(n.html).includes(it.ref))
  const sheet = api.notes.find(n => n.id === openId)
  const seed = () => `<span class="ref" contenteditable="false" data-ref="${it.ref}" style="--l: ${it.color}">${esc(`${it.emoji ?? ''} ${it.name}`.trim())}</span>&nbsp;`
  return (
    <>
      <button className="notes-link" onClick={() => setList(true)}>
        {ns.length ? `${ns.length} note${ns.length > 1 ? 's' : ''}` : 'No notes yet'} <span aria-hidden="true">→</span>
      </button>
      {list && (
        <dialog ref={d} className="attached" onClose={() => setList(false)} onClick={e => e.target === d.current && d.current.close()}>
          <header>
            <h3>Notes on <span className="ref" style={{ '--l': it.color }}>{it.emoji} {it.name}</span></h3>
            {!reader && <button className="t" onClick={() => setOpenId(api.add({ html: seed() }))}>+ Note</button>}
            <button className="shut" onClick={() => d.current.close()}>Close</button>
          </header>
          {ns.length ? <div className="tiles">{ns.map(n => <Tile key={n.id} n={n} api={api} open={setOpenId} onRef={r => { d.current.close(); onRef(r) }} />)}</div>
            : <p className="empty">No notes on this event yet. Write one, or link it from any note with @.</p>}
        </dialog>
      )}
      {sheet && <Sheet key={sheet.id} n={sheet} api={api} refs={refs} onRef={onRef} close={() => setOpenId(null)} />}
    </>
  )
}

// The note's last word: what just happened, and a way back. A popover, so it sits above any open note.
export function Toast({ api }: { api: NotesApi }) {
  const el = useRef<HTMLDivElement>(null!)
  useEffect(() => { if (api.toast) { el.current.hidePopover?.(); el.current.showPopover?.() } }, [api.toast?.k])
  if (!api.toast) return null
  return (
    <div ref={el} popover="manual" className="toast" key={api.toast.k} role="status">
      {api.toast.text}<button onClick={api.undo}>Undo</button>
    </div>
  )
}
