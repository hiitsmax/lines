// Run: node check.mjs
import assert from 'node:assert/strict'
await (await import('../src/storage.ts')).demo() // the fictional demo life
const { buildView, branches, EVENTS, periodsOf } = await import('../src/model.ts')

const root = buildView([])
const stops = root.rows.filter(r => !r.oggi)
assert.equal(root.cols.length, 1)
assert.ok(stops.every(r => r.grain === 'q'), 'root groups by quarter')
assert.equal(new Set(stops.flatMap(r => r.events.map(e => e.id))).size, EVENTS.length, 'every event on the line')

const vita = buildView(['vita'])
const porto = vita.rows.find(r => r.events?.some(e => e.title === 'Client workshop in Porto'))
assert.ok(porto.stations.length >= 2, 'work and travel meet in one row')

const persone = buildView(['vita', 'persone'])
const nozze = persone.rows.find(r => r.events?.some(e => e.title === 'Wedding'))
assert.equal(nozze.stations.length, 3, 'partner + family + friends interchange')
assert.ok(nozze.future && persone.rows[persone.oggi].oggi, 'future after oggi')

const q = stops.find(r => r.events.length > 3)
assert.ok(branches(q.stations[0]).length > 1, 'a season groups several lines')
console.log('ok', stops.length, 'seasons,', vita.rows.length - 1, 'rows in Life')
for (const r of buildView(['vita']).rows.filter(r => !r.oggi))
  assert.equal(new Set(r.stations.map(s => s.ci)).size, r.stations.length, 'one station per line per row')
console.log('ok one stop per line per row')
const sizes = ['y', 'q', 'm', 'e'].map(z => buildView([], z).rows.filter(r => !r.oggi).length)
assert.ok(sizes.every((n, i) => !i || n > sizes[i - 1]), 'each zoom level shows more stops')
assert.equal(sizes[3], EVENTS.length, 'the closest zoom shows every event')
console.log('ok zoom', sizes.join(' < '))
const home = buildView(['vita'], 'e', e => e.w === 3)
assert.ok(home.rows.length > 5 && home.rows.length < 40, 'level 1 shows only milestones')
const ps = periodsOf('studio', [{ id: 'u1', line: 'studio', name: 'x', from: '2021-01-01', to: null }])
for (const a of ps) for (const b of ps) if (a !== b && a.lane === b.lane) assert.ok((a.to ?? '9') < b.from || (b.to ?? '9') < a.from, 'periods in one lane never overlap')
console.log('ok levels and periods', home.rows.length - 1, ps.length)
for (const route of [['vita'], ['vita', 'persone'], ['vita', 'altrove']]) {
  const [g, e] = ['g', 'e'].map(z => buildView(route, z).rows.filter(r => !r.oggi))
  assert.ok(g.length <= e.length, 'moments never outnumber events')
  for (const r of g) assert.equal(new Set(r.stations.map(s => s.ci)).size, r.stations.length, 'one station per line per row')
}
console.log('ok moments in the lines', buildView(['vita'], 'g').rows.length - 1, '<', buildView(['vita'], 'e').rows.length - 1)
const { readFileSync } = await import('node:fs')
const guide = readFileSync(new URL('../server/GUIDE.md', import.meta.url), 'utf8')
for (const agent of ['claude-code', 'codex', 'chatgpt'])
  assert.equal(readFileSync(new URL(`../plugins/${agent}/skills/lines/SKILL.md`, import.meta.url), 'utf8').split('\n---\n\n')[1], guide, `${agent} skill = server/GUIDE.md`)
console.log('ok plugin skills match the guide')
{ // The Today band: today's events by time, newest first, and "You are here" between done and still to come.
  const { setEvents, TODAY } = await import('../src/model.ts')
  const { toDesc, hereAt } = await import('../src/timeline/time.ts')
  const ev = (time, title) => ({ date: TODAY, title, time, lines: ['l-field'] })
  setEvents({ a: ev('08:30', 'Gym'), b: ev('20:00', 'Dinner'), c: ev(undefined, 'Birthday'), d: ev('10:30', 'Call'), e: { ...ev('09:00', 'Later'), date: '2999-01-01' } })
  const desc = toDesc(buildView(['vita'], 'e').rows), name = i => desc[i].oggi ? 'Today' : desc[i].top.title
  assert.deepEqual(desc.map((_, i) => name(i)), ['Later', 'Today', 'Birthday', 'Dinner', 'Call', 'Gym'])
  assert.deepEqual(['07:00', '15:42', '20:00'].map(t => name(hereAt(desc, t))), ['Gym', 'Dinner', 'Birthday'])
  setEvents({}); assert.equal(hereAt(toDesc(buildView(['vita'], 'e').rows), '12:00'), 0, 'an empty day: under Today')
  console.log('ok today band')
}
{ // Trackpad paging (src/paging.ts): one page per sideways swipe, nothing for a scroll, on a simulated clock.
  let now = 0, timers = [], id = 0
  globalThis.setTimeout = (f, ms = 0) => { timers.push({ at: now + ms, f, id: ++id }); return id }
  globalThis.clearTimeout = x => { timers = timers.filter(t => t.id !== x) }
  Date.now = () => now
  const run = until => { for (;;) { timers.sort((a, b) => a.at - b.at); const t = timers[0]; if (!t || t.at > until) break; timers.shift(); now = t.at; t.f() } now = until }
  const { WheelGestures } = await import('wheel-gestures')
  const { paging } = await import('../src/paging.ts')
  let side = 0; const turns = []
  const wg = WheelGestures({ preventWheelAction: 'x', reverseSign: false })
  wg.on('wheel', paging({ side: () => side, first: -2, last: 2, settle: to => { turns.push(to); side = to }, panNow: () => side, setPan() {}, stop() {}, width: () => 1440 }))
  const swipe = (dx, dy, n = 12) => { for (let i = 0; i < n; i++) { run(now + 16); wg.feedWheel({ deltaX: dx, deltaY: dy, deltaZ: 0, deltaMode: 0, timeStamp: now }) }
    for (let v = dx, w = dy; Math.abs(v) + Math.abs(w) > 0.5; v *= 0.9, w *= 0.9) { run(now + 16); wg.feedWheel({ deltaX: v, deltaY: w, deltaZ: 0, deltaMode: 0, timeStamp: now }) }
    run(now + 1500) }
  swipe(6, 0); assert.deepEqual(turns, [1], 'a sideways swipe and its momentum turn one page')
  swipe(3, 9); assert.deepEqual(turns, [1], 'a scroll with a little sideways turns no page')
  swipe(-6, 1); assert.deepEqual(turns, [1, 0], 'a swipe back turns back')
  swipe(1, 0, 3); assert.deepEqual(turns, [1, 0], 'a touch of a few px turns no page')
  side = 2; swipe(6, 0); assert.deepEqual(turns, [1, 0], 'no page past the last')
  console.log('ok trackpad paging')
}
