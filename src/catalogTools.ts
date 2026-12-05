import type { Availability, Product } from './types'
import { parsePrice } from './profiles'

export const RECENT_KEY = 'ostrovok-recent'
export const RECENT_LIMIT = 10

/** Приведение к виду для сравнения: регистр, ё/е. Длина строки не меняется (нужно для подсветки). */
export function fold(value: unknown): string {
  return String(value ?? '').toLocaleLowerCase('ru').replace(/ё/g, 'е')
}

export function queryTokens(query: string): string[] {
  return fold(query).split(/\s+/).filter(Boolean)
}

/* ---------- Поиск ---------- */

type Weighted = { text: string; weight: number }

function searchFields(product: Product): Weighted[] {
  return [
    { text: product.sku || '', weight: 10 },
    { text: product.name, weight: 8 },
    { text: product.material || '', weight: 5 },
    { text: (product.tags || []).join(' '), weight: 4 },
    { text: product.subcategory || '', weight: 3 },
    { text: (product.variants || []).join(' '), weight: 3 },
    { text: Object.values(product.specs || {}).join(' '), weight: 3 },
    { text: product.category || '', weight: 2 },
    { text: product.dimensions || '', weight: 2 },
    { text: product.description || '', weight: 1 }
  ].map(item => ({ ...item, text: fold(item.text) })).filter(item => item.text)
}

/** 0 — товар не подходит. Каждое слово запроса должно найтись хотя бы в одном поле. */
export function searchScore(product: Product, query: string): number {
  const tokens = queryTokens(query)
  if (!tokens.length) return 1
  const fields = searchFields(product)
  let total = 0
  for (const token of tokens) {
    let best = 0
    for (const field of fields) {
      const index = field.text.indexOf(token)
      if (index < 0) continue
      const atWordStart = index === 0 || /[\s\-_/.,;:()]/.test(field.text[index - 1])
      const exact = field.text === token
      best = Math.max(best, field.weight * (exact ? 3 : atWordStart ? 1.5 : 1))
    }
    if (!best) return 0
    total += best
  }
  return total
}

export type TextPart = { text: string; match: boolean }

/** Делит текст на части, помечая совпадения со словами запроса. */
export function highlightParts(text: string, query: string): TextPart[] {
  const tokens = queryTokens(query)
  const folded = fold(text)
  if (!tokens.length || folded.length !== text.length) return [{ text, match: false }]
  const marks = new Array<boolean>(text.length).fill(false)
  for (const token of tokens) {
    let from = 0
    while (from <= folded.length - token.length) {
      const index = folded.indexOf(token, from)
      if (index < 0) break
      for (let i = index; i < index + token.length; i++) marks[i] = true
      from = index + token.length
    }
  }
  const parts: TextPart[] = []
  for (let i = 0; i < text.length; i++) {
    const last = parts[parts.length - 1]
    if (last && last.match === marks[i]) last.text += text[i]
    else parts.push({ text: text[i], match: marks[i] })
  }
  return parts.length ? parts : [{ text, match: false }]
}

/** Краткое пояснение, по какому полю найден товар, если совпадение не в названии. */
export function matchHint(product: Product, query: string): string {
  const tokens = queryTokens(query)
  if (!tokens.length) return ''
  const hit = (value?: string) => Boolean(value) && tokens.some(token => fold(value).includes(token))
  if (hit(product.sku)) return `Артикул: ${product.sku}`
  if (hit(product.material)) return `Материал: ${product.material}`
  if (hit(product.subcategory)) return product.subcategory || ''
  const spec = Object.values(product.specs || {}).find(value => hit(value))
  if (spec) return spec
  const tag = (product.tags || []).find(value => hit(value))
  if (tag) return tag
  return ''
}

/* ---------- Фильтры ---------- */

export type Filters = {
  min: string
  max: string
  materials: string[]
  subcategories: string[]
  availability: Availability[]
  specs: Record<string, string[]>
}

export const EMPTY_FILTERS: Filters = { min: '', max: '', materials: [], subcategories: [], availability: [], specs: {} }

function toNumber(value: string): number | null {
  const cleaned = value.replace(/[^\d.,]/g, '')
  if (!cleaned) return null
  return parsePrice(cleaned)
}

const inList = (list: string[], value?: string) => list.length === 0 || list.some(item => fold(item) === fold((value || '').trim()))

export function matchesFilters(product: Product, filters: Filters): boolean {
  const min = toNumber(filters.min)
  const max = toNumber(filters.max)
  if (min !== null || max !== null) {
    const price = parsePrice(product.price)
    // Товары без числовой цены не попадают под ценовой диапазон, чтобы не искажать результат.
    if (price === null) return false
    if (min !== null && price < min) return false
    if (max !== null && price > max) return false
  }
  if (!inList(filters.materials, product.material)) return false
  if (!inList(filters.subcategories, product.subcategory)) return false
  if (filters.availability.length && !filters.availability.includes(product.availability || 'in-stock')) return false
  for (const [key, values] of Object.entries(filters.specs)) {
    if (values.length && !inList(values, product.specs?.[key])) return false
  }
  return true
}

export function activeFilterCount(filters: Filters): number {
  return (filters.min.trim() ? 1 : 0) + (filters.max.trim() ? 1 : 0) + filters.materials.length + filters.subcategories.length
    + filters.availability.length + Object.values(filters.specs).reduce((sum, list) => sum + list.length, 0)
}

function uniqueValues(values: (string | undefined)[]): string[] {
  const seen = new Map<string, string>()
  for (const raw of values) {
    const value = (raw || '').trim()
    if (value && !seen.has(fold(value))) seen.set(fold(value), value)
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b, 'ru', { numeric: true, sensitivity: 'base' }))
}

export type FilterOptions = {
  materials: string[]
  subcategories: string[]
  availability: Availability[]
  specs: Record<string, string[]>
}

/** Списки значений берутся из каталога: пустые группы не показываются. */
export function collectFilterOptions(products: Product[], specKeys: string[]): FilterOptions {
  const order: Availability[] = ['in-stock', 'order', 'out']
  const present = new Set(products.map(product => product.availability || 'in-stock'))
  const specs: Record<string, string[]> = {}
  for (const key of specKeys) {
    const values = uniqueValues(products.map(product => product.specs?.[key]))
    if (values.length) specs[key] = values
  }
  return {
    materials: uniqueValues(products.map(product => product.material)),
    subcategories: uniqueValues(products.map(product => product.subcategory)),
    availability: order.filter(item => present.has(item)),
    specs
  }
}

/* ---------- localStorage-списки ---------- */

export function readIds(key: string, limit: number): string[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || '[]')
    if (!Array.isArray(parsed)) return []
    return [...new Set(parsed.filter((item): item is string => typeof item === 'string'))].slice(0, limit)
  } catch { return [] }
}

export function writeIds(key: string, ids: string[]) {
  try { localStorage.setItem(key, JSON.stringify(ids)) } catch { /* storage unavailable */ }
}

/** Последний просмотренный — первый, без дублей, не более limit. */
export function pushRecent(ids: string[], id: string, limit = RECENT_LIMIT): string[] {
  return [id, ...ids.filter(item => item !== id)].slice(0, limit)
}
