import type { CatalogProfile, Product } from './types'

export type GoogleSheetsConfig = {
  sheetName: string
  titleColumn: string
  priceColumn: string
  imageColumn: string
  categoryColumn: string
  spreadsheetUrl: string
  gid: string
  skuColumn?: string
  descriptionColumn?: string
  materialColumn?: string
  dimensionsColumn?: string
  subcategoryColumn?: string
  tagsColumn?: string
  availabilityColumn?: string
  unitColumn?: string
  variantColumn?: string
  autoSync?: boolean
}

/** Legacy type name retained for compatibility with existing catalog backups. */
export type ExcelConfig = GoogleSheetsConfig

export type CatalogState = {
  products: Product[]
  categories: string[]
  content: Record<string, string>
  excelConfig?: GoogleSheetsConfig
  profile?: CatalogProfile
}

type AssetRecord = { id: string; blob: Blob; name: string; type: string; savedAt: number }

// Local IndexedDB is used only as a temporary buffer for photos before they are uploaded to the server.
const DB_NAME = 'ostrovok-offline'
const DB_VERSION = 1
let database: Promise<IDBDatabase> | undefined
const objectUrls = new Map<string, string>()

function openDatabase(): Promise<IDBDatabase> {
  if (database) return database
  database = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains('records')) db.createObjectStore('records', { keyPath: 'key' })
      if (!db.objectStoreNames.contains('assets')) db.createObjectStore('assets', { keyPath: 'id' })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error || new Error('Не удалось открыть локальное хранилище'))
  })
  return database
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

export async function saveAsset(file: File): Promise<string> {
  const db = await openDatabase()
  const id = typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `asset-${Date.now()}-${Math.random().toString(36).slice(2)}`
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('assets', 'readwrite')
    tx.objectStore('assets').put({ id, blob: file, name: file.name, type: file.type || 'application/octet-stream', savedAt: Date.now() } satisfies AssetRecord)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error || new Error('Не удалось сохранить фотографию'))
  })
  return id
}

export async function getAssetFile(id?: string): Promise<File | undefined> {
  if (!id) return undefined
  const db = await openDatabase()
  const record = await requestResult(db.transaction('assets', 'readonly').objectStore('assets').get(id)) as AssetRecord | undefined
  if (!record?.blob) return undefined
  return new File([record.blob], record.name || 'catalog-image', { type: record.type || record.blob.type })
}

export async function getAssetUrl(id?: string): Promise<string | undefined> {
  if (!id) return undefined
  const cached = objectUrls.get(id)
  if (cached) return cached
  const db = await openDatabase()
  const record = await requestResult(db.transaction('assets', 'readonly').objectStore('assets').get(id)) as AssetRecord | undefined
  if (!record?.blob) return undefined
  const url = URL.createObjectURL(record.blob)
  objectUrls.set(id, url)
  return url
}

export async function deleteAsset(id?: string): Promise<void> {
  if (!id) return
  const db = await openDatabase()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('assets', 'readwrite')
    tx.objectStore('assets').delete(id)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
  const url = objectUrls.get(id)
  if (url) URL.revokeObjectURL(url)
  objectUrls.delete(id)
}
