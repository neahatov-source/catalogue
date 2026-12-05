// Настройки внешнего вида сайта. Хранятся строкой JSON в content.appearanceJson каталога
// (server/data/catalog.json), поэтому переживают перезапуски и обновления кода и попадают в резервные копии.
// Любые битые, старые или недостающие данные молча заменяются значениями по умолчанию.

export const FONT_ROLE_KEYS = ['brand', 'display', 'price', 'body', 'desc', 'about', 'para', 'ptitle', 'pprice', 'phead', 'ptext', 'pspec', 'ui', 'nav'] as const
export type FontRoleKey = typeof FONT_ROLE_KEYS[number]
export const SIZE_KEYS = ['brand', 'heading', 'title', 'price', 'body', 'ui', 'abouth', 'aboutt', 'ptitle', 'pprice', 'phead', 'ptext', 'pspec'] as const
export type SizeKey = typeof SIZE_KEYS[number]
export const COLOR_KEYS = ['bg', 'surface', 'surface2', 'text', 'muted', 'accent'] as const
export type ColorKey = typeof COLOR_KEYS[number]
export type TextCase = 'default' | 'none' | 'upper'
export type FontSetting = { family: string; weights: string }

export type WallSetting = { text: string; role: FontRoleKey; size: number; opacity: number; speed: number; angle: number; colorLight: string; colorDark: string }
export const WALL_DEFAULT: WallSetting = { text: '', role: 'display', size: 64, opacity: 8, speed: 40, angle: -12, colorLight: '', colorDark: '' }

export type Appearance = {
  v: 1
  fonts: Record<FontRoleKey, FontSetting>
  sizes: Record<SizeKey, string>
  wall: WallSetting
  light: Record<ColorKey, string>
  dark: Record<ColorKey, string>
  radius: string
  headingCase: TextCase
  uiCase: TextCase
}

export const ROLE_LABELS: Record<FontRoleKey, string> = {
  brand: 'Название сайта в шапке',
  display: 'Заголовки и названия товаров',
  price: 'Цены (по умолчанию как заголовки)',
  body: 'Основной текст, поля ввода',
  desc: 'Описания товаров (по умолчанию как основной текст)',
  about: 'Блок «О нас»: заголовки (по умолчанию как основной текст)',
  para: 'Абзацы текста в «О нас» (по умолчанию как шрифт блока «О нас»)',
  ptitle: 'Страница товара: название (по умолчанию как заголовки)',
  pprice: 'Страница товара: цена (по умолчанию как цены)',
  phead: 'Страница товара: заголовки блоков «Описание», «Характеристики», «Смотрите также»',
  ptext: 'Страница товара: текст описания (по умолчанию как описания)',
  pspec: 'Страница товара: характеристики (по умолчанию основной текст)',
  ui: 'Кнопки, фильтры, меню',
  nav: 'Кнопки в шапке: «О нас», контакты, тема (по умолчанию как кнопки)'
}
export const SIZE_LABELS: Record<SizeKey, { label: string; hint: string }> = {
  brand: { label: 'Название сайта', hint: 'clamp(28px, 3.6vw, 44px)' },
  heading: { label: 'Заголовок каталога', hint: 'clamp(30px, 3.6vw, 48px)' },
  title: { label: 'Название товара', hint: 'clamp(15px, 1.2vw, 18px)' },
  price: { label: 'Цена', hint: 'clamp(15px, 1.2vw, 17px)' },
  body: { label: 'Описания', hint: '13px' },
  ui: { label: 'Кнопки и меню', hint: '12px' },
  abouth: { label: '«О нас»: заголовок', hint: 'clamp(32px, 5vw, 64px)' },
  aboutt: { label: '«О нас»: текст', hint: '16px' },
  ptitle: { label: 'Страница товара: название', hint: 'clamp(24px, 3vw, 38px)' },
  pprice: { label: 'Страница товара: цена', hint: 'clamp(26px, 3vw, 36px)' },
  phead: { label: 'Страница товара: заголовки блоков', hint: 'clamp(20px, 2.4vw, 28px)' },
  ptext: { label: 'Страница товара: описание', hint: '14px' },
  pspec: { label: 'Страница товара: характеристики', hint: '13px' }
}
export const COLOR_LABELS: Record<ColorKey, string> = {
  bg: 'Фон', surface: 'Поверхность', surface2: 'Поверхность 2 (поля, кнопки)', text: 'Текст', muted: 'Второстепенный текст', accent: 'Акцент (активные кнопки)'
}
export const DEFAULT_COLORS: Record<'light' | 'dark', Record<ColorKey, string>> = {
  light: { bg: '#f3f1ec', surface: '#e9e6df', surface2: '#dcd8cf', text: '#1d1c1a', muted: '#48453f', accent: '#1d1c1a' },
  dark: { bg: '#000000', surface: '#0c0c0d', surface2: '#17171a', text: '#f4f4f5', muted: '#96969e', accent: '#f4f4f5' }
}
// Подсказки для поля ввода. Можно вписать любой шрифт с fonts.google.com.
export const GOOGLE_FONT_SUGGESTIONS = [
  'Inter', 'Manrope', 'Montserrat', 'Roboto', 'Rubik', 'Unbounded', 'Onest', 'Golos Text', 'Geologica', 'Raleway', 'Nunito',
  'Oswald', 'PT Sans', 'PT Serif', 'Playfair Display', 'Lora', 'Merriweather', 'Comfortaa', 'Jura', 'Exo 2', 'Ubuntu',
  'Noto Sans', 'Noto Serif', 'Fira Sans', 'Play', 'Philosopher', 'Marck Script', 'Caveat', 'Montserrat Alternates',
  'Russo One', 'Bebas Neue', 'Tektur', 'Bad Script', 'Neucha'
]

