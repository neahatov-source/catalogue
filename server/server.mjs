import http from 'node:http'
import fs from 'node:fs/promises'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { startTelegramBot } from './telegram.mjs'
import { buildXlsx, productRows, PRODUCT_WIDTHS } from './xlsx.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..')

// Optional .env support (Node 20+ built-in). Real values stay out of the archive.
for (const envFile of [path.join(root, '.env'), path.join(here, '.env')]) {
  try { process.loadEnvFile(envFile) } catch { /* no .env or already loaded */ }
}

const distDir = path.join(root, 'dist')
// On Timeweb Cloud a persistent volume can be mounted for live data; point
// OSTROVOK_DATA_DIR at it so redeploys never touch catalog/sessions/uploads.
const storageRoot = String(process.env.OSTROVOK_DATA_DIR || '').trim()
const dataDir = storageRoot ? path.resolve(storageRoot, 'data') : path.join(here, 'data')
const uploadDir = storageRoot ? path.resolve(storageRoot, 'uploads') : path.join(here, 'uploads')
const stateFile = path.join(dataDir, 'catalog.json')
const sessionsFile = path.join(dataDir, 'sessions.json')
const configFile = path.join(here, 'config.json')

const ACCESS_TTL = 12 * 60 * 60 * 1000
const REFRESH_TTL = 30 * 24 * 60 * 60 * 1000
const ORPHAN_GRACE = 24 * 60 * 60 * 1000
const MAX_ATTEMPTS = 5
const LOCK_MS = 15 * 60 * 1000
const CATALOG_LIMIT = 30 * 1024 * 1024
const UPLOAD_LIMIT = 20 * 1024 * 1024

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status }
}

