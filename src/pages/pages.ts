import { byId } from '../model.ts'
import { read } from '../storage.ts'
import type { Prefs } from '../types.ts'

// ---- Pages beside the line: bullets (lists you make) and notes (cards). Kept in this browser for now.

// Pages side by side: manifesto and settings left of the line, bullets and notes right of it. --pan runs -2 → 2.
export const PAGES = 3, FIRST = -2
// Right of the line, the pages come in the order you set in the settings.
export const RIGHT = ['bullets', 'notes']
export let ORDER = read<Prefs>('prefs')?.order ?? RIGHT
export const setOrder = (o: string[]) => { ORDER = o }
export const pageNames = () => ['manifesto', 'settings', '', ...ORDER]
// The address names the place: #studio/tesi, #bullets, #settings. Reloading or sharing it opens the same place.
export const BOOT = (() => {
  const h = decodeURIComponent(location.hash.slice(1)).split('/').filter(Boolean)
  const at = pageNames().findIndex(n => n && h.includes(n))
  return { route: ['vita', ...h.filter(x => byId[x])], side: at < 0 ? 0 : at + FIRST }
})()
