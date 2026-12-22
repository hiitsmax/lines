import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// `vite --mode demo`: the fictional demo of src/data.ts, no server (also the static build for GitHub Pages).
// Otherwise /api goes to the local server with the owner's key, read from a file the server writes: the key
// never reaches the page.
// LINES_UPSTREAM and LINES_KEY_FILE point it at another server (npm run demo:agents), as in app/api.
const KEY = process.env.LINES_KEY_FILE ?? `${homedir()}/.config/lines/user.key`
const key = () => { try { return readFileSync(KEY, 'utf8').trim() } catch { return '' } }
export default defineConfig(({ mode }) => ({
  plugins: [react()],
  base: './',
  server: mode === 'demo' ? { port: 5180 } : {
    port: 5173,
    proxy: {
      '/api': {
        target: process.env.LINES_UPSTREAM ?? 'http://127.0.0.1:8771',
        configure: proxy => proxy.on('proxyReq', req => req.setHeader('authorization', `Bearer ${key()}`)),
      },
    },
  },
}))
