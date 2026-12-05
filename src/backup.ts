import type { CatalogState } from './storage'
import { uploadCloudImage } from './cloud'

type PackedAsset = { url: string; name: string; type: string; data: string }
type BackupFile = {
  format: 'ostrovok-backup-v2'
  createdAt: string
  state: CatalogState
  assets: PackedAsset[]
}

const isServerUpload = (url?: string): url is string => typeof url === 'string' && url.startsWith('/uploads/')

function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  const chunkSize = 0x8000
  for (let i = 0; i < bytes.length; i += chunkSize) binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize))
  return btoa(binary)
}

function base64ToBytes(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value)
  const bytes = new Uint8Array(new ArrayBuffer(binary.length))
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

function collectUploadUrls(state: CatalogState): string[] {
  const urls = new Set<string>()
  for (const product of state.products || []) {
    if (isServerUpload(product.imageUrl)) urls.add(product.imageUrl)
    for (const item of product.gallery || []) if (isServerUpload(item.imageUrl)) urls.add(item.imageUrl)
  }
  return [...urls]
}

/** Packs the catalog together with every photo stored on the server. */
export async function exportCatalogBackup(state: CatalogState): Promise<Blob> {
  const assets: PackedAsset[] = []
  for (const url of collectUploadUrls(state)) {
    try {
      const response = await fetch(url, { cache: 'no-store' })
      if (!response.ok) continue
      const blob = await response.blob()
      assets.push({ url, name: url.split('/').pop() || 'image', type: blob.type || 'application/octet-stream', data: bytesToBase64(new Uint8Array(await blob.arrayBuffer())) })
    } catch { /* a missing photo must not block the backup */ }
  }
  const backup: BackupFile = { format: 'ostrovok-backup-v2', createdAt: new Date().toISOString(), state, assets }
  return new Blob([JSON.stringify(backup)], { type: 'application/json' })
}

/**
 * Reads a backup, uploads its photos to the server and returns the catalog state
 * with photo URLs rewritten to the new uploads. Nothing local is modified.
 */
export async function readCatalogBackup(file: File, token: string): Promise<CatalogState> {
  let parsed: BackupFile
  try { parsed = JSON.parse(await file.text()) as BackupFile } catch { throw new Error('Файл повреждён или не является JSON') }
  if (parsed.format !== 'ostrovok-backup-v2' || !parsed.state || !Array.isArray(parsed.state.products) || !Array.isArray(parsed.assets)) {
    throw new Error('Это не резервная копия каталога (нужен формат ostrovok-backup-v2)')
  }
  const mapping = new Map<string, string>()
  for (const asset of parsed.assets) {
    const upload = new File([base64ToBytes(asset.data)], asset.name, { type: asset.type })
    mapping.set(asset.url, await uploadCloudImage(upload, token))
  }
  const remap = (url?: string) => (url && mapping.get(url)) || url
  return {
    ...parsed.state,
    products: parsed.state.products.map(product => ({
      ...product,
      imageUrl: remap(product.imageUrl),
      gallery: (product.gallery || []).map(item => ({ ...item, imageUrl: remap(item.imageUrl) }))
    }))
  }
}
