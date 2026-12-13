import type { LifeEvent, Prefs, Slot } from '../types.ts'

export const LEVELS = ['Big things', 'Main things', 'All things', 'Trivial things']
// The level the line opens at, by hour and by weekday or weekend; yours to change in the settings.
// Opening level: time slots, each from its hour to the next one's; one column per weekday, Monday first.
// Before the day's first slot, the night still belongs to the day before.
export const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const fromWhen = ({ week: w, end: e }: { week: number[]; end: number[] }): Slot[] => ([['01:00', 4], ['06:00', 0], ['09:00', 1], ['18:00', 2], ['22:00', 3]] as [string, number][])
  .map(([at, k]) => ({ at, days: [w[k], w[k], w[k], w[k], w[k], e[k], e[k]] }))
export const slotsOf = (p: Prefs) => p.open ?? fromWhen(p.when ?? { week: [1, 1, 2, 3, 0], end: [0, 2, 2, 3, 0] })
export const slotNow = (slots: Slot[], d = new Date()) => {
  const s = [...slots].sort((a, b) => a.at.localeCompare(b.at)), m = d.toTimeString().slice(0, 5)
  let k = s.findLastIndex(x => x.at <= m), day = (d.getDay() + 6) % 7
  if (k < 0) { k = s.length - 1; day = (day + 6) % 7 }
  return { slot: s[k], day }
}
export const levelNow = (slots: Slot[]) => { const { slot, day } = slotNow(slots); return slot?.days[day] ?? 2 }
// Categories of events: the three built in (by weight) and your own, to which you move single events.
export const KIND_EMOJI: Record<number, string> = { 3: '🏁', 2: '📌', 1: '🔁' }
export const catOf = (p: Prefs, e: LifeEvent) => (p.cats ?? []).find(c => c.id === p.cat?.[e.id])
