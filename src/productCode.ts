import type { Product } from './types'

// Короткий код товара для ссылок (#p=k7m2xq). Без похожих символов (0/o, 1/l/i).
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789'
const LENGTH = 6

function hash(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619) }
  return h >>> 0
}

function makeCode(seed: string): string {
  let out = ''
  let state = hash(seed) || 1
  for (let i = 0; i < LENGTH; i++) {
    state = Math.imul(state ^ (state >>> 15), 2246822507) >>> 0
    state = (state ^ Math.imul(state ^ (state >>> 13), 3266489909)) >>> 0
    out += ALPHABET[state % ALPHABET.length]
  }
  return out
}

export const isValidCode = (code?: string): code is string => typeof code === 'string' && /^[a-z0-9]{4,12}$/.test(code)

/** Возвращает тот же список, если у всех товаров уже есть уникальные коды; иначе новый список с досчитанными кодами. */
export function ensureCodes(products: Product[]): Product[] {
  const used = new Set<string>()
  const keep = new Set<string>()
  for (const product of products) {
    if (isValidCode(product.code) && !used.has(product.code)) { used.add(product.code); keep.add(product.id) }
  }
  if (keep.size === products.length) return products
  return products.map(product => {
    if (keep.has(product.id)) return product
    let salt = 0
    let code = makeCode(product.id)
    while (used.has(code)) code = makeCode(product.id + '#' + (++salt))
    used.add(code)
    return { ...product, code }
  })
}

export const findByCode = (products: Product[], value: string): Product | undefined =>
  products.find(item => item.code === value) || products.find(item => item.id === value)