// Блоки страницы, которые можно выбрать кликом в визуальном редакторе. Все элементы с одним селектором
// делят роль шрифта, размер и сдвиг, поэтому правка одного блока меняет все такие же.
export type Block = { id: string; label: string; selector: string; font: FontRoleKey; size?: SizeKey }
export const BLOCKS: Block[] = [
  { id: 'brand', label: 'Название сайта', selector: '.topbar .brand-text b', font: 'brand', size: 'brand' },
  { id: 'heading', label: 'Заголовок каталога', selector: '.section-heading h2', font: 'display', size: 'heading' },
  { id: 'title', label: 'Название товара', selector: '.card-copy h3', font: 'display', size: 'title' },
  { id: 'price', label: 'Цена', selector: '.card-bottom b', font: 'price', size: 'price' },
  { id: 'desc', label: 'Описание товара', selector: '.card-copy p', font: 'desc', size: 'body' },
  { id: 'abouth', label: '«О нас»: заголовок', selector: '.about-copy h2', font: 'about', size: 'abouth' },
  { id: 'gtitle', label: 'Заголовок галереи (размер = половина «О нас»)', selector: '.about-gallery-title', font: 'about' },
  { id: 'aboutt', label: '«О нас»: текст', selector: '.about-text', font: 'para', size: 'aboutt' },
  { id: 'ptitle', label: 'Товар: название', selector: '.pp-buy h1', font: 'ptitle', size: 'ptitle' },
  { id: 'pprice', label: 'Товар: цена', selector: '.pp-price b', font: 'pprice', size: 'pprice' },
  { id: 'phead', label: 'Товар: заголовки блоков', selector: '.pp-info h2, .pp-similar h2', font: 'phead', size: 'phead' },
  { id: 'ptext', label: 'Товар: описание', selector: '.pp-description', font: 'ptext', size: 'ptext' },
  { id: 'pspec', label: 'Товар: характеристики', selector: '.pp-specs dt, .pp-specs dd', font: 'pspec', size: 'pspec' },
  { id: 'nav', label: 'Кнопки в шапке', selector: '.topbar .header-actions button', font: 'nav' },
  { id: 'ui', label: 'Кнопки и меню', selector: '.filter-chip, .dd-button, .primary-button, .secondary-button, .contact-button', font: 'ui', size: 'ui' }
]

const FALLBACK = `Inter, system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif`
const CACHE_KEY = 'ostrovok-appearance-cache'
const STYLE_ID = 'appearance-overrides'
const DEFAULT_WEIGHTS = '400;700'

function record<K extends string, V>(keys: readonly K[], make: (key: K) => V): Record<K, V> {
  return Object.fromEntries(keys.map(key => [key, make(key)])) as Record<K, V>
}

export function defaultAppearance(): Appearance {
  return {
    v: 1,
    fonts: record(FONT_ROLE_KEYS, () => ({ family: '', weights: DEFAULT_WEIGHTS })),
    sizes: record(SIZE_KEYS, () => ''),
    light: record(COLOR_KEYS, () => ''),
    dark: record(COLOR_KEYS, () => ''),
    wall: { ...WALL_DEFAULT },
    radius: '',
    headingCase: 'default',
    uiCase: 'default'
  }
}

