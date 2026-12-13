import { readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { zip } from '../server/xlsx.mjs'

const archive = 'ahatov-update.zip'
const files = []

function collect(prefix = '') {
  for (const entry of readdirSync(`dist/${prefix}`, { withFileTypes: true })) {
    // Оставляем .htaccess и другие скрытые файлы под управлением хостинга.
    if (entry.name.startsWith('.')) continue
    const path = prefix + entry.name
    if (entry.isDirectory()) collect(`${path}/`)
    if (!entry.isFile()) continue

    const content = readFileSync(`dist/${path}`)
    files.push([`public_html/${path}`, content], [`ostrovok/dist/${path}`, content])
  }
}

collect()
for (const page of ['index.html', 'tg.html']) {
  if (!files.some(([name]) => name === `public_html/${page}`)) {
    throw new Error(`В сборке отсутствует dist/${page}`)
  }
}

const temp = `${archive}.tmp`
try {
  writeFileSync(temp, zip(files, new Date()))
  renameSync(temp, archive)
} finally {
  rmSync(temp, { force: true })
}
console.log(`Готов архив ${archive}. Распакуйте его в ~/domains/ahatov.online/ с заменой файлов.`)
