import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

const API = 'https://api.telegram.org'
const HELP = [
  'Управление сайтом. Всё делается кнопками, команды для быстрого доступа:',
  '/menu — главное меню',
  '/add — добавить карточку',
  '/list — список товаров, /find текст — поиск',
  '/cats — категории',
  '/texts — тексты сайта',
  '/contacts — контакты в шапке',
  '/about — блок «О нас»',
  '/cancel — отменить текущее действие'
].join('\n')
const NO_KEYBOARD = { remove_keyboard: true }
const norm = value => String(value ?? '').trim().replace(/^@/, '').toLowerCase()
const PAGE = 8

const FIELDS = {
  name: 'Название', price: 'Цена', category: 'Категория', description: 'Описание', sku: 'Артикул',
  material: 'Материал', dimensions: 'Размеры', unit: 'Единица', subcategory: 'Подкатегория',
  tags: 'Теги (через запятую)', variants: 'Варианты (через запятую)'
}
const FIELD_ROWS = [['name', 'price', 'category'], ['description', 'sku', 'material'], ['dimensions', 'unit', 'subcategory'], ['tags', 'variants']]

// Единый вид цены: "1 500 ₽". Нечисловые значения возвращаются как есть. Логика совпадает с formatPrice в src/profiles.ts.
const formatPrice = value => {
  const raw = String(value ?? '').replace(/[\u00a0\u202f]/g, ' ').trim()
  if (!raw) return ''
  const stripped = raw.replace(/₽|(?<![\p{L}\d])(?:руб(?:лей|ля|\.)?|р\.?|rub|rur)(?![\p{L}])/giu, '').trim()
  if (!/^[-+]?\s*\d[\d\s.,]*$/.test(stripped)) return raw
  let n = stripped.replace(/\s/g, '')
  const lastSep = Math.max(n.lastIndexOf(','), n.lastIndexOf('.'))
  const tail = n.slice(lastSep + 1)
  if (lastSep >= 0 && !/^[-+]?\d{1,3}([.,]\d{3})+$/.test(n)) n = n.slice(0, lastSep).replace(/[.,]/g, '') + '.' + tail
  else n = n.replace(/[.,]/g, '')
  const num = Number(n)
  if (!Number.isFinite(num)) return raw
  return new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 }).format(num).replace(/[\u00a0\u202f]/g, ' ') + ' ₽'
}
const LIST_FIELDS = new Set(['tags', 'variants'])
const AVAIL = ['in-stock', 'order', 'out']
const AVAIL_LABEL = { 'in-stock': 'В наличии', order: 'Под заказ', out: 'Нет в наличии' }
const TEXTS = {
  brand: 'Название сайта', subtitle: 'Подзаголовок', catalogTitle: 'Заголовок каталога',
  footerText: 'Текст в подвале', contactLabel: 'Подпись кнопки контактов', pageSize: 'Карточек сразу (4–200)'
}
const CONTACT_TYPES = { telegram: 'Telegram', whatsapp: 'WhatsApp', phone: 'Телефон', email: 'Почта', vk: 'VK', instagram: 'Instagram', site: 'Сайт', address: 'Адрес / где купить' }
const ABOUT_FIELDS = { title: 'Заголовок', text: 'Текст', galleryTitle: 'Заголовок галереи', contactsLabel: 'Подпись кнопки контактов', catalogLabel: 'Подпись кнопки каталога', addressTitle: 'Адрес (название под кнопками)', addressUrl: 'Ссылка на Яндекс.Карты' }

const splitList = value => [...new Set(String(value).split(/[,;\n]/).map(item => item.trim()).filter(Boolean))]
const btn = (text, data) => ({ text, callback_data: data })
const kb = rows => ({ inline_keyboard: rows })
const clip = (value, max) => { const s = String(value ?? ''); return s.length > max ? s.slice(0, max - 1) + '…' : s }