// ---------- config / password ----------
function hashPassword(password) {
  const salt = crypto.randomBytes(16)
  const hash = crypto.scryptSync(String(password), salt, 64)
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`
}
function verifyPassword(password, stored) {
  const [alg, saltHex, hashHex] = String(stored || '').split('$')
  if (alg !== 'scrypt' || !saltHex || !hashHex) return false
  const expected = Buffer.from(hashHex, 'hex')
  const actual = crypto.scryptSync(String(password), Buffer.from(saltHex, 'hex'), expected.length)
  return crypto.timingSafeEqual(actual, expected)
}
function safeEqual(a, b) {
  const x = crypto.createHash('sha256').update(String(a)).digest()
  const y = crypto.createHash('sha256').update(String(b)).digest()
  return crypto.timingSafeEqual(x, y)
}

// config.json is optional: on a fresh Timeweb Cloud deploy everything can come
// from environment variables. A missing file must never crash the app.
let config = {}
try {
  config = JSON.parse(await fs.readFile(configFile, 'utf8'))
} catch (error) {
  if (error?.code !== 'ENOENT') {
    console.error('[config] Не удалось прочитать server/config.json:', error.message)
    process.exit(1)
  }
  console.log('[config] server/config.json не найден — настройки берутся из переменных окружения.')
}
if (!config.adminPasswordHash && config.adminPassword) {
  // One-time migration: plaintext password is replaced by a scrypt hash.
  config.adminPasswordHash = hashPassword(config.adminPassword)
  delete config.adminPassword
  await fs.writeFile(configFile, JSON.stringify(config, null, 2))
  console.log('Пароль администратора из config.json заменён на хеш.')
}
const adminEmail = String(process.env.OSTROVOK_ADMIN_EMAIL || config.adminEmail || '').trim().toLowerCase()
const passwordHash = process.env.OSTROVOK_ADMIN_PASSWORD ? hashPassword(process.env.OSTROVOK_ADMIN_PASSWORD) : config.adminPasswordHash
if (!adminEmail || !passwordHash) {
  console.error('Не заданы adminEmail и пароль. Задай OSTROVOK_ADMIN_EMAIL / OSTROVOK_ADMIN_PASSWORD в переменных окружения или создай server/config.json из server/config.example.json.')
  process.exit(1)
}
// Public site origin for canonical URLs, Open Graph, sitemap and robots.
config.siteUrl = String(process.env.OSTROVOK_SITE_URL || config.siteUrl || '').trim()
// host/trustProxy can be overridden without editing files.
config.host = String(process.env.OSTROVOK_HOST || config.host || '0.0.0.0').trim()
if (String(process.env.OSTROVOK_TRUST_PROXY || '').trim()) config.trustProxy = /^(1|true|yes)$/i.test(String(process.env.OSTROVOK_TRUST_PROXY).trim())

await fs.mkdir(dataDir, { recursive: true })
await fs.mkdir(uploadDir, { recursive: true })
try { await fs.access(stateFile) } catch {
  const seed = JSON.parse(await fs.readFile(path.join(root, 'data', 'catalog.json'), 'utf8'))
  await atomicWrite(stateFile, JSON.stringify(seed, null, 2))
}

// ---------- helpers ----------
async function atomicWrite(file, content) {
  const tmp = `${file}.${crypto.randomUUID()}.tmp`
  await fs.writeFile(tmp, content)
  await fs.rename(tmp, file)
}
let writeChain = Promise.resolve()
function enqueue(task) {
  const result = writeChain.then(task)
  writeChain = result.catch(() => {})
  return result
}
const revisionOf = text => crypto.createHash('sha1').update(text).digest('hex')

const SECURITY = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' }
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-File-Name, If-Match', 'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS', 'Access-Control-Expose-Headers': 'X-Revision' }
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' }

function send(res, status, data, headers = {}) {
  const isText = typeof data === 'string'
  const body = isText ? data : JSON.stringify(data)
  res.writeHead(status, { 'Content-Type': isText ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...SECURITY, ...headers })
  res.end(body)
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const declared = Number(req.headers['content-length'] || 0)
    if (declared > limit) return reject(new HttpError(413, 'Файл или запрос слишком большой'))
    const chunks = []
    let size = 0
    let tooLarge = false
    req.on('data', chunk => {
      size += chunk.length
      if (size > limit) { tooLarge = true; chunks.length = 0 } else if (!tooLarge) chunks.push(chunk)
    })
    req.on('end', () => tooLarge ? reject(new HttpError(413, 'Файл или запрос слишком большой')) : resolve(Buffer.concat(chunks)))
    req.on('error', reject)
  })
}
function parseJson(buffer) {
  try { return JSON.parse(buffer.toString('utf8')) } catch { throw new HttpError(400, 'Некорректный JSON') }
}

// ---------- sessions ----------
const sha = value => crypto.createHash('sha256').update(value).digest('hex')
const sessions = new Map()
try {
  const saved = JSON.parse(await fs.readFile(sessionsFile, 'utf8'))
  for (const [key, value] of Object.entries(saved)) if (value && value.exp > Date.now()) sessions.set(key, value)
} catch { /* no saved sessions */ }

function persistSessions() {
  const now = Date.now()
  for (const [key, value] of sessions) if (value.exp <= now) sessions.delete(key)
  return enqueue(() => atomicWrite(sessionsFile, JSON.stringify(Object.fromEntries(sessions))))
}
function issueSession() {
  const access = crypto.randomBytes(32).toString('hex')
  const refresh = crypto.randomBytes(32).toString('hex')
  const now = Date.now()
  sessions.set(sha(access), { kind: 'access', exp: now + ACCESS_TTL, pair: sha(refresh) })
  sessions.set(sha(refresh), { kind: 'refresh', exp: now + REFRESH_TTL, pair: sha(access) })
  return { access_token: access, refresh_token: refresh, expires_in: Math.floor(ACCESS_TTL / 1000), user: { id: 'local-admin', email: adminEmail } }
}
function bearer(req) { return (req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim() }
function lookup(token, kind) {
  if (!token) return null
  const record = sessions.get(sha(token))
  if (!record || record.kind !== kind) return null
  if (record.exp <= Date.now()) { sessions.delete(sha(token)); return null }
  return record
}
function authorized(req) { return Boolean(lookup(bearer(req), 'access')) }
function requireAdmin(req) { if (!authorized(req)) throw new HttpError(401, 'Требуется вход администратора') }

// ---------- brute-force protection ----------
const attempts = new Map()
function assertNotLocked(ip) {
  const entry = attempts.get(ip)
  if (entry && entry.until > Date.now()) throw new HttpError(429, `Слишком много попыток. Повтори через ${Math.ceil((entry.until - Date.now()) / 60000)} мин.`)
}
function registerFailure(ip) {
  const entry = attempts.get(ip) || { count: 0, until: 0 }
  if (entry.until && entry.until <= Date.now()) { entry.count = 0; entry.until = 0 }
  entry.count += 1
  if (entry.count >= MAX_ATTEMPTS) entry.until = Date.now() + LOCK_MS
  attempts.set(ip, entry)
}

// ---------- catalog validation ----------
const isObject = value => value && typeof value === 'object' && !Array.isArray(value)
function validateCatalog(body) {
  if (!isObject(body)) throw new HttpError(400, 'Каталог должен быть объектом')
  if (!Array.isArray(body.products)) throw new HttpError(400, 'Поле products должно быть массивом')
  if (!Array.isArray(body.categories) || body.categories.some(item => typeof item !== 'string')) throw new HttpError(400, 'Поле categories должно быть массивом строк')
  if (body.content !== undefined && !isObject(body.content)) throw new HttpError(400, 'Поле content должно быть объектом')
  if (isObject(body.content) && body.content.appearanceJson !== undefined && (typeof body.content.appearanceJson !== 'string' || body.content.appearanceJson.length > 20000)) throw new HttpError(400, 'Поле appearanceJson должно быть строкой до 20 КБ')
  if (isObject(body.content) && body.content.aboutJson !== undefined && (typeof body.content.aboutJson !== 'string' || body.content.aboutJson.length > 200000)) throw new HttpError(400, 'Поле aboutJson должно быть строкой до 200 КБ')
  if (isObject(body.content) && body.content.pagesJson !== undefined && (typeof body.content.pagesJson !== 'string' || body.content.pagesJson.length > 200000)) throw new HttpError(400, 'Поле pagesJson должно быть строкой до 200 КБ')
  for (const product of body.products) {
    if (!isObject(product) || typeof product.id !== 'string' || !product.id || typeof product.name !== 'string') throw new HttpError(400, 'Каждый товар должен иметь строковые id и name')
  }
}

async function removeOrphanUploads(text) {
  const referenced = new Set([...text.matchAll(/\/uploads\/([A-Za-z0-9._-]+)/g)].map(match => match[1]))
  for (const name of await fs.readdir(uploadDir)) {
    if (referenced.has(name)) continue
    try {
      const file = path.join(uploadDir, name)
      const stat = await fs.stat(file)
      if (stat.isFile() && Date.now() - stat.mtimeMs > ORPHAN_GRACE) await fs.unlink(file)
    } catch { /* file already removed */ }
  }
}

// ---------- uploads ----------
function detectImage(bytes) {
  if (bytes.length > 12 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return '.jpg'
  if (bytes.length > 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return '.png'
  if (bytes.length > 6 && bytes.subarray(0, 4).toString('latin1') === 'GIF8') return '.gif'
  if (bytes.length > 12 && bytes.subarray(0, 4).toString('latin1') === 'RIFF' && bytes.subarray(8, 12).toString('latin1') === 'WEBP') return '.webp'
  return ''
}

// ---------- static ----------
async function serveFile(res, file, headers = {}) {
  const bytes = await fs.readFile(file)
  res.writeHead(200, { 'Content-Type': mime[path.extname(file).toLowerCase()] || 'application/octet-stream', ...SECURITY, ...headers })
  res.end(bytes)
}
function decodePath(pathname) {
  try { return decodeURIComponent(pathname) } catch { throw new HttpError(400, 'Некорректный адрес') }
}
async function serveUpload(res, pathname) {
  const name = path.basename(decodePath(pathname.slice('/uploads/'.length)))
  if (!/^[A-Za-z0-9._-]+$/.test(name)) throw new HttpError(404, 'Не найдено')
  await serveFile(res, path.join(uploadDir, name), { 'Cache-Control': 'public, max-age=31536000, immutable', ...CORS })
}
async function serveDist(res, pathname) {
  try { await fs.access(path.join(distDir, 'index.html')) } catch {
    throw new HttpError(503, 'Сайт не собран. Выполни npm run build или запусти npm run dev.')
  }
  const requested = pathname === '/' ? '/index.html' : (pathname === '/tg' || pathname === '/tg/') ? '/tg.html' : decodePath(pathname)
  const file = path.resolve(distDir, '.' + requested)
  if (file !== distDir && !file.startsWith(distDir + path.sep)) throw new HttpError(403, 'Доступ запрещён')
  try {
    const stat = await fs.stat(file)
    if (!stat.isFile()) throw new Error('not a file')
    const immutable = requested.startsWith('/assets/')
    return await serveFile(res, file, { 'Cache-Control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache' })
  } catch (error) {
    if (path.extname(requested)) throw new HttpError(404, 'Не найдено')
    return await serveFile(res, path.join(distDir, 'index.html'), { 'Cache-Control': 'no-cache' })
  }
}

// ---------- SEO: страницы товаров, sitemap, robots ----------
const escHtml = value => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
function siteOrigin(req) {
  if (config.siteUrl) return String(config.siteUrl).replace(/\/+$/, '')
  const proto = String(req.headers['x-forwarded-proto'] || 'http').split(',')[0].trim()
  return `${proto}://${req.headers.host || 'localhost'}`
}
async function readCatalogProducts() {
  try {
    const state = JSON.parse(await fs.readFile(stateFile, 'utf8'))
    return { products: Array.isArray(state.products) ? state.products.filter(p => p && !p.hidden) : [], brand: String(state.content?.brand || '') }
  } catch { return { products: [], brand: '' } }
}
function numericPrice(value) {
  let text = String(value ?? '').replace(/[^\d.,]/g, '')
  text = text.replace(/^[.,]+/, '')
  if (text.includes('.') && text.includes(',')) text = text.replace(/\./g, '').replace(',', '.')
  else if (/^\d{1,3}([.,]\d{3})+$/.test(text)) text = text.replace(/[.,]/g, '')
  else text = text.replace(',', '.')
  const n = Number(text)
  return text && Number.isFinite(n) ? n : null
}
let indexCache = { mtime: 0, html: '' }
async function readIndexHtml() {
  const file = path.join(distDir, 'index.html')
  const { mtimeMs } = await fs.stat(file)
  if (mtimeMs !== indexCache.mtime) indexCache = { mtime: mtimeMs, html: await fs.readFile(file, 'utf8') }
  return indexCache.html
}
async function serveProductHtml(res, req, rawCode) {
  const { products, brand } = await readCatalogProducts()
  const product = products.find(p => p.code === rawCode || p.id === rawCode)
  const base = await readIndexHtml()
  if (!product) return send(res, 200, base, { 'Content-Type': mime['.html'], 'Cache-Control': 'no-cache' })
  const origin = siteOrigin(req)
  const url = `${origin}/product/${encodeURIComponent(product.code || product.id)}`
  const site = brand || 'Каталог'
  const title = `${product.name}${product.sku ? ` (арт. ${product.sku})` : ''} — ${site}`
  const text = String(product.description || `${product.name}. ${product.category || ''}${product.material ? `, ${product.material}` : ''}.`).replace(/\s+/g, ' ').trim()
  const description = text.length > 160 ? text.slice(0, 157) + '…' : text
  const rawImage = product.imageUrl && !String(product.imageUrl).startsWith('data:') ? String(product.imageUrl) : ''
  const image = rawImage ? new URL(rawImage, origin).href : ''
  const price = numericPrice(product.price)
  const availability = product.availability === 'out' ? 'OutOfStock' : product.availability === 'order' ? 'PreOrder' : 'InStock'
  const ld = {
    '@context': 'https://schema.org', '@type': 'Product', name: product.name, description, sku: product.sku || undefined,
    category: product.category || undefined, image: image || undefined, url,
    offers: price !== null ? { '@type': 'Offer', priceCurrency: 'RUB', price, url, availability: `https://schema.org/${availability}` } : undefined
  }
  const tags = [
    `<link rel="canonical" href="${escHtml(url)}" />`,
    `<meta property="og:type" content="product" />`,
    `<meta property="og:title" content="${escHtml(title)}" />`,
    `<meta property="og:description" content="${escHtml(description)}" />`,
    `<meta property="og:url" content="${escHtml(url)}" />`,
    image ? `<meta property="og:image" content="${escHtml(image)}" />` : '',
    `<meta name="twitter:card" content="${image ? 'summary_large_image' : 'summary'}" />`,
    `<script type="application/ld+json" id="product-jsonld">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`
  ].filter(Boolean).join('\n    ')
  let html = base.replace(/<title>[^<]*<\/title>/, () => `<title>${escHtml(title)}</title>`)
  html = html.replace(/<meta\s+name="description"[\s\S]*?\/>/, () => `<meta name="description" content="${escHtml(description)}" />`)
  html = html.replace('</head>', () => `    ${tags}\n  </head>`)
  return send(res, 200, html, { 'Content-Type': mime['.html'], 'Cache-Control': 'no-cache' })
}
async function serveSitemap(res, req) {
  const origin = siteOrigin(req)
  const { products } = await readCatalogProducts()
  const items = [`${origin}/`, `${origin}/print`, `${origin}/offer`, ...products.map(p => `${origin}/product/${encodeURIComponent(p.code || p.id)}`)]
  const lastmod = p => { const t = Date.parse(p?.updatedAt || p?.createdAt || ''); return t ? `<lastmod>${new Date(t).toISOString().slice(0, 10)}</lastmod>` : '' }
  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    items.map((loc, i) => `  <url><loc>${escHtml(loc)}</loc>${i > 2 ? lastmod(products[i - 3]) : ''}</url>`).join('\n') + `\n</urlset>\n`
  return send(res, 200, body, { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'no-cache' })
}
function serveRobots(res, req) {
  return send(res, 200, `User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /admin\nDisallow: /tg\n\nSitemap: ${siteOrigin(req)}/sitemap.xml\n`, { 'Cache-Control': 'no-cache' })
}

