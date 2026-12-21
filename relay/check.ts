// Run: node relay/check.ts   (npm test runs it). Synthetic demo data only, in a temp dir.
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { createServer } from 'node:net'
import { makeDemoStore } from './fixture.ts'

const dir = mkdtempSync(tmpdir() + '/lines-relay-')
const db = dir + '/path.db', env = dir + '/conf/relay.env'
makeDemoStore(db, 7)
const run = (...a: string[]) => execFileSync(process.execPath, ['--no-warnings', new URL('./export.ts', import.meta.url).pathname, ...a],
  { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })

// The export: header, records, and the same text twice.
const text = run('-', db)
const rows = text.trimEnd().split('\n').map(l => l.split('\t'))
assert.deepEqual(rows[0].slice(2), ['store', '2'], 'T record')
assert.ok(rows[1][1] === 'kinds' && rows[2][1] === 'open', 'S records')
const P = rows.filter(r => r[0] === 'P'), E = rows.filter(r => r[0] === 'E')
assert.equal(P.length, 19, 'paths')
assert.equal(E.length, 129, 'events')
assert.ok(E.every((r, i) => !i || E[i - 1][1] >= r[1]), 'newest first')
assert.ok(E.every(r => r.length === 7 && r[5].split(',').every(i => +i >= 0 && +i < P.length)), 'event fields and path indexes')
assert.equal(run('-', db), text, 'same store, same text')
assert.equal(rows[0][2] === 'store' && run('-', dir + '/none.db').split('\t')[2], 'demo', 'no store file: the demo')
console.log('ok export', P.length, 'paths,', E.length, 'events')

// The relay: 401 without or with a wrong token, 200 with the right one; the env file is made with mode 600.
const port = await new Promise<number>(ok => { const s = createServer().listen(0, '127.0.0.1', () => { const p = (s.address() as any).port; s.close(() => ok(p)) }) })
const relay = spawn(process.execPath, ['--no-warnings', new URL('./relay.ts', import.meta.url).pathname],
  { env: { ...process.env, LINES_DB: db, LINES_ENV: env, LINES_PORT: String(port) }, stdio: ['ignore', 'pipe', 'inherit'] })
try {
  await new Promise<void>((ok, fail) => { relay.on('exit', () => fail(new Error('relay exited'))); relay.stdout.on('data', d => String(d).includes('lines-relay on') && ok()) })
  assert.equal(statSync(env).mode & 0o777, 0o600, 'env file mode 600')
  const token = readFileSync(env, 'utf8').match(/^LINES_TOKEN=(.{32,})$/m)![1]
  const get = (path: string, auth?: string) => fetch(`http://127.0.0.1:${port}${path}`, { headers: auth ? { authorization: auth } : {} })
  assert.equal((await get('/health')).status, 200, 'health needs no token')
  assert.equal((await get('/lines')).status, 401, 'no token')
  assert.equal((await get('/lines', 'Bearer ' + token.slice(1) + 'x')).status, 401, 'wrong token')
  assert.equal((await get('/lines', 'Basic ' + token)).status, 401, 'wrong scheme')
  const r = await get('/lines', 'Bearer ' + token)
  assert.equal(r.status, 200, 'right token')
  assert.equal(r.headers.get('x-lines-version'), '7', 'version = audit id')
  assert.equal(await r.text(), text, 'the relay serves the export')
  assert.equal((await get('/other', 'Bearer ' + token)).status, 404, 'other paths')
  console.log('ok relay auth: 401, 401, 401, 200')
} finally { relay.kill() }