function readContacts(content) {
  try {
    const parsed = JSON.parse(content.contactsJson || '[]')
    if (Array.isArray(parsed)) return parsed.filter(item => item && typeof item.id === 'string' && typeof item.value === 'string' && item.type in CONTACT_TYPES)
  } catch { /* ignore */ }
  return []
}
function readAbout(content) {
  const base = { enabled: false, title: 'О нас', galleryTitle: 'Галерея', text: '', images: [], contactsButton: true, catalogButton: true, contactsLabel: 'Контакты', catalogLabel: 'К каталогу', addressTitle: '', addressUrl: '' }
  try {
    const data = JSON.parse(content.aboutJson || '{}')
    if (data && typeof data === 'object') return { ...base, ...data, images: Array.isArray(data.images) ? data.images.filter(item => item && item.url) : [] }
  } catch { /* ignore */ }
  return base
}

// Бот на long polling: исходящие запросы к api.telegram.org, входящие порты не нужны.
export function startTelegramBot({ token, allowedUser, webAppUrl, stateFile, uploadDir, enqueue, atomicWrite, detectImage }) {
  const allowed = new Set((Array.isArray(allowedUser) ? allowedUser : [allowedUser]).map(norm).filter(Boolean))
  const pending = new Map()
  const queries = new Map()
  let stopped = false

  async function call(method, body = {}) {
    const response = await fetch(`${API}/bot${token}/${method}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const data = await response.json().catch(() => ({}))
    if (!data.ok) {
      const error = new Error(data.description || `Telegram ${response.status}`)
      error.code = data.error_code || response.status
      throw error
    }
    return data.result
  }
  const say = (chat, text, extra = {}) => call('sendMessage', { chat_id: chat, text: clip(text, 4000), ...extra }).catch(error => console.warn('[telegram] sendMessage:', error.message))
  async function show(chat, msgId, view) {
    const [text, markup] = view
    if (msgId) {
      try { return await call('editMessageText', { chat_id: chat, message_id: msgId, text: clip(text, 4000), reply_markup: markup }) } catch (error) {
        if (/not modified/i.test(error.message)) return
      }
    }
    return say(chat, text, { reply_markup: markup })
  }

  // Команды принимаются только от пользователя из конфига (числовой id или username), остальные игнорируются молча.
  const isAllowed = from => Boolean(from) && !from.is_bot && (allowed.has(String(from.id)) || Boolean(from.username && allowed.has(norm(from.username))))

  // ---------- хранилище ----------
  async function readState() {
    const state = JSON.parse(await fs.readFile(stateFile, 'utf8'))
    if (!Array.isArray(state.products)) state.products = []
    if (!Array.isArray(state.categories)) state.categories = []
    if (!state.content || typeof state.content !== 'object') state.content = {}
    return state
  }
  const mutate = fn => enqueue(async () => {
    const state = await readState()
    const result = await fn(state)
    await atomicWrite(stateFile, JSON.stringify(state, null, 2))
    return result
  })

  async function download(fileId) {
    const info = await call('getFile', { file_id: fileId })
    const response = await fetch(`${API}/file/bot${token}/${info.file_path}`)
    if (!response.ok) throw new Error(`Не удалось скачать фото (${response.status})`)
    const bytes = Buffer.from(await response.arrayBuffer())
    const ext = detectImage(bytes)
    if (!ext) throw new Error('Поддерживаются JPG, PNG, WEBP и GIF')
    const name = crypto.randomUUID() + ext
    await fs.writeFile(path.join(uploadDir, name), bytes)
    return '/uploads/' + name
  }
  const fileIdOf = message => message.photo?.length ? message.photo[message.photo.length - 1].file_id : ((message.document?.mime_type || '').startsWith('image/') ? message.document.file_id : '')

  const touch = product => {
    product.updatedAt = new Date().toISOString()
    if (product.source === 'google-sheets' || product.source === 'excel') product.syncLocked = true
  }

  // ---------- представления ----------
  const menuView = () => ['Главное меню', kb([
    [btn('Товары', 'pl:0'), btn('Добавить товар', 'add')],
    [btn('Категории', 'cl'), btn('Тексты сайта', 'tx')],
    [btn('Контакты', 'ct'), btn('О нас', 'ab')]
  ])]

  async function listView(chat, page) {
    const state = await readState()
    const q = (queries.get(chat) || '').toLowerCase()
    const all = state.products.filter(p => !q || [p.name, p.sku, p.category, p.material].some(v => String(v || '').toLowerCase().includes(q))).reverse()
    const pages = Math.max(1, Math.ceil(all.length / PAGE))
    const current = Math.min(Math.max(0, page), pages - 1)
    const rows = all.slice(current * PAGE, current * PAGE + PAGE).map(p => [btn(clip((p.hidden ? '[скрыто] ' : '') + p.name + (p.price ? ' — ' + formatPrice(p.price) : ''), 60), 'p:' + p.id)])
    const nav = []
    if (current > 0) nav.push(btn('« Назад', 'pl:' + (current - 1)))
    if (current < pages - 1) nav.push(btn('Вперёд »', 'pl:' + (current + 1)))
    if (nav.length) rows.push(nav)
    rows.push([btn('Поиск', 'sr'), ...(q ? [btn('Сбросить поиск', 'sx')] : []), btn('Меню', 'm')])
    return [`Товары${q ? ` (поиск: ${q})` : ''}: ${all.length}. Страница ${current + 1}/${pages}`, kb(rows)]
  }

  async function cardView(id) {
    const state = await readState()
    const p = state.products.find(item => item.id === id)
    if (!p) return ['Карточка не найдена.', kb([[btn('К списку', 'pl:0')]])]
    const photos = (p.imageUrl ? 1 : 0) + (p.gallery || []).filter(item => item.imageUrl).length
    const lines = [
      p.name + (p.hidden ? '  [скрыто с сайта]' : ''),
      `Цена: ${formatPrice(p.price) || '—'}${p.unit ? ' / ' + p.unit : ''}`,
      `Категория: ${p.category || '—'}${p.subcategory ? ' / ' + p.subcategory : ''}`,
      `Наличие: ${AVAIL_LABEL[p.availability || 'in-stock']}`,
      `Артикул: ${p.sku || '—'}`,
      `Материал: ${p.material || '—'}`,
      `Размеры: ${p.dimensions || '—'}`,
      `Теги: ${(p.tags || []).join(', ') || '—'}`,
      `Варианты: ${(p.variants || []).join(', ') || '—'}`,
      `Фото: ${photos}`,
      '',
      clip(p.description || 'Описания нет', 1500)
    ]
    const rows = FIELD_ROWS.map(row => row.map(key => btn(FIELDS[key].split(' (')[0], `e:${id}:${key}`)))
    rows.push([btn('Наличие: ' + AVAIL_LABEL[p.availability || 'in-stock'], 'av:' + id)])
    rows.push([btn('Добавить фото', 'ph:' + id), btn('Удалить все фото', 'pc:' + id)])
    rows.push([btn(p.hidden ? 'Показать на сайте' : 'Скрыть с сайта', 'hd:' + id), btn('Удалить', 'dl:' + id)])
    rows.push([btn('« К списку', 'pl:0')])
    return [lines.join('\n'), kb(rows)]
  }

  async function catsView() {
    const state = await readState()
    const rows = state.categories.map((name, index) => [btn(`${clip(name, 40)} (${state.products.filter(p => p.category === name).length})`, 'noop'), btn('Удалить', 'cd:' + index)])
    rows.push([btn('Добавить категорию', 'ca'), btn('Меню', 'm')])
    return ['Категории. Удалить можно только пустую.', kb(rows)]
  }

  async function textsView() {
    const state = await readState()
    const lines = Object.entries(TEXTS).map(([key, label]) => `${label}: ${state.content[key] || '—'}`)
    const rows = Object.entries(TEXTS).map(([key, label]) => [btn(label, 'te:' + key)])
    rows.push([btn('Меню', 'm')])
    return ['Тексты сайта\n\n' + lines.join('\n'), kb(rows)]
  }

  async function contactsView() {
    const state = await readState()
    const list = readContacts(state.content)
    const lines = list.map((item, index) => `${index + 1}. ${CONTACT_TYPES[item.type]}${item.label ? ' (' + item.label + ')' : ''}: ${item.value}${item.url ? '\n   ' + item.url : ''}`)
    const rows = list.map((item, index) => [btn(`${index + 1}. ${CONTACT_TYPES[item.type]}`, 'noop'), btn('Вверх', 'ku:' + item.id), btn('Удалить', 'kd:' + item.id)])
    rows.push([btn('Добавить контакт', 'ka'), btn('Меню', 'm')])
    return ['Контакты в шапке\n\n' + (lines.join('\n') || 'Пока пусто.'), kb(rows)]
  }

  async function aboutView() {
    const state = await readState()
    const a = readAbout(state.content)
    const lines = [
      `Блок «О нас»: ${a.enabled ? 'показывается' : 'скрыт'}`,
      `Заголовок: ${a.title || '—'}`,
      `Заголовок галереи: ${a.galleryTitle || '—'}`,
      `Фото в галерее: ${a.images.length}`,
      `Кнопка контактов: ${a.contactsButton ? 'да' : 'нет'} (${a.contactsLabel})`,
      `Кнопка каталога: ${a.catalogButton ? 'да' : 'нет'} (${a.catalogLabel})`,
      `Адрес: ${a.addressTitle || '—'}`,
      `Ссылка на карту: ${a.addressUrl || '—'}`,
      '',
      clip(a.text || 'Текст не задан', 1200)
    ]
    const rows = [[btn(a.enabled ? 'Скрыть блок' : 'Показать блок', 'at')]]
    rows.push(Object.keys(ABOUT_FIELDS).slice(0, 3).map(key => btn(ABOUT_FIELDS[key].split(' ')[0] + (key === 'galleryTitle' ? ' галереи' : ''), 'ae:' + key)))
    rows.push([btn('Подпись контактов', 'ae:contactsLabel'), btn('Подпись каталога', 'ae:catalogLabel')])
    rows.push([btn('Адрес', 'ae:addressTitle'), btn('Ссылка на карту', 'ae:addressUrl')])
    rows.push([btn('Кнопка контактов: ' + (a.contactsButton ? 'вкл' : 'выкл'), 'ab1'), btn('Кнопка каталога: ' + (a.catalogButton ? 'вкл' : 'выкл'), 'ab2')])
    rows.push([btn('Добавить фото', 'ap'), btn('Удалить все фото', 'ac')])
    rows.push([btn('Меню', 'm')])
    return ['О нас\n\n' + lines.join('\n'), kb(rows)]
  }

  // ---------- добавление карточки ----------
  async function askAdd(chat, draft) {
    if (draft.step === 'name') return say(chat, 'Название товара:', { reply_markup: NO_KEYBOARD })
    if (draft.step === 'category') {
      const list = (await readState().catch(() => ({ categories: [] }))).categories
      const markup = list.length ? { keyboard: list.map(item => [{ text: item }]), resize_keyboard: true, one_time_keyboard: true } : NO_KEYBOARD
      return say(chat, 'Категория (выбери кнопкой или напиши новую):', { reply_markup: markup })
    }
    if (draft.step === 'price') return say(chat, 'Цена (например, 1500 ₽) или /skip:', { reply_markup: NO_KEYBOARD })
    if (draft.step === 'description') return say(chat, 'Описание или /skip:')
    return say(chat, 'Пришли фото (можно несколько, первое станет главным). Когда закончишь, отправь /save. Без фото — сразу /save.')
  }

  async function saveDraft(draft) {
    const urls = []
    for (const fileId of draft.photos) urls.push(await download(fileId))
    const now = new Date().toISOString()
    const product = {
      id: crypto.randomUUID(), name: draft.name, category: draft.category, description: draft.description || '', price: draft.price || '',
      dimensions: '', material: '', imageUrl: urls[0] || '', gallery: urls.slice(1).map(url => ({ id: crypto.randomUUID(), imageUrl: url })),
      imageMissing: urls.length === 0, source: 'manual', availability: 'in-stock', hidden: false, tags: [], variants: [], specs: {}, createdAt: now, updatedAt: now
    }
    await mutate(state => {
      if (!state.categories.includes(product.category)) state.categories.push(product.category)
      state.products.push(product)
    })
    return product
  }

  // ---------- изменения ----------
  async function setField(id, field, raw) {
    return mutate(state => {
      const p = state.products.find(item => item.id === id)
      if (!p) throw new Error('Карточка не найдена')
      const value = raw === '-' ? '' : raw
      if (field === 'name' && !value.trim()) throw new Error('Название не может быть пустым')
      if (field === 'category') {
        p.category = value.trim() || 'Без категории'
        if (!state.categories.includes(p.category)) state.categories.push(p.category)
      } else if (LIST_FIELDS.has(field)) p[field] = splitList(value)
      else p[field] = value.trim().slice(0, field === 'description' ? 5000 : 200)
      if (field === 'price' && (p.source === 'google-sheets' || p.source === 'excel')) p.priceOverride = true
      touch(p)
      return p
    })
  }

  async function addPhotoTo(id, fileId) {
    const url = await download(fileId)
    await mutate(state => {
      const p = state.products.find(item => item.id === id)
      if (!p) throw new Error('Карточка не найдена')
      if (!p.imageUrl) p.imageUrl = url
      else p.gallery = [...(p.gallery || []), { id: crypto.randomUUID(), imageUrl: url }]
      p.imageMissing = false
      touch(p)
    })
  }

  const setContent = (patch) => mutate(state => { Object.assign(state.content, patch) })
  const setAbout = (change) => mutate(state => {
    const a = readAbout(state.content)
    change(a)
    state.content.aboutJson = JSON.stringify(a)
  })

  // ---------- обработка сообщений ----------
  async function onMessage(message) {
    if (!message.chat || message.chat.type !== 'private' || !isAllowed(message.from)) return
    const chat = message.chat.id
    const text = (message.text || '').trim()
    const command = text.startsWith('/') ? text.split(/\s/)[0].split('@')[0].toLowerCase() : ''
    const arg = command ? text.slice(text.split(/\s/)[0].length).trim() : ''
    const pend = pending.get(chat)

    if (command === '/cancel') { pending.delete(chat); return say(chat, 'Отменено.', { reply_markup: NO_KEYBOARD }).then(() => show(chat, 0, menuView())) }
    if (command === '/start' || command === '/help') { pending.delete(chat); await say(chat, HELP, { reply_markup: NO_KEYBOARD }); return show(chat, 0, menuView()) }
    if (command === '/menu') { pending.delete(chat); return show(chat, 0, menuView()) }
    if (command === '/add') { const fresh = { kind: 'add', step: 'name', photos: [] }; pending.set(chat, fresh); return askAdd(chat, fresh) }
    if (command === '/list') { pending.delete(chat); queries.delete(chat); return show(chat, 0, await listView(chat, 0)) }
    if (command === '/find') { pending.delete(chat); if (arg) queries.set(chat, arg); else queries.delete(chat); return show(chat, 0, await listView(chat, 0)) }
    if (command === '/cats') { pending.delete(chat); return show(chat, 0, await catsView()) }
    if (command === '/texts') { pending.delete(chat); return show(chat, 0, await textsView()) }
    if (command === '/contacts') { pending.delete(chat); return show(chat, 0, await contactsView()) }
    if (command === '/about') { pending.delete(chat); return show(chat, 0, await aboutView()) }
    if (command === '/app' && webAppUrl) return say(chat, 'Редактор сайта:', { reply_markup: { inline_keyboard: [[{ text: 'Открыть редактор', web_app: { url: webAppUrl } }]] } })

    if (!pend) return show(chat, 0, menuView())

    try {
      if (pend.kind === 'add') {
        if (pend.step === 'photos') {
          const fileId = fileIdOf(message)
          if (fileId) { pend.photos.push(fileId); return say(chat, `Фото: ${pend.photos.length}. Ещё фото или /save.`) }
          if (command === '/save') {
            const product = await saveDraft(pend)
            pending.delete(chat)
            await say(chat, `Добавлено: ${product.name} (${product.category}), фото: ${pend.photos.length}.`, { reply_markup: NO_KEYBOARD })
            return show(chat, 0, await cardView(product.id))
          }
          return say(chat, 'Пришли фото или отправь /save.')
        }
        const skip = command === '/skip'
        if (skip && (pend.step === 'name' || pend.step === 'category')) return say(chat, 'Это поле обязательно.')
        if (!text || (command && !skip)) return say(chat, 'Нужен текст. Для отмены: /cancel.')
        if (pend.step === 'name') pend.name = text.slice(0, 200)
        else if (pend.step === 'category') pend.category = text.slice(0, 100)
        else if (pend.step === 'price') pend.price = skip ? '' : text.slice(0, 100)
        else if (pend.step === 'description') pend.description = skip ? '' : text.slice(0, 5000)
        pend.step = { name: 'category', category: 'price', price: 'description', description: 'photos' }[pend.step]
        return askAdd(chat, pend)
      }

      if (pend.kind === 'photos') {
        const fileId = fileIdOf(message)
        if (fileId) { await addPhotoTo(pend.id, fileId); pend.count = (pend.count || 0) + 1; return say(chat, `Добавлено фото: ${pend.count}. Ещё или /done.`) }
        if (command === '/done') { pending.delete(chat); return show(chat, 0, await cardView(pend.id)) }
        return say(chat, 'Пришли фото или отправь /done.')
      }

      if (pend.kind === 'aboutphotos') {
        const fileId = fileIdOf(message)
        if (fileId) {
          const url = await download(fileId)
          await setAbout(a => { a.images.push({ id: crypto.randomUUID(), url }) })
          pend.count = (pend.count || 0) + 1
          return say(chat, `Добавлено фото: ${pend.count}. Ещё или /done.`)
        }
        if (command === '/done') { pending.delete(chat); return show(chat, 0, await aboutView()) }
        return say(chat, 'Пришли фото или отправь /done.')
      }

      if (!text || (command && command !== '/skip')) return say(chat, 'Нужен текст. Для отмены: /cancel.')

      if (pend.kind === 'field') {
        await setField(pend.id, pend.field, text)
        pending.delete(chat)
        return show(chat, 0, await cardView(pend.id))
      }
      if (pend.kind === 'text') {
        let value = text === '-' ? '' : text
        if (pend.key === 'pageSize') value = value.replace(/\D/g, '').slice(0, 3)
        await setContent({ [pend.key]: value })
        pending.delete(chat)
        return show(chat, 0, await textsView())
      }
      if (pend.kind === 'about') {
        await setAbout(a => { a[pend.field] = text === '-' ? '' : text })
        pending.delete(chat)
        return show(chat, 0, await aboutView())
      }
      if (pend.kind === 'catnew') {
        const value = text.slice(0, 100)
        await mutate(state => { if (!state.categories.some(c => c.toLowerCase() === value.toLowerCase())) state.categories.push(value) })
        pending.delete(chat)
        return show(chat, 0, await catsView())
      }
      if (pend.kind === 'search') {
        queries.set(chat, text)
        pending.delete(chat)
        return show(chat, 0, await listView(chat, 0))
      }
      if (pend.kind === 'contact') {
        if (pend.step === 'value') {
          pend.value = text.slice(0, 200)
          pend.step = 'label'
          return say(chat, 'Подпись (необязательно) или /skip:')
        }
        if (pend.step === 'label') {
          pend.label = command === '/skip' ? '' : text.slice(0, 60)
          if (pend.type === 'address') { pend.step = 'url'; return say(chat, 'Ссылка на Яндекс.Карты (покажется под названием) или /skip:') }
        }
        let url = ''
        if (pend.step === 'url' && command !== '/skip') { url = text.trim().slice(0, 500); if (url && !/^https?:\/\//i.test(url)) url = 'https://' + url }
        const label = pend.label || ''
        await mutate(state => {
          const list = readContacts(state.content)
          list.push({ id: crypto.randomUUID(), type: pend.type, label, value: pend.value, url })
          state.content.contactsJson = JSON.stringify(list)
          state.content.contactUrl = ''
        })
        pending.delete(chat)
        return show(chat, 0, await contactsView())
      }
    } catch (error) {
      console.error('[telegram]', error)
      return say(chat, 'Ошибка: ' + error.message + '. Повтори или /cancel.')
    }
  }

  // ---------- обработка кнопок ----------
  async function onCallback(query) {
    const chat = query.message?.chat?.id
    if (!chat || query.message.chat.type !== 'private' || !isAllowed(query.from)) return
    call('answerCallbackQuery', { callback_query_id: query.id }).catch(() => {})
    const msg = query.message.message_id
    const [action, a, b] = String(query.data || '').split(':')
    const ask = (pendingState, text) => { pending.set(chat, pendingState); return say(chat, text + '\nОтмена: /cancel') }
    try {
      switch (action) {
        case 'noop': return
        case 'm': pending.delete(chat); return show(chat, msg, menuView())
        case 'add': { const fresh = { kind: 'add', step: 'name', photos: [] }; pending.set(chat, fresh); return askAdd(chat, fresh) }
        case 'pl': pending.delete(chat); return show(chat, msg, await listView(chat, Number(a) || 0))
        case 'sr': return ask({ kind: 'search' }, 'Что искать (название, артикул, категория, материал)?')
        case 'sx': queries.delete(chat); return show(chat, msg, await listView(chat, 0))
        case 'p': pending.delete(chat); return show(chat, msg, await cardView(a))
        case 'e': {
          if (!(b in FIELDS)) return
          if (b === 'category') {
            const state = await readState()
            const rows = state.categories.map((name, index) => [btn(clip(name, 50), `sc:${a}:${index}`)])
            rows.push([btn('« Назад', 'p:' + a)])
            pending.set(chat, { kind: 'field', id: a, field: 'category' })
            return show(chat, msg, ['Выбери категорию или напиши новую сообщением.', kb(rows)])
          }
          const hint = b === 'name' ? '' : ' Чтобы очистить поле, отправь «-».'
          return ask({ kind: 'field', id: a, field: b }, `${FIELDS[b]}: введи новое значение.${hint}`)
        }
        case 'sc': {
          const state = await readState()
          const name = state.categories[Number(b)]
          if (name === undefined) return
          await setField(a, 'category', name)
          pending.delete(chat)
          return show(chat, msg, await cardView(a))
        }
        case 'av': {
          await mutate(state => {
            const p = state.products.find(item => item.id === a)
            if (!p) throw new Error('Карточка не найдена')
            p.availability = AVAIL[(AVAIL.indexOf(p.availability || 'in-stock') + 1) % AVAIL.length]
            touch(p)
          })
          return show(chat, msg, await cardView(a))
        }
        case 'hd': {
          await mutate(state => {
            const p = state.products.find(item => item.id === a)
            if (!p) throw new Error('Карточка не найдена')
            p.hidden = !p.hidden
            touch(p)
          })
          return show(chat, msg, await cardView(a))
        }
        case 'ph': return ask({ kind: 'photos', id: a }, 'Пришли фото (первое станет главным, если его ещё нет). Когда закончишь: /done.')
        case 'pc': {
          await mutate(state => {
            const p = state.products.find(item => item.id === a)
            if (!p) throw new Error('Карточка не найдена')
            p.imageUrl = ''; p.gallery = []; p.imageMissing = true
            touch(p)
          })
          return show(chat, msg, await cardView(a))
        }
        case 'dl': return show(chat, msg, ['Удалить карточку без возможности восстановления?', kb([[btn('Да, удалить', 'dy:' + a), btn('Отмена', 'p:' + a)]])])
        case 'dy': {
          await mutate(state => { state.products = state.products.filter(item => item.id !== a) })
          return show(chat, msg, await listView(chat, 0))
        }
        case 'cl': pending.delete(chat); return show(chat, msg, await catsView())
        case 'ca': return ask({ kind: 'catnew' }, 'Название новой категории:')
        case 'cd': {
          const result = await mutate(state => {
            const name = state.categories[Number(a)]
            if (name === undefined) return 'Категория не найдена.'
            if (state.products.some(p => p.category === name)) return `Нельзя удалить «${name}»: в ней есть товары.`
            state.categories.splice(Number(a), 1)
            return ''
          })
          if (result) await say(chat, result)
          return show(chat, msg, await catsView())
        }
        case 'tx': pending.delete(chat); return show(chat, msg, await textsView())
        case 'te': return TEXTS[a] ? ask({ kind: 'text', key: a }, `${TEXTS[a]}: введи новое значение. Чтобы очистить, отправь «-».`) : undefined
        case 'ct': pending.delete(chat); return show(chat, msg, await contactsView())
        case 'ka': return show(chat, msg, ['Тип контакта:', kb([...Object.entries(CONTACT_TYPES).map(([key, name]) => [btn(name, 'kt:' + key)]), [btn('« Назад', 'ct')]])])
        case 'kt': return a in CONTACT_TYPES ? ask({ kind: 'contact', type: a, step: 'value' }, `${CONTACT_TYPES[a]}: введи значение (@username, номер, адрес или ссылка).`) : undefined
        case 'kd': {
          await mutate(state => { state.content.contactsJson = JSON.stringify(readContacts(state.content).filter(item => item.id !== a)) })
          return show(chat, msg, await contactsView())
        }
        case 'ku': {
          await mutate(state => {
            const list = readContacts(state.content)
            const index = list.findIndex(item => item.id === a)
            if (index > 0) [list[index - 1], list[index]] = [list[index], list[index - 1]]
            state.content.contactsJson = JSON.stringify(list)
          })
          return show(chat, msg, await contactsView())
        }
        case 'ab': pending.delete(chat); return show(chat, msg, await aboutView())
        case 'at': await setAbout(x => { x.enabled = !x.enabled }); return show(chat, msg, await aboutView())
        case 'ab1': await setAbout(x => { x.contactsButton = !x.contactsButton }); return show(chat, msg, await aboutView())
        case 'ab2': await setAbout(x => { x.catalogButton = !x.catalogButton }); return show(chat, msg, await aboutView())
        case 'ae': return ABOUT_FIELDS[a] ? ask({ kind: 'about', field: a }, `${ABOUT_FIELDS[a]}: введи новое значение. Чтобы очистить, отправь «-».${a === 'text' ? '\nРазметка: # заголовок, ## подзаголовок, - список, **жирный**, *курсив*, [текст](https://…)' : ''}`) : undefined
        case 'ap': return ask({ kind: 'aboutphotos' }, 'Пришли фото для галереи. Когда закончишь: /done.')
        case 'ac': await setAbout(x => { x.images = [] }); return show(chat, msg, await aboutView())
      }
    } catch (error) {
      console.error('[telegram]', error)
      await say(chat, 'Ошибка: ' + error.message)
    }
  }

  async function poll() {
    let offset = 0
    try {
      const me = await call('getMe')
      console.log(`[telegram] бот @${me.username} запущен`)
      await call('setMyCommands', { commands: [
        { command: 'menu', description: 'Главное меню' }, { command: 'add', description: 'Добавить карточку' }, { command: 'list', description: 'Список товаров' },
        { command: 'cats', description: 'Категории' }, { command: 'texts', description: 'Тексты сайта' }, { command: 'contacts', description: 'Контакты' },
        { command: 'about', description: 'Блок «О нас»' }, { command: 'cancel', description: 'Отменить действие' }
      ] }).catch(error => console.warn('[telegram] commands:', error.message))
      if (webAppUrl) await call('setChatMenuButton', { menu_button: { type: 'web_app', text: 'Редактор', web_app: { url: webAppUrl } } }).catch(error => console.warn('[telegram] menu button:', error.message))
    } catch (error) {
      console.error('[telegram] ошибка проверки токена:', error.message)
      if (error.code === 401) return
    }
    while (!stopped) {
      try {
        const updates = await call('getUpdates', { offset, timeout: 25, allowed_updates: ['message', 'callback_query'] })
        for (const update of updates) {
          offset = update.update_id + 1
          if (update.message) await onMessage(update.message).catch(error => console.error('[telegram]', error))
          else if (update.callback_query) await onCallback(update.callback_query).catch(error => console.error('[telegram]', error))
        }
      } catch (error) {
        if (error.code === 401) { console.error('[telegram] токен отклонён, бот остановлен'); return }
        console.warn('[telegram]', error.message)
        await new Promise(resolve => setTimeout(resolve, 5000))
      }
    }
  }

  poll()
  return () => { stopped = true }
}
