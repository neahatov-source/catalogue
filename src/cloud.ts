import type { CatalogState } from './storage'

// Local catalog server; the API is same-origin (Vite proxy in dev, the Node server in production).
export const isCloudConfigured = true
const API = '/api'

let revision = ''

async function request(path: string, init: RequestInit = {}) {
  const response = await fetch(`${API}${path}`, { cache: 'no-store', ...init })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.error || data.message || `Ошибка сервера (${response.status})`)
  const header = response.headers.get('X-Revision')
  if (header) revision = header
  return data
}

export type AdminSession = { access_token: string; refresh_token?: string; expires_in?: number; user: { id: string; email?: string } }

export async function signInAdmin(email: string, password: string): Promise<AdminSession> {
  return request('/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) })
}
export async function refreshAdminSession(refreshToken: string): Promise<AdminSession> {
  return request('/refresh', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh_token: refreshToken }) })
}
export async function signInTelegram(initData: string): Promise<AdminSession> {
  return request('/tg-auth', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ initData }) })
}
export async function signOutAdmin(token: string): Promise<void> {
  await request('/logout', { method: 'POST', headers: { Authorization: `Bearer ${token}` } })
}
export async function loadCloudCatalog(token?: string): Promise<CatalogState | null> {
  const data = await request('/catalog', token ? { headers: { Authorization: `Bearer ${token}` } } : {})
  return data && Array.isArray(data.products) ? data as CatalogState : null
}
export async function saveCloudCatalog(state: CatalogState, token: string): Promise<void> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }
  if (revision) headers['If-Match'] = revision
  const result = await request('/catalog', { method: 'PUT', headers, body: JSON.stringify(state) })
  if (result?.revision) revision = result.revision
}
export async function downloadCatalogXlsx(token: string): Promise<Blob> {
  const response = await fetch(`${API}/export.xlsx`, { cache: 'no-store', headers: { Authorization: `Bearer ${token}` } })
  if (!response.ok) {
    const data = await response.json().catch(() => ({}))
    throw new Error(data.error || `Ошибка сервера (${response.status})`)
  }
  return response.blob()
}
export async function uploadCloudImage(file: File, token: string): Promise<string> {
  const result = await request('/upload', { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': file.type || 'application/octet-stream', 'X-File-Name': encodeURIComponent(file.name) }, body: file })
  return result.url
}