// ---------- sanitizing: everything that reaches CSS passes through here ----------
const isObj = (x: unknown): x is Record<string, unknown> => Boolean(x) && typeof x === 'object' && !Array.isArray(x)
const text = (x: unknown): string => typeof x === 'string' ? x.trim() : ''

function cleanFamily(x: unknown): string {
  const s = text(x).split(' ').filter(Boolean).join(' ')
  if (!s || s.length > 60) return ''
  for (const ch of s) {
    const ok = ch === ' ' || ch === '-' || (ch >= '0' && ch <= '9') || ch.toLowerCase() !== ch.toUpperCase()
    if (!ok) return ''
  }
  return s
}
function cleanWeights(x: unknown): string {
  const list = [...new Set(text(x).split(/[;, ]+/).map(Number).filter(n => Number.isInteger(n) && n >= 100 && n <= 900 && n % 100 === 0))].sort((a, b) => a - b)
  return list.length ? list.join(';') : DEFAULT_WEIGHTS
}
function cleanSize(x: unknown): string {
  const s = text(x)
  if (!s || s.length > 80) return ''
  if (/^[0-9]+([.][0-9]+)?$/.test(s)) return s + 'px'
  if (/^[0-9]+([.][0-9]+)?(px|rem|em|vw|vh|vmin|vmax|%)$/i.test(s)) return s
  if (/^(clamp|min|max|calc)[(][0-9.,%+*/a-z() -]+[)]$/i.test(s) && !/url|expression|import|var|attr|env/i.test(s)) return s
  return ''
}
function cleanColor(x: unknown): string {
  const s = text(x).toLowerCase()
  return /^#[0-9a-f]{6}$/.test(s) ? s : ''
}
function cleanRadius(x: unknown): string {
  const s = text(x)
  if (!s || !/^[0-9]+$/.test(s)) return ''
  return String(Math.min(32, Number(s)))
}
function cleanCase(x: unknown): TextCase {
  return x === 'none' || x === 'upper' ? x : 'default'
}

export function sanitizeAppearance(raw: unknown): Appearance {
  const out = defaultAppearance()
  if (!isObj(raw)) return out
  const fonts = isObj(raw.fonts) ? raw.fonts : {}
  for (const role of FONT_ROLE_KEYS) {
    const item = isObj(fonts[role]) ? fonts[role] as Record<string, unknown> : {}
    out.fonts[role] = { family: cleanFamily(item.family), weights: cleanWeights(item.weights) }
  }
  const sizes = isObj(raw.sizes) ? raw.sizes : {}
  for (const key of SIZE_KEYS) out.sizes[key] = cleanSize(sizes[key])
  for (const theme of ['light', 'dark'] as const) {
    const colors = isObj(raw[theme]) ? raw[theme] as Record<string, unknown> : {}
    for (const key of COLOR_KEYS) out[theme][key] = cleanColor(colors[key])
  }
  const wall = isObj(raw.wall) ? raw.wall : {}
  const num = (x: unknown, min: number, max: number, def: number) => { const n = Number(x); return Number.isFinite(n) ? Math.round(Math.min(max, Math.max(min, n))) : def }
  out.wall = {
    text: text(wall.text).replace(/[\u0000-\u001f]/g, ' ').slice(0, 200),
    role: (FONT_ROLE_KEYS as readonly string[]).includes(wall.role as string) ? wall.role as FontRoleKey : WALL_DEFAULT.role,
    size: num(wall.size, 12, 300, WALL_DEFAULT.size),
    opacity: num(wall.opacity, 1, 100, WALL_DEFAULT.opacity),
    speed: num(wall.speed, 5, 300, WALL_DEFAULT.speed),
    angle: num(wall.angle, -45, 45, WALL_DEFAULT.angle),
    // Старое единое поле color подхватывается для обеих тем.
    colorLight: cleanColor(wall.colorLight) || cleanColor(wall.color),
    colorDark: cleanColor(wall.colorDark) || cleanColor(wall.color)
  }
  out.radius = cleanRadius(raw.radius)
  out.headingCase = cleanCase(raw.headingCase)
  out.uiCase = cleanCase(raw.uiCase)
  return out
}

