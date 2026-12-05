import { FONT_ROLES, GOOGLE_FONTS, FONT_SIZES } from './fonts.config'

// Every font file in src/fonts is picked up automatically; @font-face rules are generated from file names.
const files = import.meta.glob('./fonts/*.{woff2,woff,ttf,otf}', { eager: true, query: '?url', import: 'default' }) as Record<string, string>

const WEIGHTS: Record<string, number> = {
  thin: 100, extralight: 200, ultralight: 200, light: 300, regular: 400, normal: 400, book: 400,
  medium: 500, semibold: 600, demibold: 600, bold: 700, extrabold: 800, ultrabold: 800, black: 900, heavy: 900
}
const FORMATS: Record<string, string> = { woff2: 'woff2', woff: 'woff', ttf: 'truetype', otf: 'opentype' }
const FALLBACK = 'Inter, system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif'

const families = new Set<string>()
let css = ''

for (const [path, url] of Object.entries(files)) {
  const file = path.split('/').pop() || ''
  const dot = file.lastIndexOf('.')
  const ext = file.slice(dot + 1).toLowerCase()
  const tokens = file.slice(0, dot).split(/[-_\s]+/).filter(Boolean)
  let weight: string | null = null
  let style = 'normal'
  const name: string[] = []
  for (const token of tokens) {
    const t = token.toLowerCase()
    if (t === 'italic' || t === 'oblique') style = 'italic'
    else if (t === 'variable' || t === 'vf') weight = '100 900'
    else if (t in WEIGHTS) weight = String(WEIGHTS[t])
    else name.push(token)
  }
  const family = name.join(' ')
  if (!family || !FORMATS[ext]) continue
  families.add(family)
  css += `@font-face{font-family:"${family}";src:url("${url}") format("${FORMATS[ext]}");font-weight:${weight ?? '100 900'};font-style:${style};font-display:block}\n`
  // Alias: the exact file name without extension also works as a font name in fonts.config.ts.
  const exact = file.slice(0, dot)
  if (exact !== family && !families.has(exact)) {
    families.add(exact)
    css += `@font-face{font-family:"${exact}";src:url("${url}") format("${FORMATS[ext]}");font-weight:100 900;font-style:${style};font-display:block}\n`
  }
}

if (css) {
  const style = document.createElement('style')
  style.setAttribute('data-generated-fonts', '')
  style.textContent = css
  document.head.appendChild(style)
}

// Google Fonts: one stylesheet link built from GOOGLE_FONTS.
const googleFamilies = new Set<string>()
let googleReady: Promise<void> = Promise.resolve()
if (GOOGLE_FONTS.length) {
  const parts = GOOGLE_FONTS.map(item => {
    const [name, weights] = item.split(':')
    const family = name.trim()
    googleFamilies.add(family)
    return 'family=' + encodeURIComponent(family).replace(/%20/g, '+') + (weights && weights.trim() ? ':wght@' + weights.trim() : '')
  })
  for (const href of ['https://fonts.googleapis.com', 'https://fonts.gstatic.com']) {
    const pre = document.createElement('link')
    pre.rel = 'preconnect'
    pre.href = href
    if (href.includes('gstatic')) pre.crossOrigin = ''
    document.head.appendChild(pre)
  }
  const link = document.createElement('link')
  link.rel = 'stylesheet'
  link.href = `https://fonts.googleapis.com/css2?${parts.join('&')}&display=block`
  googleReady = new Promise<void>(resolve => {
    link.onload = () => resolve()
    link.onerror = () => { console.warn('[fonts] Google Fonts не загрузились (нет интернета или неверное имя)'); resolve() }
    window.setTimeout(resolve, 3000)
  })
  document.head.appendChild(link)
}

// Force-load the fonts used by the roles, so the loading screen waits for them even before any text uses them.
export const fontsReady: Promise<void> = googleReady.then(() => Promise.all(
  Object.values(FONT_ROLES).map(value => value.trim()).filter(Boolean).map(family =>
    Promise.all([document.fonts.load(`16px "${family}"`), document.fonts.load(`900 16px "${family}"`)]).catch(() => undefined)
  )
)).then(() => undefined)

const root = document.documentElement.style
for (const [key, value] of Object.entries(FONT_SIZES)) {
  if (value.trim()) root.setProperty(`--size-${key}`, value.trim())
}
for (const [role, value] of Object.entries(FONT_ROLES)) {
  const family = value.trim()
  if (!family) continue
  if (!families.has(family) && !googleFamilies.has(family)) console.warn(`[fonts] "${family}" (роль ${role}) не найден в src/fonts. Найдено: ${[...families].join(', ') || 'ничего'}`)
  root.setProperty(`--font-${role}`, `"${family}", ${FALLBACK}`)
}
