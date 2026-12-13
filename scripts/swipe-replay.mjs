// Replays a log saved with ?rec (Save) through wheel-gestures + src/paging.ts on a simulated clock.
// node swipe-replay.mjs ~/Downloads/swipe-log-XXXX.json
import fs from 'fs'
const { log, w: W } = JSON.parse(fs.readFileSync(process.argv[2]))
let now = 0, timers = [], id = 0
globalThis.setTimeout = (f, ms = 0) => { timers.push({ at: now + ms, f, id: ++id }); return id }
globalThis.clearTimeout = x => { timers = timers.filter(t => t.id !== x) }
Date.now = () => now
const run = until => { for (;;) { timers.sort((a, b) => a.at - b.at); const t = timers[0]; if (!t || t.at > until) break; timers.shift(); now = t.at; t.f() } now = until }
const { WheelGestures } = await import('wheel-gestures')
const { paging } = await import('../src/paging.ts')
let pan = 0, side = 0, tw = null
const panNow = () => { if (tw) { const p = Math.min(1, (now - tw.t0) / 1000 / tw.T); pan = tw.x0 + tw.d * (1 - (1 - p) ** 2); if (p >= 1) tw = null } return pan }
const out = []
const wg = WheelGestures({ preventWheelAction: 'x', reverseSign: false })
wg.on('wheel', paging({
  panNow, side: () => side, width: () => W, first: -2, last: 2,
  stop: () => { panNow(); tw = null }, setPan: p => { pan = p },
  settle: (to, v) => { panNow(); out.push(`${now.toFixed(0)}  ${side} → ${to}   (from pan ${pan.toFixed(2)}, v ${v.toFixed(2)} pages/s)`); const d = to - pan; side = to; tw = Math.abs(d) < 1e-3 ? null : { t0: now, T: 0.4, x0: pan, d } },
}))
let last = 0
for (const e of log) if (e.type === 'wheel') {
  if (e.t - last > 300) out.push('—')
  last = e.t
  run(e.t)
  wg.feedWheel({ deltaX: e.dx, deltaY: e.dy, deltaZ: 0, deltaMode: e.mode, timeStamp: e.ts ?? e.t, ctrlKey: e.ctrl })
}
run(now + 3000)
console.log(out.join('\n'))
