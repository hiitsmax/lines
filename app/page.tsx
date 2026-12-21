'use client'
import { useEffect } from 'react'

// The whole app is src/main.tsx, as in Vite: it fills #root once the data are in.
export default function Page() {
  useEffect(() => {
    import('../src/main.tsx')
    navigator.serviceWorker?.register('/sw.js').catch(() => {})
  }, [])
  return <div id="root" />
}
