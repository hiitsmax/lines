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