export function parseAppearance(raw?: string | null): Appearance {
  if (!raw) return defaultAppearance()
  try { return sanitizeAppearance(JSON.parse(raw)) } catch { return defaultAppearance() }
}
export function isDefaultAppearance(a: Appearance): boolean {
  return JSON.stringify(sanitizeAppearance(a)) === JSON.stringify(defaultAppearance())
}
// Пустая строка = всё по умолчанию: сайт работает ровно как без редактора.
export function serializeAppearance(a: Appearance): string {
  const clean = sanitizeAppearance(a)
  return isDefaultAppearance(clean) ? '' : JSON.stringify(clean)
}

// ---------- CSS ----------
const COLOR_VARS: Record<ColorKey, string> = { bg: '--bg', surface: '--surface', surface2: '--surface-2', text: '--text', muted: '--muted', accent: '--accent' }
// Границы размеров на телефонах (min, max). Любое значение из админки зажимается в этот диапазон только на экранах до 640px.
const MOBILE_LIMITS: Record<SizeKey, [string, string]> = {
  brand: ['16px', '26px'], heading: ['18px', '32px'], title: ['13px', '17px'],
  price: ['13px', '16px'], body: ['12px', '14px'], ui: ['11px', '13px'],
  abouth: ['24px', '40px'], aboutt: ['13px', '17px'], ptitle: ['20px', '30px'], pprice: ['20px', '30px'],
  phead: ['16px', '24px'], ptext: ['13px', '16px'], pspec: ['12px', '15px']
}
const HEADING_SELECTOR = '.brand-text, .brand-text b, .section-heading h2, .modal-heading h2'
const UI_SELECTOR = '.filter-chip, .dd-button, .dd-menu li, .edit-content, .manual-add-button, .primary-button, .secondary-button, .category-link, .card-admin button, .contact-button, .admin-link, .stock-label'

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
function readable(hex: string): string {
  const [r, g, b] = rgb(hex)
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.6 ? '#111113' : '#ffffff'
}
function themeCss(c: Record<ColorKey, string>): string {
  const out: string[] = []
  for (const key of COLOR_KEYS) if (c[key]) out.push(`${COLOR_VARS[key]}:${c[key]}`)
  if (c.bg) out.push(`--overlay:rgba(${rgb(c.bg).join(',')},.72)`)
  const accent = c.accent || c.text
  if (accent) {
    if (!c.accent) out.push(`--accent:${accent}`)
    out.push(`--on-accent:${readable(accent)}`)
  }
  return out.join(';')
}
function caseRule(selector: string, value: TextCase): string {
  return value === 'default' ? '' : `${selector}{text-transform:${value === 'upper' ? 'uppercase' : 'none'} !important}`
}

function buildCss(a: Appearance): string {
  const root: string[] = []
  for (const role of FONT_ROLE_KEYS) if (a.fonts[role].family) root.push(`--font-${role}:'${a.fonts[role].family}',${FALLBACK} !important`)
  for (const key of SIZE_KEYS) if (a.sizes[key]) root.push(`--size-${key}:${a.sizes[key]} !important`)
  if (a.radius) root.push(`--r:${a.radius}px !important`)
  // Размеры блоков, у которых нет своего правила в CSS: селекторы подставляются только когда размер задан в редакторе.
  const SIZE_SELECTORS: Partial<Record<SizeKey, string>> = {
    abouth: '.about-copy h2', aboutt: '.about-text',
    ptitle: '.pp-buy h1', pprice: '.pp-price b', phead: '.pp-info h2, .pp-similar h2',
    ptext: '.pp-description', pspec: '.pp-specs dt, .pp-specs dd'
  }
  const extra = SIZE_KEYS.filter(key => a.sizes[key] && SIZE_SELECTORS[key]).map(key => `${SIZE_SELECTORS[key]}{font-size:var(--size-${key}) !important}`)
  const mobile: string[] = []
  for (const key of SIZE_KEYS) if (a.sizes[key]) mobile.push(`--size-${key}:clamp(${MOBILE_LIMITS[key][0]},${a.sizes[key]},${MOBILE_LIMITS[key][1]}) !important`)
  const light = [themeCss(a.light), a.wall.colorLight ? `--wall-color:${a.wall.colorLight}` : ''].filter(Boolean).join(';')
  const dark = [themeCss(a.dark), a.wall.colorDark ? `--wall-color:${a.wall.colorDark}` : ''].filter(Boolean).join(';')
  return [
    root.length ? `:root{${root.join(';')}}` : '',
    mobile.length ? `@media (max-width:640px){:root{${mobile.join(';')}}}` : '',
    light ? `:root:not([data-theme='dark']){${light}}` : '',
    dark ? `:root[data-theme='dark']{${dark}}` : '',
    a.wall.text ? `#root{position:relative;z-index:1}@keyframes wall-move{from{transform:translate3d(0,0,0)}to{transform:translate3d(-50%,0,0)}}@media (prefers-reduced-motion:reduce){.wall-track{animation:none !important}}` : '',
    ...extra,
    // Адаптация «О нас» на средних экранах: размер из редактора не может превысить компактный предел.
    a.sizes.abouth || a.sizes.aboutt ? `@media (min-width:641px) and (max-width:1280px){${a.sizes.abouth ? '.about-copy h2{font-size:min(var(--size-abouth),40px) !important}' : ''}${a.sizes.aboutt ? '.about-text{font-size:min(var(--size-aboutt),15px) !important}' : ''}}` : '',
    caseRule(HEADING_SELECTOR, a.headingCase),
    caseRule(UI_SELECTOR, a.uiCase)
  ].filter(Boolean).join(' ')
}

