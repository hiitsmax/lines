const KEY = 'lines:opening-view'
export interface DeviceView { view: string; level: number | null }
const DEFAULT: DeviceView = { view: 'home', level: null }

export function readDeviceView(): DeviceView {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    return {
      view: typeof saved?.view === 'string' ? saved.view : 'home',
      level: Number.isInteger(saved?.level) && saved.level >= 0 && saved.level < 4 ? saved.level : null,
    }
  } catch { return DEFAULT }
}

export function saveDeviceView(view: DeviceView): boolean {
  try { localStorage.setItem(KEY, JSON.stringify(view)); return true }
  catch { return false }
}
