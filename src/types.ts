// The shapes of Lines' data, as the server stores them and the app reads them. Types only: Node strips this file.

// A path as stored: the curated ones and the owner's own (Settings › Paths).
export interface LineDef {
  id: string
  parent?: string
  name: string
  code?: string
  emoji?: string
  color?: string
  to?: string | null
}
// A path as the model builds it: its sub-paths, its depth, its colour always set.
export interface Line extends LineDef {
  kids: Line[]
  depth: number
  color: string
}
// The owner's edits over the curated paths.
export interface PathsCfg {
  edit?: Record<string, Partial<LineDef>>
  added?: LineDef[]
  removed?: string[]
}

// An event. w: 1 routine, 2 notable, 3 milestone. mind: in mind, not yet done.
export interface LifeEvent {
  id: string
  date: string
  title: string
  lines: string[]
  w: number
  mind: boolean
  end?: string
  time?: string
}

// A period: a named stretch of one path.
export interface Period {
  id: string | number
  line: string
  name: string
  from: string
  to: string | null
}
// A period as drawn: its colour, its lane beside the line; seed: a closed sub-path shown as a period.
export interface PeriodView {
  id: string | number
  line?: string
  name: string
  color: string
  from: string
  to: string | null
  seed?: boolean
  lane: number
}
// A period being drawn or edited: no id until it is saved.
export interface PeriodDraft {
  id?: string | number
  line?: string | null
  name: string
  from: string
  to: string | null
}

// Bullets: lists of items, each with an optional deadline.
export interface TodoItem {
  id: number
  title: string
  date: string | null
  done: boolean
}
export interface TodoList {
  id: number
  name: string
  items: TodoItem[]
  color?: string
}

// A note: a title and rich text (HTML) with #tags and @references.
export interface Note {
  id: number
  title: string
  html: string
  at: number
  pin?: boolean
  arch?: boolean
  color?: string
}

// Settings.
export interface Category {
  id: string
  name: string
  emoji: string
  lv: number
}
export interface TimeCfg {
  dividers: string | null
  empty: string | null
  elapsed: boolean
}
export interface Slot {
  at: string
  days: number[]
}
export interface Prefs {
  kinds: Record<number, number>
  over: Record<string, number>
  order?: string[]
  allPaths?: boolean
  cats?: Category[]
  cat?: Record<string, string>
  time?: Record<number, Partial<TimeCfg>>
  open?: Slot[]
  when?: { week: number[]; end: number[] }
}

// CSS custom properties in style objects: style={{ '--l': color }}.
declare module 'react' {
  interface CSSProperties {
    [k: `--${string}`]: string | number | undefined
  }
}