// ---------- Google Fonts ----------
type LinkEntry = { el: HTMLLinkElement; weights: string; ready: Promise<void> }
const links = new Map<string, LinkEntry>()

function fontUrl(family: string, weights: string): string {
  return 'https://fonts.googleapis.com/css2?family=' + encodeURIComponent(family).replace(/%20/g, '+') + (weights ? ':wght@' + weights : '') + '&display=swap'
}
function ensurePreconnect() {
  for (const href of ['https://fonts.googleapis.com', 'https://fonts.gstatic.com']) {
    if (document.head.querySelector(`link[rel=preconnect][href='${href}']`)) continue
    const pre = document.createElement('link')
    pre.rel = 'preconnect'
    pre.href = href
    if (href.includes('gstatic')) pre.crossOrigin = ''
    document.head.appendChild(pre)
  }
}
// Каждое семейство подключается отдельной таблицей стилей: неверное имя или вес одного шрифта не ломает остальные.
// Если Google отклонил веса, семейство запрашивается ещё раз без них.
function addLink(family: string, weights: string): LinkEntry {
  const el = document.createElement('link')
  el.rel = 'stylesheet'
  let retried = false
  const ready = new Promise<void>(resolve => {
    el.onload = () => resolve()
    el.onerror = () => {
      if (!retried) { retried = true; el.href = fontUrl(family, ''); return }
      console.warn(`[appearance] Google Fonts: шрифт «${family}» не загрузился (нет интернета или неверное имя)`)
      resolve()
    }
  })
  el.href = fontUrl(family, weights)
  document.head.appendChild(el)
  return { el, weights, ready }
}

function syncFonts(a: Appearance): Promise<void> {
  const wanted = new Map<string, Set<number>>()
  for (const role of FONT_ROLE_KEYS) {
    const { family, weights } = a.fonts[role]
    if (!family) continue
    const set = wanted.get(family) || new Set<number>()
    weights.split(';').forEach(w => set.add(Number(w)))
    wanted.set(family, set)
  }
  for (const [family, entry] of links) if (!wanted.has(family)) { entry.el.remove(); links.delete(family) }
  if (!wanted.size) return Promise.resolve()
  ensurePreconnect()
  const pending: Promise<void>[] = []
  for (const [family, set] of wanted) {
    const weights = [...set].sort((x, y) => x - y).join(';')
    let entry = links.get(family)
    if (!entry || entry.weights !== weights) {
      entry?.el.remove()
      entry = addLink(family, weights)
      links.set(family, entry)
    }
    pending.push(entry.ready)
  }
  const loadAll = Promise.all(pending).then(() => document.fonts
    ? Promise.all([...wanted.keys()].map(family => document.fonts.load(`700 16px '${family}'`).catch(() => [])))
    : undefined)
  return Promise.race([loadAll.then(() => undefined), new Promise<void>(resolve => window.setTimeout(resolve, 3000))])
}

// ---------- Фон-стенка ----------
const WALL_ID = 'appearance-wall'
let wallState: WallSetting | null = null
let wallSig = ''
let wallWidth = 0

