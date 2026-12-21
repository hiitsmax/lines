import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'

// /api/* goes to Lines' server with the owner's key, as the Vite proxy does: the key never reaches the page.
// Next listens on 127.0.0.1 only; Tailscale Serve is the way in and sets Tailscale-User-Login, which must be
// exactly the owner. X-Path: 1 (sent by src/storage.ts) is a custom header, so other sites cannot forge it.
const KEY = process.env.LINES_KEY_FILE ?? ['lines', 'path'].map(d => `${homedir()}/.config/${d}/user.key`).find(f => existsSync(f)) ?? ''
const OWNER = process.env.LINES_OWNER?.trim().toLowerCase()
const UPSTREAM = process.env.LINES_UPSTREAM ?? 'http://127.0.0.1:8771'
// Writes only from the PWA's own address (scripts/iphone.sh sets it); the server then sees a local Origin.
const ORIGIN = process.env.LINES_ORIGIN
// The Mac app (scripts/mac) opens Next directly at this address. Tailscale Serve forwards any Host the client
// sends but always sets X-Forwarded-For to the tailnet address (100.x); Next fills it with the socket's address
// only when it is missing. So a loopback X-Forwarded-For means this Mac, not the tailnet; the exact Host refuses
// DNS rebinding.
const LOCAL = `127.0.0.1:${process.env.LINES_PORT ?? 8797}`
const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1'])

async function proxy(req: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const h = req.headers
  const local = h.get('host') === LOCAL && LOOPBACK.has(h.get('x-forwarded-for') ?? '') && !h.has('tailscale-headers-info')
  const login = h.get('tailscale-user-login')?.trim().toLowerCase() // two values come joined: refused
  if (!local && (!OWNER || login !== OWNER)) return new Response('Apri Lines con il tuo account Tailscale.', { status: 403 })
  if (h.get('x-path') !== '1') return new Response('Forbidden', { status: 403 })
  const origin = local ? `http://${LOCAL}` : ORIGIN
  if (req.method !== 'GET' && (!origin || h.get('origin') !== origin)) return new Response('Forbidden', { status: 403 })
  const { path } = await params
  try {
    const r = await fetch(`${UPSTREAM}/api/${path.map(encodeURIComponent).join('/')}${new URL(req.url).search}`, {
      method: req.method,
      headers: { 'x-path': '1', origin: 'http://127.0.0.1', 'content-type': req.headers.get('content-type') ?? 'application/json',
        authorization: `Bearer ${readFileSync(/*turbopackIgnore: true*/ KEY, 'utf8').trim()}` },
      body: req.method === 'POST' ? await req.arrayBuffer() : undefined,
    })
    return new Response(r.body, { status: r.status,
      headers: { 'content-type': r.headers.get('content-type') ?? 'application/json', 'cache-control': 'private, no-store' } })
  } catch {
    return Response.json({ error: 'Lines non è raggiungibile sul Mac' }, { status: 503 })
  }
}

export { proxy as GET, proxy as POST }
