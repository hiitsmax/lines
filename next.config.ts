import type { NextConfig } from 'next'

// Lines on the iPhone (npm run iphone): the same app as Vite, served by Next as a PWA.
// Not type-checked by next build: `npx tsc --noEmit -p tsconfig.next.json` checks app/ (src/ is `npm run typecheck`).
export default {
  typescript: { tsconfigPath: 'tsconfig.next.json', ignoreBuildErrors: true },
  poweredByHeader: false,
  turbopack: { root: process.cwd() }, // the repo, not the package-lock.json in your home
  headers: async () => [
    { source: '/(.*)', headers: [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'X-Frame-Options', value: 'DENY' },
      { key: 'Referrer-Policy', value: 'no-referrer' },
    ] },
    { source: '/sw.js', headers: [{ key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' }] },
  ],
} satisfies NextConfig
