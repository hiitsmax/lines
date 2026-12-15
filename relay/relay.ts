// Lines relay for the Nokia 301 (phone/). Read only, for now.
//   node relay/relay.ts          127.0.0.1:8775 (LINES_PORT), behind its own Cloudflare quick tunnel (start.sh)
// GET /lines with "Authorization: Bearer <LINES_TOKEN>" (the env file) → the export text of the store (LINES_DB, read only).
// X-Lines-Version = the store's audit id. The export runs in a child process (export.ts), again only when the store
// or the day changed: model.ts fixes TODAY and its state at import, so a long-lived process would go stale after midnight.
// Never exposes the Lines server (8771/8772) itself.
// ponytail: phone edits later go through the server API with the phone's own identity (audited).
import http from 'node:http'
import { execFile } from 'node:child_process'
import { timingSafeEqual } from 'node:crypto'
import { DB, version } from './db.ts'
import { loadToken } from './env.ts'

const PORT = Number(process.env.LINES_PORT ?? 8775)
const EXPORT = new URL('./export.ts', import.meta.url).pathname
const TOKEN = Buffer.from(loadToken())

const exportText = () => new Promise<string>((ok, fail) =>
  execFile(process.execPath, ['--no-warnings', EXPORT, '-', DB], { maxBuffer: 8 << 20 }, (err, out, log) => err ? fail(err) : (console.log(log.trim()), ok(out))))

let cache = { key: '', text: '' }
const authorized = (req: http.IncomingMessage) => {
  const [scheme, token = ''] = (req.headers.authorization ?? '').split(' ')
  const t = Buffer.from(token)
  return scheme?.toLowerCase() === 'bearer' && t.length === TOKEN.length && timingSafeEqual(t, TOKEN)
}

http.createServer(async (req, res) => {
  const send = (code: number, body: string, headers: Record<string, string> = {}) => {
    res.writeHead(code, { 'content-type': 'text/plain; charset=utf-8', ...headers })
    res.end(body)
  }
  try {
    const path = new URL(req.url ?? '/', 'http://x').pathname
    if (path === '/health') return send(200, '{"status":"ok","service":"lines-relay"}', { 'content-type': 'application/json' })
    if (path !== '/lines' || req.method !== 'GET') return send(404, 'not found\n')
    if (!authorized(req)) return send(401, 'invalid or missing token\n', { 'www-authenticate': 'Bearer' })
    const v = version(DB), key = v + '/' + new Date().toLocaleDateString('sv')
    if (cache.key !== key) cache = { key, text: await exportText() }
    console.log(new Date().toISOString(), 'GET /lines', 'version', v, Buffer.byteLength(cache.text), 'bytes')
    send(200, cache.text, { 'x-lines-version': String(v) })
  } catch (e) {
    console.error(new Date().toISOString(), e)
    send(500, 'export failed\n')
  }
}).listen(PORT, '127.0.0.1', () => console.log('lines-relay on 127.0.0.1:' + PORT))
