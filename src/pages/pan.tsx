import { useEffect, useState, type ReactNode } from 'react'

// ?rec in the address: every wheel event and every paging decision is kept, to save as a file and read what a
// real trackpad sends. Nothing is kept without it.
export const REC: object[] | null = new URLSearchParams(location.search).has('rec') ? [] : null
export const rec = (type: string, o: object) => REC?.push({ t: +performance.now().toFixed(1), type, pan: +PAN.toFixed(3), ...o })
// Where the pages are, and the only elements a swipe moves. --pan is set on each of them, never on <html>:
// a change on the root would restyle all of the line's thousands of elements every frame.
export let PAN = 0
const MOVERS = 'main.home .wrap, main.home .ghost, .page, .page-ghost'
export const setPanVar = (p: number) => { PAN = p; for (const el of document.querySelectorAll<HTMLElement>(MOVERS)) el.style.setProperty('--pan', String(p)) }
export function RecBadge() {
  const [n, setN] = useState(0)
  useEffect(() => { const i = setInterval(() => setN(REC!.length), 300); return () => clearInterval(i) }, [])
  const save = () => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([JSON.stringify({ ua: navigator.userAgent, w: innerWidth, h: innerHeight, dpr: devicePixelRatio, log: REC })], { type: 'application/json' }))
    a.download = `swipe-log-${new Date().toISOString().slice(11, 19).replace(/:/g, '')}.json`
    a.click()
  }
  return (
    <div className="rec">
      <i aria-hidden="true" />{n} events
      <button onClick={save}>Save</button>
      <button onClick={() => { REC!.length = 0; setN(0) }}>Clear</button>
    </div>
  )
}

export function Page({ at, name, open, children }: { at: number; name: string; open: boolean; children: ReactNode }) {
  return (
    <>
      <p className="ghost page-ghost" style={{ '--x': `var(--x${at})`, '--at': at }} aria-hidden="true">{name}</p>
      <section className={`page ${name}`} style={{ '--at': at }} aria-label={name} aria-hidden={!open} inert={!open}>{children}</section>
    </>
  )
}