function renderWall(w: WallSetting | null) {
  wallState = w
  let el = document.getElementById(WALL_ID)
  if (!w || !w.text) { el?.remove(); wallSig = ''; return }
  // Те же настройки и та же ширина экрана: ничего не перестраиваем, иначе анимация перезапускается и дёргается.
  const sig = JSON.stringify(w) + '|' + window.innerWidth
  if (el && sig === wallSig) return
  wallSig = sig
  wallWidth = window.innerWidth
  if (!el) {
    el = document.createElement('div')
    el.id = WALL_ID
    el.setAttribute('aria-hidden', 'true')
    document.body.prepend(el)
  }
  // На телефоне размер ограничен, чтобы стенка не превращалась в кашу.
  const size = window.innerWidth <= 640 ? Math.max(14, Math.min(w.size, 72)) : w.size
  const lineH = Math.round(size * 1.15)
  const span = Math.ceil(Math.max(window.innerWidth, window.innerHeight) * 1.6)
  const rows = Math.min(90, Math.ceil(span / lineH) + 1)
  const unit = w.text + ' '
  const reps = Math.min(400, Math.ceil(span / Math.max(1, unit.length * size * 0.55)) + 1)
  const group = unit.repeat(reps)
  // Высота 100lvh не меняется, когда на телефоне прячется адресная строка, поэтому центр слоя не прыгает.
  el.style.cssText = `position:fixed;top:0;left:0;width:100%;height:100vh;height:100lvh;z-index:0;overflow:hidden;pointer-events:none;contain:strict;opacity:${w.opacity / 100}`
  const inner = document.createElement('div')
  inner.style.cssText = `position:absolute;left:50%;top:50%;width:${span}px;height:${rows * lineH}px;transform:translate(-50%,-50%) rotate(${w.angle}deg)`
  for (let i = 0; i < rows; i++) {
    const row = document.createElement('div')
    row.style.cssText = `height:${lineH}px;overflow:hidden`
    const track = document.createElement('div')
    track.className = 'wall-track'
    track.style.cssText = `will-change:transform;backface-visibility:hidden;display:flex;width:max-content;white-space:pre;font-family:var(--font-${w.role});font-weight:700;font-size:${size}px;line-height:${lineH}px;color:var(--wall-color,var(--text));animation:wall-move 60s linear infinite;animation-direction:${i % 2 ? 'reverse' : 'normal'}`
    for (let k = 0; k < 2; k++) {
      const part = document.createElement('span')
      part.textContent = group
      track.appendChild(part)
    }
    row.appendChild(track)
    inner.appendChild(row)
  }
  el.replaceChildren(inner)
  measureWall()
}

// Скорость в пикселях в секунду: длительность цикла считается по реальной ширине текста (после загрузки шрифта).
function measureWall() {
  const w = wallState
  const el = document.getElementById(WALL_ID)
  if (!w || !el) return
  const tracks = el.querySelectorAll<HTMLElement>('.wall-track')
  const first = tracks[0]?.firstElementChild as HTMLElement | undefined
  if (!first) return
  const dur = Math.max(5, first.offsetWidth / w.speed)
  tracks.forEach((track, i) => {
    // Повторное измерение (после загрузки шрифта) меняет цикл только при заметной разнице, иначе анимация скачет.
    const prev = Number(track.dataset.dur || 0)
    if (prev && Math.abs(prev - dur) / prev < 0.03) return
    track.dataset.dur = String(dur)
    track.style.animationDuration = dur + 's'
    if (!prev) track.style.animationDelay = -(dur * ((i * 0.37) % 1)) + 's'
  })
}

let wallResizeTimer = 0
window.addEventListener('resize', () => {
  window.clearTimeout(wallResizeTimer)
  wallResizeTimer = window.setTimeout(() => { if (wallState && wallState.text && window.innerWidth !== wallWidth) renderWall(wallState) }, 250)
})

/** Применяет настройки к странице. С cache=true результат запоминается для мгновенного старта в следующий раз. */
export function applyAppearance(input: Appearance, cache = false): Promise<void> {
  const a = sanitizeAppearance(input)
  let el = document.getElementById(STYLE_ID) as HTMLStyleElement | null
  if (!el) { el = document.createElement('style'); el.id = STYLE_ID }
  el.textContent = buildCss(a)
  document.head.appendChild(el) // всегда последний в <head>, поэтому выигрывает каскад
  if (cache) {
    try {
      const raw = serializeAppearance(a)
      if (raw) localStorage.setItem(CACHE_KEY, raw)
      else localStorage.removeItem(CACHE_KEY)
    } catch { /* storage unavailable */ }
  }
  renderWall(a.wall)
  return syncFonts(a).then(() => { measureWall() })
}

/** Только кэш против мигания шрифтов при старте; источник правды остаётся каталог на сервере. */
export function applyCachedAppearance(): void {
  try {
    const raw = localStorage.getItem(CACHE_KEY)
    if (raw) void applyAppearance(parseAppearance(raw))
  } catch { /* ignore */ }
}
