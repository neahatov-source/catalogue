import type { CatalogProfile, CatalogTemplate, ProfileField } from './types'

export const TEMPLATE_LABELS: Record<CatalogTemplate, string> = {
  print3d: '3D-печать',
  shop: 'Магазин товаров',
  services: 'Каталог услуг',
  universal: 'Универсальный каталог'
}

function field(key: string, label: string): ProfileField { return { key, label } }

export function createProfile(template: CatalogTemplate): CatalogProfile {
  const fields: Record<CatalogTemplate, ProfileField[]> = {
    print3d: [field('technology', 'Технология'), field('color', 'Цвет'), field('finish', 'Обработка')],
    shop: [field('manufacturer', 'Производитель'), field('color', 'Цвет'), field('model', 'Модель')],
    services: [field('duration', 'Срок выполнения'), field('result', 'Результат'), field('serviceArea', 'Зона обслуживания')],
    universal: [field('manufacturer', 'Производитель'), field('origin', 'Происхождение')]
  }
  return { template, fields: fields[template].map(item => ({ ...item })) }
}

export function migrateProfile(value: unknown): CatalogProfile {
  const data = value && typeof value === 'object' ? value as Partial<CatalogProfile> : {}
  const template = ['print3d', 'shop', 'services', 'universal'].includes(String(data.template))
    ? data.template as CatalogTemplate
    : 'print3d'
  const defaults = createProfile(template)
  const fields = Array.isArray(data.fields)
    ? data.fields.filter(item => item && typeof item.key === 'string' && typeof item.label === 'string' && item.key.trim() && item.label.trim()).map(item => ({ key: item.key.trim(), label: item.label.trim() }))
    : defaults.fields
  return { template, fields }
}

export function normalizeCategories(values: unknown): string[] {
  if (!Array.isArray(values)) return ['Полимер', 'FDM']
  const seen = new Set<string>()
  const result: string[] = []
  for (const raw of values) {
    if (typeof raw !== 'string') continue
    const value = raw.trim()
    const key = value.toLocaleLowerCase()
    if (value && !seen.has(key)) { seen.add(key); result.push(value) }
  }
  return result.length ? result : ['Полимер', 'FDM']
}

export function parsePrice(value: string | number | undefined): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (value === undefined || value === null) return null

  // Accept values such as "1 500 ₽", "1.500,50", "1,500.50" and "1,500".
  const source = String(value).replace(/[\u00a0\u202f]/g, ' ')
  const match = source.match(/[-+]?\s*\d[\d\s.,]*/)
  if (!match) return null

  let numeric = match[0].replace(/\s/g, '')
  const sign = numeric.startsWith('-') ? '-' : ''
  numeric = numeric.replace(/^[-+]/, '')
  const commaPositions = [...numeric.matchAll(/,/g)].map(item => item.index ?? -1)
  const dotPositions = [...numeric.matchAll(/\./g)].map(item => item.index ?? -1)

  if (commaPositions.length && dotPositions.length) {
    // The rightmost separator is decimal; all earlier separators are grouping.
    const decimalPosition = Math.max(commaPositions[commaPositions.length - 1], dotPositions[dotPositions.length - 1])
    const integerPart = numeric.slice(0, decimalPosition).replace(/[.,]/g, '')
    const decimalPart = numeric.slice(decimalPosition + 1).replace(/[.,]/g, '')
    numeric = decimalPart ? `${integerPart}.${decimalPart}` : integerPart
  } else {
    const separator = commaPositions.length ? ',' : dotPositions.length ? '.' : ''
    if (separator) {
      const parts = numeric.split(separator)
      const lastPart = parts[parts.length - 1]
      const isThousandsGrouping = parts.length > 1 && parts[0].length <= 3 && lastPart.length === 3 && parts.slice(1).every(part => part.length === 3)
      if (isThousandsGrouping) {
        numeric = parts.join('')
      } else if (parts.length > 2) {
        const decimalPart = parts.pop() || ''
        numeric = `${parts.join('')}.${decimalPart}`
      } else {
        numeric = numeric.replace(separator, '.')
      }
    }
  }

  const parsed = Number(`${sign}${numeric}`)
  return Number.isFinite(parsed) ? parsed : null
}

// Приводит цену к единому виду "1 500 ₽". Нечисловые значения ("по запросу", диапазоны) возвращаются как есть.
export function formatPrice(value: string | number | undefined | null): string {
  if (value === undefined || value === null) return ''
  const raw = String(value).replace(/[\u00a0\u202f]/g, ' ').trim()
  if (!raw) return ''
  const stripped = raw.replace(/₽|(?<![\p{L}\d])(?:руб(?:лей|ля|\.)?|р\.?|rub|rur)(?![\p{L}])/giu, '').trim()
  if (!/^[-+]?\s*\d[\d\s.,]*$/.test(stripped)) return raw
  const parsed = parsePrice(stripped)
  if (parsed === null) return raw
  const formatted = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 }).format(parsed).replace(/[\u00a0\u202f]/g, ' ')
  return `${formatted} ₽`
}
