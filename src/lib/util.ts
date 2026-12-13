import type { KeyboardEvent } from 'react'

export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches
export const uid = () => Date.now() + Math.random()
export const onEnter = (e: KeyboardEvent<HTMLInputElement>, f: (t: string) => void) => {
  const t = (e.target as HTMLInputElement).value.trim()
  if (e.key !== 'Enter' || !t) return
  f(t)
  ;(e.target as HTMLInputElement).value = ''
}
