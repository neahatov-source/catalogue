export type ContactType = 'telegram' | 'whatsapp' | 'phone' | 'email' | 'vk' | 'instagram' | 'site' | 'address'
export type ContactItem = { id: string; type: ContactType; label: string; value: string; url?: string }

export const CONTACT_TYPES: Record<ContactType, { name: string; placeholder: string }> = {
  telegram: { name: 'Telegram', placeholder: '@username или t.me/username' },
  whatsapp: { name: 'WhatsApp', placeholder: '+7 900 000-00-00' },
  phone: { name: 'Телефон', placeholder: '+7 900 000-00-00' },
  email: { name: 'Почта', placeholder: 'name@example.com' },
  vk: { name: 'VK', placeholder: 'vk.com/name' },
  instagram: { name: 'Instagram', placeholder: '@username' },
  site: { name: 'Сайт / ссылка', placeholder: 'https://...' },
  address: { name: 'Адрес / где купить', placeholder: 'Город, улица, дом (откроется на карте)' }
}

const SCHEME = /^[a-z][a-z0-9+.-]*:/i

export function contactHref(item: ContactItem): string {
  const v = item.value.trim()
  if (!v) return ''
  if (item.type === 'address' && item.url?.trim()) return item.url.trim()
  if (item.type === 'address') return /^https?:\/\//i.test(v) ? v : `https://yandex.ru/maps/?text=${encodeURIComponent(v)}`
  if (SCHEME.test(v)) return /^(https?|mailto|tel):/i.test(v) ? v : ''
  if (item.type !== 'phone' && item.type !== 'email' && /^[\w-]+(\.[\w-]+)+(\/|$)/.test(v)) return `https://${v}`
  switch (item.type) {
    case 'telegram': return `https://t.me/${v.replace(/^@/, '')}`
    case 'whatsapp': return `https://wa.me/${v.replace(/\D/g, '')}`
    case 'phone': return `tel:${v.replace(/[^\d+]/g, '')}`
    case 'email': return `mailto:${v}`
    case 'vk': return `https://vk.com/${v.replace(/^@/, '')}`
    case 'instagram': return `https://instagram.com/${v.replace(/^@/, '')}`
    default: return `https://${v}`
  }
}

export function parseContacts(content: Record<string, string>): ContactItem[] {
  try {
    const parsed = JSON.parse(content.contactsJson || '[]')
    if (Array.isArray(parsed)) {
      const items = parsed.filter((item): item is ContactItem => item && typeof item.id === 'string' && typeof item.value === 'string' && item.type in CONTACT_TYPES)
        .map(item => ({ id: item.id, type: item.type, label: String(item.label || ''), value: item.value, url: (() => { const u = String(item.url || '').trim(); return !u || /^https?:\/\//i.test(u) ? u : `https://${u}` })() }))
      if (items.length) return items
    }
  } catch { /* fall back to the legacy single link */ }
  if (content.contactUrl) return [{ id: 'legacy', type: 'site', label: content.contactLabel || 'Связаться', value: content.contactUrl }]
  return []
}

export function serializeContacts(items: ContactItem[]): string {
  return JSON.stringify(items.filter(item => item.value.trim()).map(item => ({ ...item, label: item.label.trim(), value: item.value.trim(), url: item.type === 'address' ? (item.url || '').trim() : '' })))
}
