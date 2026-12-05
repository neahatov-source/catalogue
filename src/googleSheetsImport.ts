import { saveAsset } from './storage'
import type { GoogleSheetsConfig } from './storage'
import type { Product } from './types'


function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false

  for (let index = 0; index < text.length; index++) {
    const char = text[index]
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') {
        cell += '"'
        index++
      } else if (char === '"') {
        quoted = false
      } else {
        cell += char
      }
      continue
    }
    if (char === '"' && cell.length === 0) {
      quoted = true
    } else if (char === ',') {
      row.push(cell)
      cell = ''
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[index + 1] === '\n') index++
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else {
      cell += char
    }
  }

  if (cell.length || row.length) {
    row.push(cell)
    rows.push(row)
  }
  while (rows.length && rows[rows.length - 1].every(value => !value.trim())) rows.pop()
  return rows
}

export type ImportResult = {
  products: Product[]
  categories: string[]
  rows: number
  imported: number
  downloadedImages: number
  failedImages: number
}

const HEADER_ALIASES: Record<string, string[]> = {
  title: ['название', 'наименование', 'товар', 'изделие', 'услуга', 'name', 'product', 'title'],
  price: ['цена', 'стоимость', 'price', 'cost', 'сумма'],
  image: ['фото', 'фотография', 'изображение', 'ссылка на фото', 'image', 'photo', 'picture'],
  category: ['категория', 'раздел', 'тип', 'category', 'type'],
  sku: ['артикул', 'sku', 'код товара', 'код'],
  description: ['описание', 'description', 'details'],
  material: ['материал', 'material'],
  dimensions: ['размер', 'размеры', 'габариты', 'dimensions', 'size'],
  subcategory: ['подкатегория', 'подраздел', 'subcategory'],
  tags: ['теги', 'метки', 'tags'],
  availability: ['наличие', 'статус', 'доступность', 'availability', 'stock'],
  unit: ['единица', 'ед. изм.', 'единица измерения', 'unit'],
  variant: ['вариант', 'исполнение', 'цвет', 'модификация', 'variant', 'option']
}

function normalizeHeader(value: string): string {
  return value.trim().toLocaleLowerCase().replace(/[ё]/g, 'е').replace(/[._-]+/g, ' ').replace(/\s+/g, ' ')
}

function columnIndex(value: string): number {
  const normalized = value.trim().toUpperCase()
  if (!/^[A-Z]{1,3}$/.test(normalized)) return -1
  let index = 0
  for (const char of normalized) index = index * 26 + char.charCodeAt(0) - 64
  return index - 1
}

function resolveColumn(headers: string[], configured: string | undefined, aliases: string[], fallback = -1): number {
  const choice = (configured || '').trim()
  if (choice) {
    const exact = headers.findIndex(header => normalizeHeader(header) === normalizeHeader(choice))
    if (exact >= 0) return exact
  }
  // An explicitly configured column letter wins over header auto-detection.
  if (choice && /^[A-Z]{1,3}$/i.test(choice)) {
    const byLetter = columnIndex(choice)
    if (byLetter >= 0 && byLetter < headers.length) return byLetter
  }
  const normalized = headers.map(normalizeHeader)
  const aliasIndex = normalized.findIndex(header => aliases.includes(header))
  if (aliasIndex >= 0) return aliasIndex
  return fallback
}

function cellText(row: string[], index: number): string {
  return index >= 0 ? String(row[index] ?? '').trim() : ''
}

function findUrl(value: string): string {
  return value.match(/https?:\/\/[^\s]+/i)?.[0]?.replace(/[),.;]+$/, '') || ''
}

function driveDownloadUrl(value: string): string {
  const id = /(?:\/d\/|[?&]id=)([a-zA-Z0-9_-]{10,})/.exec(value)?.[1]
  return id && /drive\.google\.com/i.test(value)
    ? `https://drive.google.com/uc?export=download&id=${id}`
    : value
}

async function downloadImage(url: string): Promise<string> {
  const driveId = /(?:\/d\/|[?&]id=)([a-zA-Z0-9_-]{10,})/.exec(url)?.[1]
  const candidates = [...new Set([driveDownloadUrl(url), ...(driveId ? [`https://lh3.googleusercontent.com/d/${driveId}`] : []), url])]
  let lastError: unknown
  for (const candidate of candidates) {
    try {
      const response = await fetch(candidate, { mode: 'cors', redirect: 'follow' })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const blob = await response.blob()
      if (!blob.type.startsWith('image/')) throw new Error('Ссылка не вернула изображение')
      if (blob.size > 20 * 1024 * 1024) throw new Error('Фото больше 20 МБ')
      const extension = blob.type.includes('png') ? 'png' : blob.type.includes('webp') ? 'webp' : 'jpg'
      return await saveAsset(new File([blob], `import-${Date.now()}.${extension}`, { type: blob.type }))
    } catch (error) { lastError = error }
  }
  throw lastError instanceof Error ? lastError : new Error('Не удалось скачать фото')
}

