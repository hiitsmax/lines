import { byId, pathTo } from '../model.ts'
import { readDeviceView } from './device-view.ts'

// ---- Pages beside the line: notes (cards).

// Pages side by side: manifesto and settings left of the line, notes right of it. --pan runs -2 → 1.
export const PAGES = 2, FIRST = -2
export const ORDER = ['notes']
export const pageNames = () => ['manifesto', 'settings', '', ...ORDER]
// The address names the place: #studio/tesi, #notes, #settings. Reloading or sharing it opens the same place.
export const BOOT = (() => {
  const saved = readDeviceView()
  let h: string[] = []
  try { h = decodeURIComponent(location.hash.slice(1)).split('/').filter(Boolean) } catch { /* malformed link */ }
  if (h.length === 0) {
    const at = ORDER.indexOf(saved.view)
    return { route: saved.view !== 'vita' && byId[saved.view] ? pathTo(saved.view) : ['vita'],
      side: at < 0 ? 0 : at + 1, level: saved.level }
  }
  const at = pageNames().findIndex(n => n && h.includes(n))
  return { route: ['vita', ...h.filter(x => byId[x] && x !== 'vita')], side: at < 0 ? 0 : at + FIRST, level: saved.level }
})()
