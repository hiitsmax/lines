import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// `vite --mode demo`: the fictional demo of src/data.ts, no server (also the static build for GitHub Pages).
// Otherwise /api goes to the local server with the owner's key, read from a file the server writes: the key
// never reaches the page.
const key = () => { try { return readFileSync(`${homedir()}/.config/lines/user.key`, 'utf8').trim() } catch { return '' } }
export default defineConfig(({ mode }) => ({
  plugins: [react()],
  base: './',
  server: mode === 'demo' ? { port: 5180 } : {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8771',
        configure: proxy => proxy.on('proxyReq', req => req.setHeader('authorization', `Bearer ${key()}`)),
      },
    },
  },
}))
