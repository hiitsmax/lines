import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import FACES from './faces.json'
import { api, onPeople, people } from './storage.ts'

// The face of whoever writes in Lines, you ('me') or an agent: an icon of the set (faces.json, the same names agents
// pick from), an image of their own, or the initial of the name.
export const usePeople = () => useSyncExternalStore(onPeople, people)

export function Face({ pic, name }: { pic?: string | null; name?: string }) {
  const icon = pic ? (FACES as Record<string, string[]>)[pic] : undefined
  return (
    <span className="face" title={name} style={icon && { background: icon[0] }}>
      {icon ? <svg viewBox="0 0 24 24" aria-hidden="true"><path d={icon[1]} /></svg>
        : pic?.startsWith('data:image/') ? <img src={pic} alt="" /> : name?.[0] ?? '?'}
    </span>
  )
}

// Any image, cut to a 128 px square: small enough to keep with the identity.
async function shrink(f: File) {
  const b = await createImageBitmap(f), side = Math.min(b.width, b.height), c = document.createElement('canvas')
  c.width = c.height = 128
  const x = c.getContext('2d')!
  x.fillStyle = '#0e1012' // a JPEG has no transparency
  x.fillRect(0, 0, 128, 128)
  x.drawImage(b, (b.width - side) / 2, (b.height - side) / 2, side, side, 0, 0, 128, 128)
  return c.toDataURL('image/jpeg', 0.85)
}

// Settings › Identities: a press on a face opens the set.
export function FacePicker({ id, name, pic, done }: { id: string; name: string; pic: string | null; done: () => void }) {
  const [open, setOpen] = useState(false)
  const [err, setErr] = useState('')
  const d = useRef<HTMLDialogElement>(null)
  useEffect(() => { if (open) d.current!.showModal() }, [open])
  const pick = async (p: string | Promise<string>) => {
    try { await api(`identities/${id}/pic`, { pic: await p }); done(); d.current!.close() } catch (e) { setErr(e instanceof DOMException ? 'This file is not an image that the app can read.' : (e as Error).message) }
  }
  return (
    <>
      <button className="face-btn" aria-label={`Picture of ${name}`} title="Change the picture" onClick={() => { setErr(''); setOpen(true) }}><Face pic={pic} name={name} /></button>
      {open && (
        <dialog ref={d} className="faces" onClose={() => setOpen(false)} onClick={e => e.target === d.current && d.current.close()}>
          <h4>Picture of {name}</h4>
          <div>
            {Object.keys(FACES).map(k => <button key={k} aria-label={k} title={k} aria-pressed={pic === k} onClick={() => pick(k)}><Face pic={k} /></button>)}
          </div>
          {err && <p role="alert">{err}</p>}
          <footer>
            <label>Upload an image<input type="file" accept="image/*" onChange={e => e.target.files?.[0] && pick(shrink(e.target.files[0]))} /></label>
            <button onClick={() => d.current!.close()}>Close</button>
          </footer>
        </dialog>
      )}
    </>
  )
}