function availabilityFrom(value: string): Product['availability'] {
  const text = normalizeHeader(value)
  if (/(^|\s)(нет|отсутств\S*|закончил\S*|out of stock|unavailable)(\s|$)/.test(text)) return 'out'
  if (/(^|\s)(под заказ|на заказ|заказ|предзаказ|order)(\s|$)/.test(text)) return 'order'
  return 'in-stock'
}

export async function importGoogleSheetsCatalog(
  spreadsheetUrl: string,
  gid: string,
  config: GoogleSheetsConfig,
  currentProducts: Product[],
  currentCategories: string[]
): Promise<ImportResult> {
  const match = spreadsheetUrl.match(/docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/)
  if (!match) throw new Error('Вставь корректную ссылку Google Sheets вида https://docs.google.com/spreadsheets/d/…')
  const spreadsheetId = match[1]
  const fromUrl = spreadsheetUrl.match(/[?#&]gid=(\d+)/)?.[1]
  const sheetGid = (gid || fromUrl || '0').trim()
  if (!/^\d+$/.test(sheetGid)) throw new Error('GID должен быть числом из адресной строки Google Sheets')

  const urls = [
    `https://docs.google.com/spreadsheets/d/${spreadsheetId}/export?format=csv&gid=${sheetGid}`,
    `https://docs.google.com/spreadsheets/d/${spreadsheetId}/gviz/tq?tqx=out:csv&gid=${sheetGid}`
  ]
  let response: Response | undefined
  let networkError = false
  for (const url of urls) {
    try {
      const candidate = await fetch(url, { method: 'GET', mode: 'cors', credentials: 'omit', cache: 'no-store' })
      if (candidate.ok) { response = candidate; break }
    } catch { networkError = true }
  }
  if (!response) {
    if (networkError) throw new Error('Не удалось подключиться к Google Sheets. Проверь интернет и доступ приложения к сети.')
    throw new Error('Google Sheets не разрешил выгрузку CSV. Включи доступ «Все, у кого есть ссылка — Читатель» или публикацию листа в интернете.')
  }

  const csv = await response.text()
  if (!csv.trim() || /<html[\s>]/i.test(csv.slice(0, 500))) {
    throw new Error('Google Sheets не отдал CSV. Таблица должна быть доступна по ссылке для чтения.')
  }
  const matrix = parseCsv(csv)
  if (matrix.length < 2) throw new Error('В таблице нет строк с товарами')
  const headers = matrix[0].map(value => String(value ?? '').trim())
  const rows = matrix.slice(1)

  const titleIndex = resolveColumn(headers, config.titleColumn, HEADER_ALIASES.title, 2)
  const priceIndex = resolveColumn(headers, config.priceColumn, HEADER_ALIASES.price, 5)
  const imageIndex = resolveColumn(headers, config.imageColumn, HEADER_ALIASES.image, 5)
  const categoryIndex = resolveColumn(headers, config.categoryColumn, HEADER_ALIASES.category, 1)
  const skuIndex = resolveColumn(headers, config.skuColumn, HEADER_ALIASES.sku)
  const descriptionIndex = resolveColumn(headers, config.descriptionColumn, HEADER_ALIASES.description)
  const materialIndex = resolveColumn(headers, config.materialColumn, HEADER_ALIASES.material)
  const dimensionsIndex = resolveColumn(headers, config.dimensionsColumn, HEADER_ALIASES.dimensions)
  const subcategoryIndex = resolveColumn(headers, config.subcategoryColumn, HEADER_ALIASES.subcategory)
  const tagsIndex = resolveColumn(headers, config.tagsColumn, HEADER_ALIASES.tags)
  const availabilityIndex = resolveColumn(headers, config.availabilityColumn, HEADER_ALIASES.availability)
  const unitIndex = resolveColumn(headers, config.unitColumn, HEADER_ALIASES.unit)
  const variantIndex = resolveColumn(headers, config.variantColumn, HEADER_ALIASES.variant)

  if (titleIndex < 0) throw new Error('Не удалось определить колонку с названием. Укажи заголовок или букву столбца в настройках.')
  const imported: Product[] = []
  const categories = new Set(currentCategories)
  const oldImported = currentProducts.filter(product => product.source === 'google-sheets')
  const lockedImported = oldImported.filter(product => product.syncLocked)
  const unlockedImported = oldImported.filter(product => !product.syncLocked)
  const manualProducts = currentProducts.filter(product => product.source !== 'google-sheets')
  const bySku = new Map(unlockedImported.filter(product => product.sku).map(product => [product.sku!.trim().toLocaleLowerCase(), product]))
  const byName = new Map(unlockedImported.map(product => [product.name.trim().toLocaleLowerCase(), product]))
  const manualBySku = new Map([...manualProducts, ...lockedImported].filter(product => product.sku).map(product => [product.sku!.trim().toLocaleLowerCase(), product]))
  const manualByName = new Map([...manualProducts, ...lockedImported].map(product => [product.name.trim().toLocaleLowerCase(), product]))
  let downloadedImages = 0
  let failedImages = 0

  for (let rowIndex = 0; rowIndex < rows.length; rowIndex++) {
    const row = rows[rowIndex].map(value => String(value ?? '').trim())
    const name = cellText(row, titleIndex)
    if (!name) continue
    const sku = cellText(row, skuIndex)
    const normalizedSku = sku.toLocaleLowerCase()
    const normalizedName = name.trim().toLocaleLowerCase()
    // A manually maintained product always wins over a matching spreadsheet row.
    // Do not create a duplicate or replace its manually entered fields.
    const manualMatch = (sku ? manualBySku.get(normalizedSku) : undefined) || manualByName.get(normalizedName)
    if (manualMatch) continue
    const lockedByRow = lockedImported.find(product => product.sourceRow === rowIndex + 2)
    if (lockedByRow) continue
    const old = (sku ? bySku.get(normalizedSku) : undefined) || byName.get(normalizedName) || lockedByRow
    let price = cellText(row, priceIndex)
    const imageCell = cellText(row, imageIndex)
    const imageUrl = findUrl(imageCell) || (imageIndex === priceIndex ? findUrl(price) : '')
    if (imageIndex === priceIndex && imageUrl) price = price.replace(imageUrl, '').trim()
    const category = cellText(row, categoryIndex) || old?.category || currentCategories[0] || 'Без категории'
    categories.add(category)

    let imageId = old?.imageId
    let imageUrlSaved = old?.imageUrl || ''
    let sourceImageUrl = old?.sourceImageUrl || ''
    if (imageUrl && imageUrl !== old?.sourceImageUrl) {
      try {
        imageId = await downloadImage(imageUrl)
        imageUrlSaved = ''
        sourceImageUrl = imageUrl
        downloadedImages++
      } catch {
        // Keep the last working image if the spreadsheet image is temporarily unavailable.
        failedImages++
      }
    }

    const tags = cellText(row, tagsIndex).split(/[,;|]/).map(tag => tag.trim()).filter(Boolean)
    const product: Product = {
      id: old?.id || (sku ? `google-sheets-${sku}` : `google-sheets-name-${normalizedName.replace(/\s+/g, '-')}`),
      sku: sku || old?.sku || '',
      code: old?.code,
      name,
      category,
      subcategory: cellText(row, subcategoryIndex) || old?.subcategory || '',
      description: cellText(row, descriptionIndex) || old?.description || '',
      price: old?.priceOverride ? old.price : price,
      dimensions: cellText(row, dimensionsIndex) || old?.dimensions || '',
      material: cellText(row, materialIndex) || old?.material || '',
      unit: cellText(row, unitIndex) || old?.unit || '',
      tags: tags.length ? tags : old?.tags || [],
      availability: availabilityIndex >= 0 ? availabilityFrom(cellText(row, availabilityIndex)) : old?.availability || 'in-stock',
      variants: old?.variants || [],
      gallery: old?.gallery || [],
      specs: old?.specs || {},
      hidden: old?.hidden || false,
      imageId,
      imageUrl: imageUrlSaved,
      imageMissing: !(imageId || imageUrlSaved),
      priceOverride: Boolean(old?.priceOverride),
      source: 'google-sheets',
      sourceRow: rowIndex + 2,
      sourceImageUrl,
      createdAt: old?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString()
    }
    const sameProduct = imported.find(item => item.name.trim().toLocaleLowerCase() === name.trim().toLocaleLowerCase())
    if (sameProduct) {
      const label = cellText(row, variantIndex) || `Вариант ${(sameProduct.gallery || []).length + 2}`
      if (imageId && imageId !== sameProduct.imageId) {
        sameProduct.gallery = [...(sameProduct.gallery || []), { id: `sheet-variant-${rowIndex + 2}`, label, imageId }]
      }
      if (label && !sameProduct.variants?.includes(label)) sameProduct.variants = [...(sameProduct.variants || []), label]
    } else {
      const label = cellText(row, variantIndex)
      if (label) product.variants = [...(product.variants || []), label]
      // Two rows with the same SKU but different names must not share an id.
      if (imported.some(item => item.id === product.id)) product.id = `${product.id}-${rowIndex + 2}`
      imported.push(product)
    }
  }

  // Preserve manually created products and legacy rows imported from local spreadsheets.
  // This importer only owns rows previously synchronized from Google Sheets.
  const manual = manualProducts
  return {
    products: [...manual, ...lockedImported, ...imported],
    categories: [...categories],
    rows: rows.length,
    imported: imported.length,
    downloadedImages,
    failedImages
  }
}
