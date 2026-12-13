import { HORIZON, type Row } from '../model.ts'

const MESI = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const MESI_L = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const mo = (d: string) => +d.slice(5, 7) - 1
export const day = (d: string) => `${+d.slice(8)} ${MESI[mo(d)]}`
export const long = (d: string) => `${+d.slice(8)} ${MESI_L[mo(d)]} ${d.slice(0, 4)}`
export const eventi = (n: number) => (n === 1 ? '1 event' : `${n} events`)
// Empty marks: things in mind, not yet done.
export const mindOf = (r: Row) => r.events.every(e => e.mind)
export const count = (r: Row) => (mindOf(r) ? (r.events.length === 1 ? 'to do' : `${r.events.length} to do`) : eventi(r.events.length))
// When a group happened, as short as it can be said.
// With short, the month has its own lane beside the dates (the ruler), so a date within one month says only its day.
export const span = (a: string, b: string, short?: boolean) => {
  if (a === HORIZON) return 'someday'
  if (b === HORIZON) return `from ${MESI[mo(a)]} ${a.slice(2, 4)}`
  if (a === b) return short ? `${+a.slice(8)}` : day(a)
  if (a.slice(0, 7) === b.slice(0, 7)) return `${+a.slice(8)}–${+b.slice(8)}${short ? '' : ` ${MESI[mo(a)]}`}`
  return `${MESI[mo(a)]}${a.slice(0, 4) !== b.slice(0, 4) ? ' ' + a.slice(2, 4) : ''} – ${MESI[mo(b)]} ${b.slice(2, 4)}`
}
