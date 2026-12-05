import { spawn } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { readFileSync } from 'node:fs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const node = process.execPath
const children = []
let stopping = false

function stop(code = 0) {
  if (stopping) return
  stopping = true
  for (const child of children) {
    if (child && child.exitCode === null) child.kill('SIGTERM')
  }
  process.exitCode = code
}

function start(args, label) {
  const child = spawn(node, args, { cwd: root, stdio: 'inherit', windowsHide: true })
  children.push(child)
  child.on('error', error => {
    console.error(`[${label}] Не удалось запустить процесс:`, error.message)
    stop(1)
  })
  child.on('exit', (code, signal) => {
    if (!stopping) {
      console.error(`[${label}] Процесс завершился (код ${code ?? signal}). Останавливаю второй процесс.`)
      stop(code && code !== 0 ? code : 1)
    }
  })
  return child
}

process.on('SIGINT', () => stop(0))
process.on('SIGTERM', () => stop(0))

console.log('Запускаю единый тестовый режим Островка...')
let apiPort = Number(process.env.PORT) || 3001
if (!process.env.PORT) {
  try { apiPort = Number(JSON.parse(readFileSync(path.join(root, 'server', 'config.json'), 'utf8')).port) || 3001 } catch {}
}
const api = start(['server/server.mjs'], 'API')
let ready = false
for (let i = 0; i < 30 && !stopping; i++) {
  if (api.exitCode !== null) break
  try {
    const response = await fetch(`http://127.0.0.1:${apiPort}/api/health`)
    if (response.ok) { ready = true; break }
  } catch {}
  await delay(300)
}
if (!ready || stopping) {
  if (!stopping) console.error(`API не запустился на порту ${apiPort}. Проверь, не занят ли порт.`)
  stop(1)
} else {
  console.log('API готов. Запускаю сайт Vite...')
  start(['node_modules/vite/bin/vite.js', '--host', '0.0.0.0'], 'Vite')
}
