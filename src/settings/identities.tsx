import { useEffect, useState } from 'react'
import { FacePicker } from '../faces.tsx'
import { api } from '../storage.ts'
import './identities.css'

// Settings › Identities: who may read and change Lines (you, and each agent or tunnel with its own key),
// and Activity: every change, and who made it. Keys are shown once; the server keeps only their hash.
const when = (t: number | null) => (t ? new Date(t * 1000).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit' }) : 'never')

// What the server answers (lines_server.py: identities, history).
interface Key { hint: string; revoked_at: number | null; last_used_at: number | null }
interface Identity { id: string; name: string; type: string; pic: string | null; keys: Key[] }
interface Change { id: number; at: string; by: string; doc: string; summary: string[] }

export function Identities({ open }: { open: boolean }) {
  const [ids, setIds] = useState<Identity[]>([])
  const [me, setMe] = useState<string | null>(null)
  const [log, setLog] = useState<Change[]>([])
  const [shown, setShown] = useState<{ name: string; key: string } | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [type, setType] = useState('agent')
  const load = () => Promise.all([api('identities'), api('history?limit=30')])
    .then(([i, h]) => { setIds(i.identities); setMe(i.me); setLog(h); setErr(null) }, e => setErr(e.message))
  useEffect(() => {
    if (!open) return
    load()
    const t = setInterval(load, 10000)
    return () => clearInterval(t)
  }, [open])
  const act = (path: string, body?: unknown, name?: string) => api(path, body ?? {}).then(r => { if (r.key) setShown({ name: name!, key: r.key }); return load() }, e => setErr(e.message))

  return (
    <>
      <section className="idents">
        <h3>Identities</h3>
        <div>
          <p className="note">Each agent or tunnel gets its own key, so every change says who made it. Press a face to change it; agents can choose their own. Agents connect to <code>http://127.0.0.1:8772/mcp</code> with the header <code>Authorization: Bearer</code> and their key.</p>
          {err && <p className="note err" role="alert">{err}</p>}
          {shown && (
            <div className="shown" role="status">
              <p>Key for <b>{shown.name}</b>. It is shown only now: copy it into the agent's settings.</p>
              <input readOnly value={shown.key} aria-label={`Key for ${shown.name}`} onFocus={e => e.target.select()} />
              <button className="addpath" onClick={() => navigator.clipboard.writeText(shown.key)}>Copy</button>
              <button className="addpath" onClick={() => setShown(null)}>Done</button>
            </div>
          )}
          <ul className="rows">
            {ids.map(i => {
              const live = i.keys.find(k => !k.revoked_at)
              const used = Math.max(0, ...i.keys.map(k => k.last_used_at ?? 0))
              return (
                <li key={i.id} className="irow-id">
                  <FacePicker id={i.id} name={i.name} pic={i.pic} done={load} />
                  <input className="cname" defaultValue={i.name} aria-label="Identity name"
                    onBlur={e => e.target.value.trim() && e.target.value !== i.name && act(`identities/${i.id}/rename`, { name: e.target.value })}
                    onKeyDown={e => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
                  <small className="kind">{i.type}{i.id === me ? ' · this app' : ''}</small>
                  <small>{live ? `key …${live.hint}` : 'no key'} · used {when(used || null)}</small>
                  {i.id !== me ? (
                    <span className="acts">
                      <button onClick={() => act(`identities/${i.id}/key`, {}, i.name)}>{live ? 'New key' : 'Give a key'}</button>
                      {live && <button onClick={() => confirm(`Revoke ${i.name}'s key? It stops working at once.`) && act(`identities/${i.id}/revoke`)}>Revoke</button>}
                    </span>
                  ) : <span />}
                </li>
              )
            })}
          </ul>
          <form className="addid" onSubmit={e => {
            e.preventDefault()
            const input = (e.target as HTMLFormElement & { name: HTMLInputElement }).name
            const name = input.value.trim()
            if (name) act('identities', { name, type }, name).then(() => (input.value = ''))
          }}>
            <input name="name" placeholder="Name, e.g. Codex" aria-label="New identity name" />
            <span className="seg" role="group" aria-label="Type">
              {['agent', 'user'].map(t => <button type="button" key={t} aria-pressed={type === t} onClick={() => setType(t)}>{t[0].toUpperCase() + t.slice(1)}</button>)}
            </span>
            <button className="addpath">+ Identity</button>
          </form>
        </div>
      </section>
      <section>
        <h3>Activity</h3>
        <div>
          <p className="note">The last changes to your paths, events, periods and notes, and who made them.</p>
          <ol className="activity">
            {log.map(h => (
              <li key={h.id}>
                <small>{new Date(h.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</small>
                <b>{h.by}</b>
                <span>{h.summary.slice(0, 3).join('; ') || h.doc}{h.summary.length > 3 && ` … and ${h.summary.length - 3} more`}</span>
              </li>
            ))}
          </ol>
        </div>
      </section>
    </>
  )
}
