import React, { useEffect, useMemo, useState } from 'react'
import ReactDOM from 'react-dom/client'
import '../styles.css'
import '../fonts.css'
import '../fontLoader'
import './tg.css'
import { loadCloudCatalog, saveCloudCatalog, signInTelegram, uploadCloudImage } from '../cloud'
import type { CatalogState } from '../storage'
import type { Product, ProductImage, Availability } from '../types'
import { formatPrice, migrateProfile, normalizeCategories } from '../profiles'
import { CONTACT_TYPES, parseContacts, serializeContacts } from '../contacts'
import type { ContactItem, ContactType } from '../contacts'
import { parseAbout, serializeAbout } from '../about'
import type { About } from '../about'
import { applyAppearance, parseAppearance, serializeAppearance } from '../appearance'
import type { Appearance } from '../appearance'
import AppearancePanel from '../AppearancePanel'

// Редактор сайта внутри Telegram. Использует те же модули и тот же каталог, что и сайт.
const tg = (window as any).Telegram?.WebApp
const makeId = () => typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `item-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
const splitList = (value: string) => [...new Set(value.split(/[,;\n]/).map(item => item.trim()).filter(Boolean))]

type Tab = 'products' | 'categories' | 'texts' | 'contacts' | 'about' | 'look'
const TABS: [Tab, string][] = [['products', 'Товары'], ['categories', 'Категории'], ['texts', 'Тексты'], ['contacts', 'Контакты'], ['about', 'О нас'], ['look', 'Вид']]
const TEXT_FIELDS: [string, string][] = [['brand', 'Название сайта'], ['subtitle', 'Подзаголовок'], ['catalogTitle', 'Заголовок каталога'], ['footerText', 'Текст в подвале'], ['contactLabel', 'Текст кнопки контактов'], ['pageSize', 'Сколько карточек показывать сразу (4–200)']]

type Ctx = { state: CatalogState; token: string; save: (next: CatalogState, ok?: string) => Promise<boolean>; toast: (text: string) => void; upload: (file: File) => Promise<string> }

function Photos({ ctx, main, gallery, onMain, onGallery }: { ctx: Ctx; main: string; gallery: ProductImage[]; onMain: (url: string) => void; onGallery: (list: ProductImage[]) => void }) {
  const [busy, setBusy] = useState(false)
  async function add(files: FileList | null, asMain: boolean) {
    if (!files?.length) return
    setBusy(true)
    try {
      const urls: string[] = []
      for (const file of Array.from(files)) urls.push(await ctx.upload(file))
      if (asMain) { onMain(urls[0]); onGallery([...gallery, ...urls.slice(1).map(imageUrl => ({ id: makeId(), imageUrl }))]) }
      else onGallery([...gallery, ...urls.map(imageUrl => ({ id: makeId(), imageUrl }))])
    } catch (error) { ctx.toast(error instanceof Error ? error.message : 'Не удалось загрузить фото') }
    setBusy(false)
  }
  return <div className="tg-form">
    <div className="tg-photos">
      {main && <div><img src={main} alt=""/><button type="button" aria-label="Убрать главное фото" onClick={() => onMain('')}>×</button></div>}
      {gallery.map(item => item.imageUrl && <div key={item.id}><img src={item.imageUrl} alt=""/><button type="button" aria-label="Убрать фото" onClick={() => onGallery(gallery.filter(photo => photo.id !== item.id))}>×</button></div>)}
    </div>
    <label>{main ? 'Добавить в галерею' : 'Главное фото'}<input type="file" accept="image/*" multiple disabled={busy} onChange={event => { void add(event.target.files, !main); event.target.value = '' }}/></label>
    {busy && <small>Загружаю…</small>}
  </div>
}

function ProductEditor({ ctx, product, onClose }: { ctx: Ctx; product: Product | null; onClose: () => void }) {
  const { state } = ctx
  const fields = migrateProfile(state.profile).fields
  const [f, setF] = useState(() => ({
    name: product?.name || '', sku: product?.sku || '', category: product?.category || state.categories[0] || 'Без категории', subcategory: product?.subcategory || '',
    description: product?.description || '', price: product?.price || '', dimensions: product?.dimensions || '', material: product?.material || '', unit: product?.unit || 'шт',
    tags: (product?.tags || []).join(', '), variants: (product?.variants || []).join(', '), availability: (product?.availability || 'in-stock') as Availability,
    specs: { ...(product?.specs || {}) } as Record<string, string>
  }))
  const [main, setMain] = useState(product?.imageUrl || '')
  const [gallery, setGallery] = useState<ProductImage[]>(product?.gallery || [])
  const [saving, setSaving] = useState(false)
  const set = (patch: Partial<typeof f>) => setF(previous => ({ ...previous, ...patch }))
  const input = (key: 'name' | 'sku' | 'subcategory' | 'price' | 'dimensions' | 'material' | 'unit' | 'tags' | 'variants', label: string, placeholder = '') =>
    <label>{label}<input value={f[key]} placeholder={placeholder} onChange={event => set({ [key]: event.target.value })}/></label>

  async function submit() {
    if (!f.name.trim()) { ctx.toast('Укажи название'); return }
    setSaving(true)
    const now = new Date().toISOString()
    const item: Product = {
      ...(product || {}),
      id: product?.id || makeId(),
      name: f.name.trim(), sku: f.sku.trim(), category: f.category.trim() || 'Без категории', subcategory: f.subcategory.trim(),
      description: f.description, price: f.price, dimensions: f.dimensions, material: f.material, unit: f.unit,
      tags: splitList(f.tags), variants: splitList(f.variants), availability: f.availability,
      specs: Object.fromEntries(Object.entries(f.specs).map(([key, value]) => [key, value.trim()]).filter(([, value]) => value)),
      imageUrl: main, imageId: undefined, gallery, imageMissing: !(main || gallery.length),
      priceOverride: product?.source === 'google-sheets' || product?.source === 'excel' ? Boolean(product.priceOverride || f.price !== product.price) : true,
      source: product?.source || 'manual',
      syncLocked: Boolean(product?.syncLocked || product?.source === 'google-sheets' || product?.source === 'excel'),
      hidden: product?.hidden || false, createdAt: product?.createdAt || now, updatedAt: now
    }
    const products = product ? state.products.map(p => p.id === product.id ? item : p) : [item, ...state.products]
    const ok = await ctx.save({ ...state, products, categories: normalizeCategories([...state.categories, item.category]) }, 'Карточка сохранена')
    setSaving(false)
    if (ok) onClose()
  }
  async function patchProduct(change: (p: Product) => Product | null, text: string) {
    if (!product) return
    const products = state.products.flatMap(p => p.id === product.id ? (change(p) ? [change(p)!] : []) : [p])
    if (await ctx.save({ ...state, products }, text)) onClose()
  }

  return <div className="tg-form">
    <h3>{product ? 'Редактировать карточку' : 'Новая карточка'}</h3>
    {input('name', 'Название')}
    <div className="tg-row">{input('price', 'Цена', '1 500 ₽')}{input('unit', 'Единица')}</div>
    <label>Категория<input list="tg-cats" value={f.category} onChange={event => set({ category: event.target.value })}/><datalist id="tg-cats">{state.categories.map(c => <option key={c} value={c}/>)}</datalist></label>
    <label>Описание<textarea rows={4} value={f.description} onChange={event => set({ description: event.target.value })}/></label>
    <label>Наличие<select value={f.availability} onChange={event => set({ availability: event.target.value as Availability })}><option value="in-stock">В наличии</option><option value="order">Под заказ</option><option value="out">Нет в наличии</option></select></label>
    <Photos ctx={ctx} main={main} gallery={gallery} onMain={setMain} onGallery={setGallery}/>
    <div className="tg-row">{input('sku', 'Артикул')}{input('subcategory', 'Подкатегория')}</div>
    <div className="tg-row">{input('dimensions', 'Размеры')}{input('material', 'Материал')}</div>
    {fields.map(field => <label key={field.key}>{field.label}<input value={f.specs[field.key] || ''} onChange={event => set({ specs: { ...f.specs, [field.key]: event.target.value } })}/></label>)}
    {input('tags', 'Теги (через запятую)')}
    {input('variants', 'Варианты исполнения (через запятую)')}
    {product && <div className="tg-row">
      <button type="button" className="secondary-button" onClick={() => void patchProduct(p => ({ ...p, hidden: !p.hidden, updatedAt: new Date().toISOString() }), product.hidden ? 'Товар снова виден' : 'Товар скрыт')}>{product.hidden ? 'Показать' : 'Скрыть'}</button>
      <button type="button" className="secondary-button tg-danger" onClick={() => { if (window.confirm(`Удалить «${product.name}»?`)) void patchProduct(() => null, 'Карточка удалена') }}>Удалить</button>
    </div>}
    <div className="tg-footer"><button type="button" className="secondary-button" onClick={onClose}>Назад</button><button type="button" className="primary-button" disabled={saving} onClick={() => void submit()}>{saving ? 'Сохраняю…' : 'Сохранить'}</button></div>
  </div>
}

function Products({ ctx }: { ctx: Ctx }) {
  const [editing, setEditing] = useState<Product | 'new' | null>(null)
  const [query, setQuery] = useState('')
  const list = useMemo(() => {
    const q = query.trim().toLowerCase()
    return ctx.state.products.filter(p => !q || [p.name, p.sku, p.category, p.material].some(v => (v || '').toLowerCase().includes(q)))
  }, [ctx.state.products, query])
  if (editing) return <ProductEditor ctx={ctx} product={editing === 'new' ? null : editing} onClose={() => setEditing(null)}/>
  return <div className="tg-form">
    <div className="tg-row"><input placeholder="Поиск" value={query} onChange={event => setQuery(event.target.value)}/><button type="button" className="primary-button" onClick={() => setEditing('new')}>+ Добавить</button></div>
    <div>{list.map(p => <button type="button" className="tg-item" key={p.id} onClick={() => setEditing(p)}>
      {p.imageUrl ? <img src={p.imageUrl} alt="" loading="lazy"/> : <span className="tg-thumb"/>}
      <span><b>{p.name}{p.hidden && <span className="tg-badge">скрыто</span>}</b><small>{formatPrice(p.price) || 'без цены'} · {p.category}</small></span>
    </button>)}{!list.length && <p className="tg-card">Ничего не найдено</p>}</div>
  </div>
}

function Categories({ ctx }: { ctx: Ctx }) {
  const [name, setName] = useState('')
  const { state } = ctx
  async function add() {
    const value = name.trim()
    if (!value) return
    if (state.categories.some(c => c.toLocaleLowerCase() === value.toLocaleLowerCase())) { ctx.toast('Такая категория уже есть'); return }
    if (await ctx.save({ ...state, categories: [...state.categories, value] }, 'Категория добавлена')) setName('')
  }
  async function remove(value: string) {
    if (state.products.some(p => p.category === value)) { ctx.toast('Нельзя удалить: в категории есть товары'); return }
    if (window.confirm(`Удалить категорию «${value}»?`)) await ctx.save({ ...state, categories: state.categories.filter(c => c !== value) }, 'Категория удалена')
  }
  return <div className="tg-form">
    <div className="tg-row"><input placeholder="Новая категория" value={name} onChange={event => setName(event.target.value)}/><button type="button" className="primary-button" onClick={() => void add()}>Добавить</button></div>
    {state.categories.map(c => <div className="tg-card tg-row" key={c}><span style={{ flex: 1 }}>{c} <small>({state.products.filter(p => p.category === c).length})</small></span><button type="button" className="secondary-button tg-danger" onClick={() => void remove(c)}>Удалить</button></div>)}
  </div>
}

function Texts({ ctx }: { ctx: Ctx }) {
  const [draft, setDraft] = useState<Record<string, string>>(() => Object.fromEntries(TEXT_FIELDS.map(([key]) => [key, ctx.state.content?.[key] || ''])))
  return <div className="tg-form">
    {TEXT_FIELDS.map(([key, label]) => <label key={key}>{label}<input value={draft[key]} inputMode={key === 'pageSize' ? 'numeric' : undefined} onChange={event => setDraft({ ...draft, [key]: key === 'pageSize' ? event.target.value.replace(/\D/g, '').slice(0, 3) : event.target.value })}/></label>)}
    <div className="tg-footer"><button type="button" className="primary-button" onClick={() => void ctx.save({ ...ctx.state, content: { ...ctx.state.content, ...draft } }, 'Тексты сохранены')}>Сохранить</button></div>
  </div>
}

function Contacts({ ctx }: { ctx: Ctx }) {
  const [items, setItems] = useState<ContactItem[]>(() => parseContacts(ctx.state.content || {}))
  const patch = (id: string, change: Partial<ContactItem>) => setItems(previous => previous.map(row => row.id === id ? { ...row, ...change } : row))
  const move = (id: string, step: -1 | 1) => setItems(previous => {
    const from = previous.findIndex(row => row.id === id), to = from + step
    if (from < 0 || to < 0 || to >= previous.length) return previous
    const next = [...previous]; [next[from], next[to]] = [next[to], next[from]]; return next
  })
  return <div className="tg-form">
    {items.map(item => <div className="tg-card tg-form" key={item.id}>
      <select value={item.type} onChange={event => patch(item.id, { type: event.target.value as ContactType })}>{Object.entries(CONTACT_TYPES).map(([key, info]) => <option key={key} value={key}>{info.name}</option>)}</select>
      <input placeholder="Подпись (необязательно)" value={item.label} onChange={event => patch(item.id, { label: event.target.value })}/>
      <input placeholder={CONTACT_TYPES[item.type].placeholder} value={item.value} onChange={event => patch(item.id, { value: event.target.value })}/>
      {item.type === 'address' && <input inputMode="url" placeholder="Ссылка на Яндекс.Карты" value={item.url || ''} onChange={event => patch(item.id, { url: event.target.value })}/>}
      <div className="tg-row"><button type="button" className="secondary-button" onClick={() => move(item.id, -1)}>↑</button><button type="button" className="secondary-button" onClick={() => move(item.id, 1)}>↓</button><button type="button" className="secondary-button tg-danger" onClick={() => setItems(items.filter(row => row.id !== item.id))}>Удалить</button></div>
    </div>)}
    <button type="button" className="secondary-button" onClick={() => setItems([...items, { id: makeId(), type: 'telegram', label: '', value: '' }])}>+ Добавить контакт</button>
    <div className="tg-footer"><button type="button" className="primary-button" onClick={() => void ctx.save({ ...ctx.state, content: { ...ctx.state.content, contactsJson: serializeContacts(items), contactUrl: '' } }, 'Контакты сохранены')}>Сохранить</button></div>
  </div>
}

function AboutEditor({ ctx }: { ctx: Ctx }) {
  const [d, setD] = useState<About>(() => parseAbout(ctx.state.content?.aboutJson))
  const [busy, setBusy] = useState(false)
  const set = (patch: Partial<About>) => setD(previous => ({ ...previous, ...patch }))
  async function addImages(files: FileList | null) {
    if (!files?.length) return
    setBusy(true)
    try {
      const added: { id: string; url: string }[] = []
      for (const file of Array.from(files)) added.push({ id: makeId(), url: await ctx.upload(file) })
      setD(previous => ({ ...previous, images: [...previous.images, ...added] }))
    } catch (error) { ctx.toast(error instanceof Error ? error.message : 'Не удалось загрузить фото') }
    setBusy(false)
  }
  return <div className="tg-form">
    <label className="tg-check"><input type="checkbox" checked={d.enabled} onChange={event => set({ enabled: event.target.checked })}/> Показывать блок «О нас» на сайте</label>
    <label>Заголовок<input value={d.title} onChange={event => set({ title: event.target.value })}/></label>
    <label>Текст (# заголовок, ## подзаголовок, - список, **жирный**, *курсив*, [текст](https://…))<textarea rows={9} value={d.text} onChange={event => set({ text: event.target.value })}/></label>
    <label>Заголовок галереи<input value={d.galleryTitle} onChange={event => set({ galleryTitle: event.target.value })}/></label>
    {d.contacts.map((item, index) => {
      const patch = (change: Partial<ContactItem>) => set({ contacts: d.contacts.map(row => row.id === item.id ? { ...row, ...change } : row) })
      const move = (step: -1 | 1) => { const to = index + step; if (to < 0 || to >= d.contacts.length) return; const next = [...d.contacts]; [next[index], next[to]] = [next[to], next[index]]; set({ contacts: next }) }
      return <div className="tg-card tg-form" key={item.id}>
        <select value={item.type} onChange={event => patch({ type: event.target.value as ContactType })}>{Object.entries(CONTACT_TYPES).map(([key, info]) => <option key={key} value={key}>{info.name}</option>)}</select>
        <input placeholder="Текст (необязательно)" value={item.label} onChange={event => patch({ label: event.target.value })}/>
        <input placeholder={CONTACT_TYPES[item.type].placeholder} value={item.value} onChange={event => patch({ value: event.target.value })}/>
        <div className="tg-row"><button type="button" className="secondary-button" onClick={() => move(-1)}>↑</button><button type="button" className="secondary-button" onClick={() => move(1)}>↓</button><button type="button" className="secondary-button tg-danger" onClick={() => set({ contacts: d.contacts.filter(row => row.id !== item.id) })}>Удалить</button></div>
      </div>
    })}
    <button type="button" className="secondary-button" onClick={() => set({ contacts: [...d.contacts, { id: makeId(), type: 'instagram', label: '', value: '' }] })}>+ Добавить ссылку</button>
    {d.links.trim() && <label>Старые ссылки (текстом, можно очистить после переноса в список выше)<textarea rows={3} value={d.links} onChange={event => set({ links: event.target.value })}/></label>}
    <div className="tg-photos">{d.images.map(image => <div key={image.id}><img src={image.url} alt=""/><button type="button" aria-label="Убрать фото" onClick={() => set({ images: d.images.filter(item => item.id !== image.id) })}>×</button></div>)}</div>
    <label>Добавить фото в галерею<input type="file" accept="image/*" multiple disabled={busy} onChange={event => { void addImages(event.target.files); event.target.value = '' }}/></label>
    <label className="tg-check"><input type="checkbox" checked={d.catalogButton} onChange={event => set({ catalogButton: event.target.checked })}/> Кнопка «К каталогу»</label>
    <label>Подпись кнопки каталога<input value={d.catalogLabel} onChange={event => set({ catalogLabel: event.target.value })}/></label>
    <label>Адрес / где купить (под кнопками)<input value={d.addressTitle} onChange={event => set({ addressTitle: event.target.value })}/></label>
    <label>Ссылка на Яндекс.Карты<input inputMode="url" value={d.addressUrl} placeholder="https://yandex.ru/maps/-/..." onChange={event => set({ addressUrl: event.target.value })}/></label>
    <div className="tg-footer"><button type="button" className="primary-button" disabled={busy} onClick={() => void ctx.save({ ...ctx.state, content: { ...ctx.state.content, aboutJson: serializeAbout(d) } }, 'Блок «О нас» сохранён')}>Сохранить</button></div>
  </div>
}

function Look({ ctx, onClose }: { ctx: Ctx; onClose: () => void }) {
  const [draft, setDraft] = useState<Appearance>(() => parseAppearance(ctx.state.content?.appearanceJson))
  useEffect(() => { void applyAppearance(draft) }, [draft])
  useEffect(() => () => { void applyAppearance(parseAppearance(ctx.state.content?.appearanceJson)) }, [ctx.state.content?.appearanceJson])
  return <div className="tg-look"><AppearancePanel draft={draft} onChange={setDraft} onCancel={onClose} onSave={() => void ctx.save({ ...ctx.state, content: { ...ctx.state.content, appearanceJson: serializeAppearance(draft) } }, 'Внешний вид сохранён')}/></div>
}

function App() {
  const [state, setState] = useState<CatalogState | null>(null)
  const [token, setToken] = useState('')
  const [error, setError] = useState('')
  const [tab, setTab] = useState<Tab>('products')
  const [notice, setNotice] = useState('')
  const toast = (text: string) => { setNotice(text); window.setTimeout(() => setNotice(current => current === text ? '' : current), 3000) }

  useEffect(() => {
    tg?.ready(); tg?.expand()
    document.documentElement.dataset.theme = tg?.colorScheme === 'light' ? 'light' : 'dark'
    ;(async () => {
      try {
        if (!tg?.initData) throw new Error('Открой редактор из Telegram-бота (команда /app).')
        const session = await signInTelegram(tg.initData)
        const remote = await loadCloudCatalog(session.access_token)
        setToken(session.access_token)
        setState({ products: [], categories: [], content: {}, ...(remote || {}) } as CatalogState)
      } catch (e) { setError(e instanceof Error ? e.message : 'Не удалось открыть редактор') }
    })()
  }, [])

  useEffect(() => { if (state) void applyAppearance(parseAppearance(state.content?.appearanceJson), false) }, [state === null])

  if (error) return <div className="tg-center">{error}</div>
  if (!state || !token) return <div className="tg-center">Загрузка…</div>

  async function put(next: CatalogState, access: string) { await saveCloudCatalog(next, access) }
  const ctx: Ctx = {
    state, token, toast,
    upload: file => uploadCloudImage(file, token),
    save: async (next, ok = 'Сохранено') => {
      try {
        try { await put(next, token) } catch (first) {
          // Сессия могла истечь: получаем новую по подписи Telegram и повторяем один раз. Конфликт версий (409) не повторяем.
          if (first instanceof Error && /изменён/.test(first.message)) throw first
          const session = await signInTelegram(tg.initData)
          setToken(session.access_token)
          await put(next, session.access_token)
        }
        setState(next); toast(ok); tg?.HapticFeedback?.notificationOccurred?.('success'); return true
      } catch (e) { toast(`НЕ сохранено: ${e instanceof Error ? e.message : 'ошибка сервера'}`); return false }
    }
  }

  return <div className="tg-app">
    <nav className="tg-tabs">{TABS.map(([key, label]) => <button type="button" key={key} className={tab === key ? 'on' : ''} onClick={() => setTab(key)}>{label}</button>)}</nav>
    {tab === 'products' && <Products ctx={ctx}/>}
    {tab === 'categories' && <Categories ctx={ctx}/>}
    {tab === 'texts' && <Texts ctx={ctx}/>}
    {tab === 'contacts' && <Contacts ctx={ctx}/>}
    {tab === 'about' && <AboutEditor ctx={ctx}/>}
    {tab === 'look' && <Look ctx={ctx} onClose={() => setTab('products')}/>}
    {notice && <div className="tg-toast" role="status">{notice}</div>}
  </div>
}

ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>)