// ---------- telegram mini app auth ----------
function verifyTelegramInitData(initData) {
  if (!telegramToken) return null
  const params = new URLSearchParams(String(initData || ''))
  const hash = params.get('hash')
  if (!hash) return null
  params.delete('hash')
  const check = [...params.entries()].map(([k, v]) => `${k}=${v}`).sort().join('\n')
  const secret = crypto.createHmac('sha256', 'WebAppData').update(telegramToken).digest()
  const expected = Buffer.from(crypto.createHmac('sha256', secret).update(check).digest('hex'))
  const actual = Buffer.from(hash)
  if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) return null
  if (Date.now() / 1000 - Number(params.get('auth_date') || 0) > 86400) return null
  try { return JSON.parse(params.get('user') || 'null') } catch { return null }
}
function isTelegramAdmin(user) {
  const list = (Array.isArray(telegramUsers) ? telegramUsers : [telegramUsers]).map(v => String(v ?? '').trim().replace(/^@/, '').toLowerCase()).filter(Boolean)
  if (!user || user.is_bot) return false
  return list.includes(String(user.id)) || Boolean(user.username && list.includes(String(user.username).toLowerCase()))
}

// ---------- routes ----------
async function handleApi(req, res, url) {
  // config.trustProxy: true only when a reverse proxy you control sets x-forwarded-for.
  const ip = (config.trustProxy && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()) || req.socket.remoteAddress || 'unknown'
  const { pathname } = url
  if (req.method === 'GET' && pathname === '/api/health') return send(res, 200, { ok: true }, CORS)

  if (req.method === 'POST' && pathname === '/api/login') {
    assertNotLocked(ip)
    const body = parseJson(await readBody(req, 100_000))
    const emailOk = safeEqual(String(body.email || '').trim().toLowerCase(), adminEmail)
    const passwordOk = verifyPassword(body.password ?? '', passwordHash)
    if (!emailOk || !passwordOk) {
      registerFailure(ip)
      console.warn(`[login] неудачная попытка с ${ip}`)
      throw new HttpError(401, 'Неверная почта или пароль')
    }
    attempts.delete(ip)
    const session = issueSession()
    await persistSessions()
    return send(res, 200, session, CORS)
  }

  if (req.method === 'POST' && pathname === '/api/refresh') {
    const body = parseJson(await readBody(req, 100_000))
    const record = lookup(String(body.refresh_token || ''), 'refresh')
    if (!record) throw new HttpError(401, 'Сессия истекла. Войди заново.')
    sessions.delete(sha(String(body.refresh_token)))
    sessions.delete(record.pair)
    const session = issueSession()
    await persistSessions()
    return send(res, 200, session, CORS)
  }

  if (req.method === 'POST' && pathname === '/api/logout') {
    const token = bearer(req)
    const record = lookup(token, 'access')
    if (record) { sessions.delete(sha(token)); sessions.delete(record.pair); await persistSessions() }
    return send(res, 200, { ok: true }, CORS)
  }

  if (req.method === 'POST' && pathname === '/api/tg-auth') {
    assertNotLocked(ip)
    const body = parseJson(await readBody(req, 100_000))
    const user = verifyTelegramInitData(body.initData)
    if (!user || !isTelegramAdmin(user)) {
      registerFailure(ip)
      console.warn(`[tg-auth] отказ с ${ip}`)
      throw new HttpError(403, 'Доступ запрещён')
    }
    attempts.delete(ip)
    const session = issueSession()
    await persistSessions()
    return send(res, 200, session, CORS)
  }

  if (req.method === 'GET' && pathname === '/api/catalog') {
    const text = await fs.readFile(stateFile, 'utf8')
    const data = text.length ? JSON.parse(text) : {}
    if (!authorized(req)) {
      // Hidden products and the Sheets link are admin-only.
      if (Array.isArray(data.products)) data.products = data.products.filter(p => !p?.hidden)
      delete data.excelConfig
    }
    return send(res, 200, data, { ...CORS, 'X-Revision': revisionOf(text) })
  }

  if (req.method === 'PUT' && pathname === '/api/catalog') {
    requireAdmin(req)
    const body = parseJson(await readBody(req, CATALOG_LIMIT))
    validateCatalog(body)
    const ifMatch = String(req.headers['if-match'] || '').replace(/"/g, '')
    const revision = await enqueue(async () => {
      const current = await fs.readFile(stateFile, 'utf8')
      if (ifMatch && ifMatch !== revisionOf(current)) throw new HttpError(409, 'Каталог был изменён с другого устройства. Обнови страницу и повтори правки.')
      const next = JSON.stringify(body, null, 2)
      await atomicWrite(stateFile, next)
      await removeOrphanUploads(next)
      return revisionOf(next)
    })
    return send(res, 200, { ok: true, revision }, { ...CORS, 'X-Revision': revision })
  }

  if (req.method === 'POST' && pathname === '/api/upload') {
    requireAdmin(req)
    const bytes = await readBody(req, UPLOAD_LIMIT)
    const ext = detectImage(bytes)
    if (!ext) throw new HttpError(415, 'Поддерживаются JPG, PNG, WEBP и GIF')
    const name = crypto.randomUUID() + ext
    await fs.writeFile(path.join(uploadDir, name), bytes)
    return send(res, 200, { url: '/uploads/' + name }, CORS)
  }

  // Выгрузка всех карточек (сайт + Telegram, включая скрытые) в Excel. Только для администратора.
  if (req.method === 'GET' && pathname === '/api/export.xlsx') {
    requireAdmin(req)
    const state = JSON.parse(await fs.readFile(stateFile, 'utf8'))
    const file = buildXlsx(productRows(Array.isArray(state.products) ? state.products : [], siteOrigin(req)), PRODUCT_WIDTHS)
    res.writeHead(200, { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': `attachment; filename="catalog-${new Date().toISOString().slice(0, 10)}.xlsx"`, 'Cache-Control': 'no-store', ...SECURITY, ...CORS })
    return res.end(file)
  }

  throw new HttpError(404, 'API endpoint not found')
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost')
    if (req.method === 'OPTIONS') { res.writeHead(204, { ...CORS, ...SECURITY }); return res.end() }
    if (url.pathname.startsWith('/api/')) return await handleApi(req, res, url)
    if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'Метод не поддерживается')
    if (url.pathname.startsWith('/uploads/')) return await serveUpload(res, url.pathname)
    if (url.pathname === '/sitemap.xml') return await serveSitemap(res, req)
    if (url.pathname === '/robots.txt') return serveRobots(res, req)
    const productMatch = url.pathname.match(/^\/product\/([^/]+)\/?$/)
    if (productMatch) {
      try { await fs.access(path.join(distDir, 'index.html')) } catch {
        throw new HttpError(503, 'Сайт не собран. Выполни npm run build или запусти npm run dev.')
      }
      return await serveProductHtml(res, req, decodePath(productMatch[1]))
    }
    return await serveDist(res, url.pathname)
  } catch (error) {
    let status = 500
    let message = 'Ошибка сервера'
    if (error instanceof HttpError) { status = error.status; message = error.message } else if (error?.code === 'ENOENT') { status = 404; message = 'Не найдено' } else console.error('[server]', error)
    if (!res.headersSent) send(res, status, { error: message }, req.url?.startsWith('/api/') ? CORS : {})
    else res.destroy()
  }
})

// ---------- telegram bot ----------
const telegramToken = String(process.env.OSTROVOK_TELEGRAM_TOKEN || config.telegramBotToken || '').trim()
const telegramUsers = process.env.OSTROVOK_TELEGRAM_USER ? process.env.OSTROVOK_TELEGRAM_USER.split(',') : config.telegramAllowedUser
if (telegramToken && !String(telegramUsers || '').trim()) console.warn('[telegram] Токен задан, но telegramAllowedUser пуст: бот не запущен.')
else if (telegramToken) startTelegramBot({ token: telegramToken, allowedUser: telegramUsers, webAppUrl: String(process.env.OSTROVOK_TELEGRAM_WEBAPP_URL || config.telegramWebAppUrl || '').trim(), stateFile, uploadDir, enqueue, atomicWrite, detectImage })

const port = Number(process.env.PORT || config.port || 3001)
server.listen(port, config.host || '0.0.0.0', () => console.log(`Островок: сервер слушает ${config.host || '0.0.0.0'}:${port}`))
