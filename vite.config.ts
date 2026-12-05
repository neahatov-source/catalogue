import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'

function apiPort(): number {
  if (process.env.PORT) return Number(process.env.PORT)
  try { return Number(JSON.parse(readFileSync('server/config.json', 'utf8')).port) || 3001 } catch { return 3001 }
}

const target = `http://127.0.0.1:${apiPort()}`
const proxy = { '/api': target, '/uploads': target }

export default defineConfig({
  plugins: [react()],
  base: '/',
  server: { host: '0.0.0.0', proxy },
  preview: { host: '0.0.0.0', proxy },
  build: { assetsInlineLimit: 16 * 1024, rollupOptions: { input: { main: 'index.html', tg: 'tg.html' } } }
})
