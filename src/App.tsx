import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { observeCards } from './reveal'
import {
  Search, Plus, X, Pencil, Trash2, ArrowUpRight, ChevronRight, LockKeyhole, Lock, Settings,
  Image as ImageIcon, RefreshCw, Save, ArrowDownWideNarrow,
  Eye, EyeOff, Tag, Layers, SlidersHorizontal, Check, Star, Phone, ChevronDown, Sun, Moon, Palette, ChevronUp, History, MapPin, Copy
} from 'lucide-react'
import {
  EMPTY_FILTERS, RECENT_KEY, RECENT_LIMIT,
  activeFilterCount, collectFilterOptions, fold, highlightParts, matchHint, matchesFilters,
  pushRecent, readIds, searchScore, writeIds
} from './catalogTools'
import type { Filters } from './catalogTools'
import {
  deleteAsset, getAssetUrl, getAssetFile
} from './storage'
import { exportCatalogBackup, readCatalogBackup } from './backup'
import type { CatalogState, GoogleSheetsConfig } from './storage'
import { importGoogleSheetsCatalog } from './googleSheetsImport'
import type { Product, ProductImage, CatalogProfile, CatalogTemplate, Availability } from './types'
import { createProfile, migrateProfile, formatPrice, normalizeCategories, parsePrice, TEMPLATE_LABELS } from './profiles'
import { isCloudConfigured, loadCloudCatalog, saveCloudCatalog, signInAdmin, signOutAdmin, refreshAdminSession, uploadCloudImage, downloadCatalogXlsx } from './cloud'

import { CONTACT_TYPES, contactHref, parseContacts, serializeContacts } from './contacts'
import { fontsReady as loadedFonts } from './fontLoader'
import { applyAppearance, defaultAppearance, parseAppearance, serializeAppearance } from './appearance'
import type { Appearance } from './appearance'
import AppearancePanel from './AppearancePanel'
import VisualEditor from './VisualEditor'
import { AboutSection, parseAbout, serializeAbout } from './about'
import { InfoPage, infoPageFromPath, INFO_TITLES, parseInfoTexts, buildPagesJson, defaultInfoText, parseSeller, serializeSeller, DEFAULT_SELLER, SELLER_KIND_LABELS } from './infoPages'
import type { InfoPageKey, Seller } from './infoPages'
import type { About } from './about'
import { ensureCodes, findByCode } from './productCode'
import ProductPage, { FavoriteButton } from './ProductPage'
import { changePage } from './pageTransition'
import type { ContactItem, ContactType } from './contacts'

const DEFAULT_CATEGORIES = ['Полимер', 'FDM']
const DEFAULT_CONTENT = {
  brand: 'да ты гонишь',
  subtitle: '',
  catalogTitle: 'Каталог изделий',
  footerText: '',
  contactLabel: 'Контакты',
  contactUrl: '',
  contactsJson: '',
  appearanceJson: '',
  aboutJson: '',
  pagesJson: '',
  pageSize: ''
}
type SiteContent = typeof DEFAULT_CONTENT
type SortOrder = 'default' | 'asc' | 'desc' | 'name-asc' | 'name-desc' | 'newest'
type ProductForm = {
  name: string
  sku: string
  category: string
  subcategory: string
  description: string
  price: string
  dimensions: string
  material: string
  unit: string
  tags: string
  variants: string
  availability: Availability
  specs: Record<string, string>
}

const BLANK: ProductForm = {
  name: '', sku: '', category: 'Полимер', subcategory: '', description: '', price: '',
  dimensions: '', material: '', unit: 'шт', tags: '', variants: '', availability: 'in-stock', specs: {}
}
const EMPTY_SHEETS_CONFIG: GoogleSheetsConfig = {
  sheetName: '', titleColumn: 'C', priceColumn: 'F', imageColumn: 'F', categoryColumn: 'B',
  spreadsheetUrl: '', gid: '0', skuColumn: '', descriptionColumn: '', materialColumn: '',
  dimensionsColumn: '', subcategoryColumn: '', tagsColumn: '', availabilityColumn: '', unitColumn: ''
}
const STATUS_LABEL: Record<Availability, string> = {
  'in-stock': 'В наличии', order: 'Под заказ', out: 'Нет в наличии'
}

function makeId() {
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `item-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

function normalizeProduct(product: Product): Product {
  return {
    ...product,
    category: typeof product.category === 'string' && product.category.trim() ? product.category.trim() : 'Без категории',
    imageUrl: product.imageUrl || '',
    gallery: Array.isArray(product.gallery) ? product.gallery : [],
    sku: product.sku || '',
    subcategory: product.subcategory || '',
    unit: product.unit || '',
    tags: Array.isArray(product.tags) ? product.tags : [],
    variants: Array.isArray(product.variants) ? product.variants : [],
    specs: product.specs && typeof product.specs === 'object' ? product.specs : {},
    availability: product.availability || 'in-stock',
    hidden: Boolean(product.hidden),
    createdAt: product.createdAt || new Date().toISOString(),
    updatedAt: product.updatedAt || product.createdAt || new Date().toISOString()
  }
}

function splitList(value: string): string[] {
  return [...new Set(value.split(/[,;\n]/).map(item => item.trim()).filter(Boolean))]
}

const nameCollator = new Intl.Collator('ru', { numeric: true, sensitivity: 'base' })

function priceCompare(a: Product, b: Product, direction: 'asc' | 'desc'): number {
  const pa = parsePrice(a.price)
  const pb = parsePrice(b.price)
  // Products without a numeric price always stay at the end, including descending order.
  if (pa === null && pb === null) return nameCollator.compare(a.name, b.name)
  if (pa === null) return 1
  if (pb === null) return -1
  const difference = direction === 'asc' ? pa - pb : pb - pa
  return difference || nameCollator.compare(a.name, b.name)
}

type DropdownOption = { value: string; label: string }
function Dropdown({ value, options, onChange, icon, caption, label, alignRight, extraClass }: { value: string; options: DropdownOption[]; onChange: (value: string) => void; icon?: React.ReactNode; caption?: string; label: string; alignRight?: boolean; extraClass?: string }) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLUListElement>(null)
  // Keep the menu inside the viewport: shift horizontally, flip upward or limit height when space is short.
  useLayoutEffect(() => {
    if (!open) return
    const place = () => {
      const menu = menuRef.current
      const button = root.current?.querySelector('.dd-button')
      if (!menu || !button) return
      menu.style.transform = ''
      menu.style.top = ''
      menu.style.bottom = ''
      menu.style.maxHeight = ''
      const margin = 8
      const vw = document.documentElement.clientWidth
      const vh = window.innerHeight
      menu.style.maxWidth = `${vw - margin * 2}px`
      const rect = menu.getBoundingClientRect()
      let dx = 0
      if (rect.right > vw - margin) dx = vw - margin - rect.right
      if (rect.left + dx < margin) dx = margin - rect.left
      if (dx) menu.style.transform = `translateX(${dx}px)`
      const buttonRect = button.getBoundingClientRect()
      const below = vh - buttonRect.bottom - margin - 4
      const above = buttonRect.top - margin - 4
      if (rect.height > below && above > below) {
        menu.style.top = 'auto'
        menu.style.bottom = 'calc(100% + 4px)'
        menu.style.maxHeight = `${Math.max(120, above)}px`
      } else {
        menu.style.maxHeight = `${Math.max(120, below)}px`
      }
    }
    place()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, { passive: true })
    return () => { window.removeEventListener('resize', place); window.removeEventListener('scroll', place) }
  }, [open])
  useEffect(() => {
    if (!open) return
    const close = (event: MouseEvent | TouchEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false) }
    const esc = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', close)
    document.addEventListener('touchstart', close)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('touchstart', close); document.removeEventListener('keydown', esc) }
  }, [open])
  const current = options.find(option => option.value === value)
  return <div className={`dd ${open ? 'open' : ''}${extraClass ? ` ${extraClass}` : ''}`} ref={root}>
    <button type="button" className="dd-button" aria-haspopup="listbox" aria-expanded={open} aria-label={label} onClick={() => setOpen(previous => !previous)}>
      {icon}{caption && <span className="dd-caption">{caption}</span>}<span>{current?.label}</span><ChevronDown size={15}/>
    </button>
    {open && <ul ref={menuRef} className={`dd-menu ${alignRight ? 'align-right' : ''}`} role="listbox">{options.map(option => <li key={option.value} role="option" tabIndex={0} aria-selected={option.value === value} className={option.value === value ? 'selected' : ''} onClick={() => { onChange(option.value); setOpen(false) }} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onChange(option.value); setOpen(false) } }}>{option.label}{option.value === value && <Check size={14}/>}</li>)}</ul>}
  </div>
}

function Highlight({ text, query }: { text: string; query: string }) {
  const parts = highlightParts(text, query)
  return <>{parts.map((part, index) => part.match ? <mark className="hl" key={index}>{part.text}</mark> : <span key={index}>{part.text}</span>)}</>
}

// Single place that normalizes site texts, including the legacy brand name from old catalogs.
function normalizeContent(raw?: Record<string, string>): SiteContent {
  return { ...DEFAULT_CONTENT, ...(raw || {}) }
}

function CatalogSkeleton({ fading = false }: { fading?: boolean }) {
  return <div className={`loading-screen${fading ? ' loading-fade' : ''}`} role="status" aria-label="Загрузка каталога" aria-hidden={fading}>
    <div className="skeleton-content" aria-hidden="true">
      <div className="skeleton-brand"/>
      <div className="skeleton-title"/>
      <div className="skeleton-subtitle"/>
      <div className="skeleton-search"/>
      <div className="skeleton-filters"/>
      <div className="product-grid">
        {Array.from({ length: 12 }, (_, i) => <div className="skeleton-card" key={i}><div/><span/><span/></div>)}
      </div>
    </div>
  </div>
}

export default function App() {
  const [products, setProducts] = useState<Product[]>([])
  const [categories, setCategories] = useState<string[]>(DEFAULT_CATEGORIES)
  const [profile, setProfile] = useState<CatalogProfile>(() => createProfile('print3d'))
  const [content, setContent] = useState<SiteContent>(DEFAULT_CONTENT)
  const [loaded, setLoaded] = useState(false)
  const [catalogLoadError, setCatalogLoadError] = useState('')
  // Выбранные фильтры переживают обновление страницы (sessionStorage: сбрасываются при закрытии вкладки).
  const [savedView] = useState<Record<string, any>>(() => {
    try { const raw = JSON.parse(sessionStorage.getItem('ostrovok-view') || 'null'); return raw && typeof raw === 'object' ? raw : {} } catch { return {} }
  })
  const [selectedCategory, setSelectedCategory] = useState(typeof savedView.cat === 'string' && savedView.cat ? savedView.cat : 'Все')
  const [sortOrder, setSortOrder] = useState<SortOrder>(savedView.sort === 'asc' || savedView.sort === 'desc' ? savedView.sort : 'default')
  const [filterMenuOpen, setFilterMenuOpen] = useState(false)
  const [search, setSearch] = useState(typeof savedView.search === 'string' ? savedView.search : '')
  const [filters, setFilters] = useState<Filters>(savedView.filters && typeof savedView.filters === 'object' ? { ...EMPTY_FILTERS, ...savedView.filters } : EMPTY_FILTERS)
  const [suggestOpen, setSuggestOpen] = useState(false)
  const [suggestIndex, setSuggestIndex] = useState(-1)
  const [recentIds, setRecentIds] = useState<string[]>(() => readIds(RECENT_KEY, RECENT_LIMIT))
  const searchRef = useRef<HTMLInputElement>(null)
  // При фокусе на поиске плавно поднимаем строку почти до шапки (на телефоне это ещё и выше клавиатуры).
  const isTouch = () => Boolean(window.matchMedia?.('(pointer: coarse)').matches)
  function liftSearch() {
    const wrap = searchRef.current?.closest('.search-wrap') as HTMLElement | null
    if (!wrap) return
    const top = wrap.getBoundingClientRect().top
    const header = document.querySelector('.topbar') as HTMLElement | null
    const headerH = header ? header.offsetHeight : 64
    // Шапка может вернуться во время прокрутки, поэтому строку всегда ставим ниже неё.
    const gap = headerH + 12
    const delta = top - gap
    if (Math.abs(delta) < 8) return
    window.scrollTo({ top: Math.max(0, window.scrollY + delta), behavior: 'smooth' })
  }
  // Телефон: сначала плавно поднимаем строку, и только потом даём фокус (клавиатура открывается
  // уже после прокрутки, поэтому браузер не пересчитывает позицию и страница не дёргается).
  function onSearchMouseDown(event: React.MouseEvent<HTMLInputElement>) {
    const input = event.currentTarget
    if (!isTouch() || document.activeElement === input) return
    event.preventDefault()
    liftSearch()
    window.setTimeout(() => { input.focus({ preventScroll: true }); setSuggestOpen(true) }, 380)
  }
  const [aboutOpen, setAboutOpen] = useState(false)
  const [infoEdit, setInfoEdit] = useState<InfoPageKey | null>(null)
  const [infoDraft, setInfoDraft] = useState('')
  const [sellerDraft, setSellerDraft] = useState<Seller>(DEFAULT_SELLER)
  useEffect(() => { writeIds(RECENT_KEY, recentIds) }, [recentIds])
  const [isAdmin, setIsAdmin] = useState(false)
  const [accessOpen, setAccessOpen] = useState(false)
  const [password, setPassword] = useState('')
  const [adminEmail, setAdminEmail] = useState('')
  const [cloudToken, setCloudToken] = useState('')
  const [cloudRefreshToken, setCloudRefreshToken] = useState('')
  const [columnCount, setColumnCount] = useState('auto')
  const [galleryFiles, setGalleryFiles] = useState<File[]>([])
  const [accessError, setAccessError] = useState('')
  const [editing, setEditing] = useState<Product | null>(null)
  const [duplicateSource, setDuplicateSource] = useState<Product | null>(null)
  const [form, setForm] = useState<ProductForm>(BLANK)
  const [imageFile, setImageFile] = useState<File | null>(null)
  const [mainRemoved, setMainRemoved] = useState(false)
  const [editGallery, setEditGallery] = useState<ProductImage[]>([])
  const [imageUrls, setImageUrls] = useState<Record<string, string>>({})
  const [detail, setDetail] = useState<Product | null>(null)
  // «О нас» — отдельная страница по адресу /about, живёт в истории браузера как и страница товара.
  const [aboutPage, setAboutPage] = useState(() => /^\/about\/?$/.test(window.location.pathname))
  // Страницы «Заказная печать» (/print) и «Оферта» (/offer).
  const [infoPage, setInfoPage] = useState<InfoPageKey | null>(() => infoPageFromPath(window.location.pathname))
  useEffect(() => { if (detail || aboutPage) setInfoPage(null) }, [detail, aboutPage])
  const [navOpen, setNavOpen] = useState(false)
  useEffect(() => {
    if (!infoPage) return
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape' && !document.documentElement.classList.contains('modal-open')) closeInfo() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [infoPage])
  const [productDialog, setProductDialog] = useState(false)
  const [wallPaused, setWallPaused] = useState(false)
  const [contentDialog, setContentDialog] = useState(false)
  const [contentDraft, setContentDraft] = useState<SiteContent>(DEFAULT_CONTENT)
  const [contactsOpen, setContactsOpen] = useState(false)
  const [openContact, setOpenContact] = useState('')
  const [contactsDraft, setContactsDraft] = useState<ContactItem[]>([])
  const contacts = useMemo(() => parseContacts(content), [content])
  // Ссылка на товар: адрес вида /#p=<id> открывает карточку сразу после загрузки каталога.
  const productsRef = useRef<Product[]>([])
  productsRef.current = products
  // Каждому товару нужен короткий код для ссылки; список меняется только если кодов не хватает.
  useEffect(() => {
    const next = ensureCodes(products)
    if (next !== products) setProducts(next)
  }, [products])
  const linkHandled = useRef(false)
  useEffect(() => {
    if (!loaded || linkHandled.current) return
    linkHandled.current = true
    // Прямая ссылка: /product/<код>. Старые ссылки вида /#p=<код> переводятся на новый адрес.
    const byPath = window.location.pathname.match(/^\/product\/([^/]+)\/?$/)
    const byHash = window.location.hash.match(/^#p=(.+)$/)
    const raw = byPath?.[1] || byHash?.[1]
    if (!raw) return
    let id = raw
    try { id = decodeURIComponent(raw) } catch { /* keep raw id */ }
    const product = findByCode(ensureCodes(products), id)
    if (product && !product.hidden) {
      history.replaceState(null, '', '/product/' + encodeURIComponent(product.code || product.id))
      setDetail(product)
    } else if (byPath) history.replaceState(null, '', '/')
  }, [loaded, products])
  // Escape закрывает страницу товара (если не открыто другое окно).
  useEffect(() => {
    if (!detail) return
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape' && !document.documentElement.classList.contains('modal-open')) closeDetail() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [detail?.id])
  // Страница товара открывается сверху, при возврате в каталог восстанавливается прежняя позиция списка.
  useLayoutEffect(() => { if ('scrollRestoration' in history) history.scrollRestoration = 'manual' }, [])
  const wasOverlay = useRef(false)
  // true только когда «О нас» открыт кликом из каталога: при перезагрузке на /about входной анимации нет.
  const aboutEnter = useRef(false)
  // После переключения каталог/«О нас»/товар скролл-события от смены высоты документа не должны показывать «Наверх».
  const topSuppressUntil = useRef(0)
  useLayoutEffect(() => {
    const overlay = Boolean(detail) || aboutPage || Boolean(infoPage)
    topSuppressUntil.current = performance.now() + 500
    setShowTop(false)
    if (overlay) window.scrollTo({ top: 0, behavior: 'instant' })
    else if (wasOverlay.current) {
      const y = listScrollRef.current
      window.scrollTo({ top: y, behavior: 'instant' })
      requestAnimationFrame(() => window.scrollTo({ top: y, behavior: 'instant' }))
    }
    wasOverlay.current = overlay
    if (!aboutPage && !infoPage) aboutEnter.current = false
  }, [detail?.id, aboutPage, infoPage])
  // Страница «О нас»: открывается сверху, Escape возвращает в каталог (если не открыто другое окно).
  useEffect(() => {
    if (!aboutPage) return
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape' && !document.documentElement.classList.contains('modal-open')) closeAbout() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [aboutPage])
  // Админка живёт по адресу /admin. Сессия хранится в localStorage, поэтому обновление страницы её не закрывает.
  // Refresh-токен одноразовый (сервер выдаёт новую пару), поэтому сохраняем каждую новую пару.
  const ADMIN_SESSION_KEY = 'ostrovok-admin-session'
  const adminRestore = useRef(false)
  useEffect(() => {
    if (isAdmin && cloudToken) {
      try { localStorage.setItem(ADMIN_SESSION_KEY, JSON.stringify({ access: cloudToken, refresh: cloudRefreshToken })) } catch { /* storage unavailable */ }
    }
  }, [isAdmin, cloudToken, cloudRefreshToken])
  useEffect(() => {
    if (!loaded || adminRestore.current) return
    adminRestore.current = true
    if (!/^\/admin\/?$/.test(window.location.pathname)) return
    const restore = async () => {
      try {
        const saved = JSON.parse(localStorage.getItem(ADMIN_SESSION_KEY) || 'null') as { refresh?: string } | null
        if (!saved?.refresh) throw new Error('no session')
        const session = await refreshAdminSession(saved.refresh)
        const full = await loadCloudCatalog(session.access_token)
        if (full) {
          setProducts((full.products || []).map(normalizeProduct))
          if (full.excelConfig) { setSheetsConfig({ ...EMPTY_SHEETS_CONFIG, ...full.excelConfig }); setSpreadsheetUrl(full.excelConfig.spreadsheetUrl || ''); setSpreadsheetGid(full.excelConfig.gid || '0') }
        }
        setCloudToken(session.access_token)
        setCloudRefreshToken(session.refresh_token || '')
        setIsAdmin(true)
        showNotice('Режим редактирования включён')
      } catch {
        try { localStorage.removeItem(ADMIN_SESSION_KEY) } catch { /* ignore */ }
        setPassword('')
        setAccessError('')
        setAccessOpen(true)
      }
    }
    void restore()
  }, [loaded])
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [appearanceOpen, setAppearanceOpen] = useState(false)
  const [appearanceDraft, setAppearanceDraft] = useState<Appearance>(defaultAppearance)
  const [appearanceReady, setAppearanceReady] = useState(false)
  // Вид страницы: черновик применяется вживую, иначе применяется сохранённый на сервере.
  // Пока каталог не загружен (или загрузка не удалась), ничего не трогаем, чтобы не сбросить кэш.
  useEffect(() => {
    if (!loaded) return
    if (catalogLoadError) { setAppearanceReady(true); return }
    if (appearanceOpen) { void applyAppearance(appearanceDraft); return }
    // Экран загрузки ждёт шрифты из настроек каталога (не больше 3 с), иначе на первом запуске видна подмена.
    const timeout = new Promise<void>(resolve => window.setTimeout(resolve, 3000))
    void Promise.race([applyAppearance(parseAppearance(content.appearanceJson), true), timeout]).finally(() => setAppearanceReady(true))
  }, [loaded, catalogLoadError, appearanceOpen, appearanceDraft, content.appearanceJson])
  function openAppearance() { setAppearanceDraft(parseAppearance(content.appearanceJson)); setAppearanceOpen(true) }
  async function saveAppearance() {
    const nextContent: SiteContent = { ...content, appearanceJson: serializeAppearance(appearanceDraft) }
    setContent(nextContent)
    setAppearanceOpen(false)
    try {
      if (!cloudToken) throw new Error('Нет активной сессии администратора. Войди заново.')
      await saveCloudCatalog({ products, categories, content: nextContent, excelConfig: sheetsConfig, profile }, cloudToken)
      showNotice('Внешний вид сохранён на сервере')
    } catch (error) {
      showNotice(`Внешний вид НЕ сохранён: ${error instanceof Error ? error.message : 'ошибка сервера'}`)
    }
  }
  const [sheetsConfig, setSheetsConfig] = useState<GoogleSheetsConfig>(EMPTY_SHEETS_CONFIG)
  const [spreadsheetUrl, setSpreadsheetUrl] = useState('')
  const [spreadsheetGid, setSpreadsheetGid] = useState('0')
  const [backupFile, setBackupFile] = useState<File | null>(null)
  const [newCategory, setNewCategory] = useState('')
  const [newFieldLabel, setNewFieldLabel] = useState('')
  const [syncStatus, setSyncStatus] = useState('')
  const [notice, setNotice] = useState('')
  const [favorites, setFavorites] = useState<string[]>(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem('ostrovok-favorites') || '[]')
      return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : []
    } catch { return [] }
  })
  useEffect(() => {
    try { localStorage.setItem('ostrovok-favorites', JSON.stringify(favorites)) } catch { /* storage unavailable */ }
  }, [favorites])
  const [showFavoritesOnly, setShowFavoritesOnly] = useState(Boolean(savedView.fav))
  useEffect(() => {
    try { sessionStorage.setItem('ostrovok-view', JSON.stringify({ cat: selectedCategory, sort: sortOrder, search, filters, fav: showFavoritesOnly })) } catch { /* storage unavailable */ }
  }, [selectedCategory, sortOrder, search, filters, showFavoritesOnly])
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const saved = localStorage.getItem('ostrovok-theme')
      if (saved === 'light' || saved === 'dark') return saved
    } catch { /* storage unavailable */ }
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  })
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#000000' : '#ffffff')
    try { localStorage.setItem('ostrovok-theme', theme) } catch { /* storage unavailable */ }
  }, [theme])
  // Loading screen stays at least ~0.4 s and waits for custom fonts (4 s safety limit).
  const [minWaitDone, setMinWaitDone] = useState(false)
  useEffect(() => {
    const minimum = new Promise<void>(resolve => window.setTimeout(resolve, 400))
    const fontsReady = loadedFonts.then(() => document.fonts ? document.fonts.ready.then(() => undefined, () => undefined) : undefined)
    const limit = new Promise<void>(resolve => window.setTimeout(resolve, 4000))
    Promise.race([Promise.all([minimum, fontsReady]), limit]).then(() => setMinWaitDone(true))
  }, [])
  // Экран загрузки остаётся поверх каталога и плавно растворяется, затем удаляется.
  const [loaderGone, setLoaderGone] = useState(false)
  useEffect(() => {
    if (!loaded || !minWaitDone || !appearanceReady) return
    const timer = window.setTimeout(() => setLoaderGone(true), 600)
    return () => window.clearTimeout(timer)
  }, [loaded, minWaitDone, appearanceReady])
  // Пока идёт загрузка и сразу после неё скачки высоты документа не должны показывать «Наверх».
  useEffect(() => {
    topSuppressUntil.current = performance.now() + 500
    setShowTop(false)
  }, [loaderGone])
  const progressRef = useRef<HTMLDivElement>(null)
  const [headerHidden, setHeaderHidden] = useState(false)
  // Кнопка «Наверх»: появляется, когда страница прокручена примерно на полтора экрана.
  const [showTop, setShowTop] = useState(false)
  useEffect(() => {
    // Показываем только при прокрутке вверх и только далеко от верха; при прокрутке вниз прячем.
    let lastY = window.scrollY
    // Стрелка показывается только после реального действия пользователя, а не от программных сдвигов прокрутки.
    let lastInput = 0
    let held = false
    const mark = () => { lastInput = performance.now() }
    const down = () => { held = true; mark() }
    const up = () => { held = false; mark() }
    const onScroll = () => {
      const y = Math.max(0, window.scrollY)
      const delta = y - lastY
      if (performance.now() < topSuppressUntil.current) { lastY = y; setShowTop(false); return }
      if (y <= Math.max(600, window.innerHeight * 1.5)) setShowTop(false)
      else if (delta < -8 && (held || performance.now() - lastInput < 1500)) setShowTop(true)
      else if (delta > 8) setShowTop(false)
      if (Math.abs(delta) > 8 || y <= 80) lastY = y
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('wheel', mark, { passive: true })
    window.addEventListener('touchmove', mark, { passive: true })
    window.addEventListener('keydown', mark)
    window.addEventListener('pointerdown', down)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('wheel', mark)
      window.removeEventListener('touchmove', mark)
      window.removeEventListener('keydown', mark)
      window.removeEventListener('pointerdown', down)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
    }
  }, [])
  // Фон затемняется, когда каталог дошёл до верхней трети экрана (класс на <html>, стили в styles.css).
  useEffect(() => {
    if (!loaded || !minWaitDone) return
    const update = () => {
      const el = document.getElementById('catalog')
      if (!el) return
      document.documentElement.classList.toggle('in-catalog', el.getBoundingClientRect().top < window.innerHeight * 0.35)
    }
    update()
    window.addEventListener('scroll', update, { passive: true })
    window.addEventListener('resize', update)
    return () => {
      window.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
      document.documentElement.classList.remove('in-catalog')
    }
  }, [loaded, minWaitDone])
  const anyModalOpen = contactsOpen || accessOpen || productDialog || contentDialog || settingsOpen || filterMenuOpen || aboutOpen || infoEdit !== null
  useEffect(() => {
    document.documentElement.classList.toggle('modal-open', anyModalOpen)
    return () => document.documentElement.classList.remove('modal-open')
  }, [anyModalOpen])
  useEffect(() => {
    if (!anyModalOpen) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (contactsOpen) setContactsOpen(false)
      else if (infoEdit !== null) setInfoEdit(null)
      else if (aboutOpen) setAboutOpen(false)
      else if (accessOpen) setAccessOpen(false)
      else if (productDialog) setProductDialog(false)
      else if (contentDialog) setContentDialog(false)
      else if (settingsOpen) setSettingsOpen(false)
      else if (filterMenuOpen) closeFilters()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [anyModalOpen, contactsOpen, accessOpen, productDialog, contentDialog, settingsOpen, filterMenuOpen, aboutOpen, infoEdit])
  useEffect(() => {
    let lastY = window.scrollY
    let acc = 0
    let ticking = false
    const update = () => {
      ticking = false
      const max = Math.max(0, document.documentElement.scrollHeight - window.innerHeight)
      const rawY = window.scrollY
      const y = Math.min(Math.max(0, rawY), max)
      if (progressRef.current) progressRef.current.style.transform = `scaleX(${max ? y / max : 0})`
      const delta = y - lastY
      lastY = y
      // iOS: резиновая прокрутка у краёв и клавиатура дают ложные события, шапку не трогаем.
      if (rawY < 0 || rawY > max) return
      const active = document.activeElement
      if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA')) { acc = 0; return }
      if (y <= 80) { acc = 0; setHeaderHidden(false); return }
      if (Math.abs(delta) < 2) return
      if (Math.sign(delta) !== Math.sign(acc)) acc = 0
      acc += delta
      if (acc > 48) { setHeaderHidden(true); acc = 0 }
      else if (acc < -32) { setHeaderHidden(false); acc = 0 }
    }
    const onScroll = () => { if (!ticking) { ticking = true; requestAnimationFrame(update) } }
    window.addEventListener('scroll', onScroll, { passive: true })
    const resize = 'ResizeObserver' in window ? new ResizeObserver(onScroll) : null
    resize?.observe(document.body)
    window.addEventListener('resize', onScroll)
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
      resize?.disconnect()
    }
  }, [])

  useEffect(() => {
    let alive = true
    const initialize = async () => {
      try {
        if (!isCloudConfigured) throw new Error('Не удалось подключиться к локальному серверу. Убедись, что запущен сервер Островка.')
        const remoteState = await loadCloudCatalog()
        const state: CatalogState = remoteState || { products: [], categories: DEFAULT_CATEGORIES, content: {}, excelConfig: EMPTY_SHEETS_CONFIG, profile: undefined }
        if (!alive) return
        setCatalogLoadError('')
        const loadedProducts = (state.products || []).map(normalizeProduct)
        setProducts(loadedProducts)
        setCategories(normalizeCategories([...(state.categories || []), ...loadedProducts.map(product => product.category)]))
        setProfile(migrateProfile(state.profile))
        setContent(normalizeContent(state.content))
        setIsAdmin(false)
        setLoaded(true)
        setSheetsConfig({ ...EMPTY_SHEETS_CONFIG, ...(state.excelConfig || {}) })
        setSpreadsheetUrl(state.excelConfig?.spreadsheetUrl || '')
        setSpreadsheetGid(state.excelConfig?.gid || '0')
        if (!remoteState) showNotice('Общий каталог пуст. Войди как администратор и добавь товары.')
      } catch (error) {
        if (!alive) return
        setLoaded(true)
        const message = error instanceof Error ? error.message : 'Не удалось загрузить облачный каталог'
        setCatalogLoadError(message)
        showNotice(message)
      }
    }
    void initialize()
    return () => { alive = false }
  }, [])

  useEffect(() => {
    let alive = true
    // One failing asset must not drop every other picture.
    Promise.all(products.map(async product => {
      try {
        const url = product.imageUrl || await getAssetUrl(product.imageId)
        return [product.id, url || ''] as const
      } catch { return [product.id, ''] as const }
    })).then(entries => {
      if (alive) setImageUrls(Object.fromEntries(entries.filter(entry => entry[1])))
    })
    return () => { alive = false }
  }, [products])

  // Public displays refresh the shared catalog periodically and when the tab regains focus.
  useEffect(() => {
    if (!loaded || !isCloudConfigured || isAdmin) return
    let alive = true
    const pullLatest = async () => {
      try {
        const remote = await loadCloudCatalog()
        if (!alive || !remote) return
        setCatalogLoadError('')
        const remoteProducts = (remote.products || []).map(normalizeProduct)
        setProducts(remoteProducts)
        setCategories(normalizeCategories([...(remote.categories || []), ...remoteProducts.map(product => product.category)]))
        setProfile(migrateProfile(remote.profile))
        setContent(normalizeContent(remote.content))
        setSheetsConfig({ ...EMPTY_SHEETS_CONFIG, ...(remote.excelConfig || {}) })
        setSpreadsheetUrl(remote.excelConfig?.spreadsheetUrl || '')
        setSpreadsheetGid(remote.excelConfig?.gid || '0')
      } catch {
        // Keep the last successfully loaded public catalog during temporary network outages.
      }
    }
    const interval = window.setInterval(() => { void pullLatest() }, 15000)
    window.addEventListener('focus', pullLatest)
    return () => {
      alive = false
      window.clearInterval(interval)
      window.removeEventListener('focus', pullLatest)
    }
  }, [loaded, isAdmin])

  // The local server catalog is the only source of truth.
  useEffect(() => {
    if (!loaded || !isAdmin || !isCloudConfigured || !cloudToken) return
    const snapshot: CatalogState = { products, categories, content, excelConfig: sheetsConfig, profile }
    const timer = window.setTimeout(async () => {
      try {
        try {
          await saveCloudCatalog(snapshot, cloudToken)
        } catch (firstError) {
          // A version conflict (409) is not an auth problem: refreshing the token would retrigger this effect and loop.
          if (!cloudRefreshToken || (firstError instanceof Error && /изменён/.test(firstError.message))) throw firstError
          const refreshed = await refreshAdminSession(cloudRefreshToken)
          setCloudToken(refreshed.access_token)
          setCloudRefreshToken(refreshed.refresh_token || cloudRefreshToken)
          await saveCloudCatalog(snapshot, refreshed.access_token)
        }
        setSyncStatus('Изменения сохранены на локальном сервере')
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Ошибка сохранения'
        setSyncStatus(message)
        showNotice(`Не удалось синхронизировать каталог: ${message}`)
      }
    }, 700)
    return () => window.clearTimeout(timer)
  }, [loaded, isAdmin, products, categories, content, sheetsConfig, profile, cloudToken, cloudRefreshToken])

  const visible = useMemo(() => {
    const filtered = products.filter(product => {
      if (!isAdmin && product.hidden) return false
      if (showFavoritesOnly && !favorites.includes(product.id)) return false
      if (selectedCategory !== 'Все' && product.category !== selectedCategory) return false
      if (!matchesFilters(product, filters)) return false
      return searchScore(product, search) > 0
    })
    const sorted = [...filtered]
    // Без явной сортировки при поиске выше стоят более релевантные товары.
    if (sortOrder === 'default' && search.trim()) sorted.sort((a, b) => searchScore(b, search) - searchScore(a, search))
    if (sortOrder === 'asc') sorted.sort((a, b) => priceCompare(a, b, 'asc'))
    if (sortOrder === 'desc') sorted.sort((a, b) => priceCompare(a, b, 'desc'))
    if (sortOrder === 'name-asc') sorted.sort((a, b) => nameCollator.compare(a.name, b.name))
    if (sortOrder === 'name-desc') sorted.sort((a, b) => nameCollator.compare(b.name, a.name))
    if (sortOrder === 'newest') sorted.sort((a, b) => {
      const timeA = Date.parse(a.updatedAt || a.createdAt || '') || 0
      const timeB = Date.parse(b.updatedAt || b.createdAt || '') || 0
      return timeB - timeA || nameCollator.compare(a.name, b.name)
    })
    return sorted
  }, [products, selectedCategory, search, sortOrder, isAdmin, showFavoritesOnly, favorites, filters])

  const shopProducts = useMemo(() => products.filter(product => isAdmin || !product.hidden), [products, isAdmin])
  const filterOptions = useMemo(() => collectFilterOptions(shopProducts, profile.fields.map(field => field.key)), [shopProducts, profile.fields])
  const suggestions = useMemo(() => {
    const query = search.trim()
    if (!query) return []
    return shopProducts.map(product => ({ product, score: searchScore(product, query) })).filter(item => item.score > 0)
      .sort((a, b) => b.score - a.score).slice(0, 6).map(item => item.product)
  }, [shopProducts, search])
  const recentProducts = useMemo(() => recentIds.map(id => products.find(product => product.id === id)).filter((product): product is Product => Boolean(product) && (isAdmin || !product!.hidden)), [recentIds, products, isAdmin])
  const filtersCount = activeFilterCount(filters)

  // Порционный показ: сколько карточек видно сразу задаётся в «Тексты», дальше кнопка «Показать ещё».
  const pageSize = Math.min(200, Math.max(4, parseInt(content.pageSize, 10) || 24))
  const [extraPages, setExtraPages] = useState(0)
  useEffect(() => { setExtraPages(0) }, [search, selectedCategory, sortOrder, showFavoritesOnly, pageSize, filters])
  const shownLimit = pageSize * (1 + extraPages)
  const gridRef = useRef<HTMLDivElement>(null)
  const catalogVisible = loaded && minWaitDone && !detail && !aboutPage && !infoPage
  useLayoutEffect(() => {
    if (catalogVisible) return observeCards(gridRef.current)
  }, [visible, shownLimit, catalogVisible])
  // Бесконечная прокрутка: маркер в конце списка подгружает следующую порцию заранее. Зависимость от extraPages перезапускает проверку после каждой порции.
  // Колбэк-реф через состояние: маркер монтируется позже экрана загрузки, обычный ref эффект бы не заметил.
  const [moreEl, setMoreEl] = useState<HTMLDivElement | null>(null)
  useEffect(() => {
    if (!moreEl) return
    const io = new IntersectionObserver(entries => { if (entries[0].isIntersecting) setExtraPages(value => value + 1) }, { rootMargin: '600px 0px' })
    io.observe(moreEl)
    return () => io.disconnect()
  }, [moreEl, extraPages])

  // Phone "Back" integration: filters menu and selected category live in the history stack.
  const listScrollRef = useRef(0)
  useEffect(() => {
    const onPop = (event: PopStateEvent) => {
      const state = event.state as { ostMenu?: boolean } | null
      // Страница товара определяется адресом /product/<код>; фильтры живут в состоянии и не зависят от истории.
      const match = window.location.pathname.match(/^\/product\/([^/]+)\/?$/)
      let code = ''
      if (match) { try { code = decodeURIComponent(match[1]) } catch { code = match[1] } }
      const opened = code ? findByCode(ensureCodes(productsRef.current), code) : undefined
      const about = /^\/about\/?$/.test(window.location.pathname)
      const info = infoPageFromPath(window.location.pathname)
      const update = () => {
        setDetail(opened || null)
        setAboutPage(about)
        setInfoPage(info)
        setFilterMenuOpen(Boolean(state?.ostMenu))
      }
      const page = document.querySelector<HTMLElement>('.pp')
      if (page?.dataset.productId && !opened && !info && !about) {
        const selector = `.product-grid [data-product-id="${CSS.escape(page.dataset.productId)}"] .card-image img`
        changePage(update, page.querySelector<HTMLImageElement>('.detail-main-image'), selector)
      } else if (page || opened || info || about || document.querySelector('.about-page')) changePage(update)
      else update()
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  function openFilters() {
    history.pushState({ ostMenu: true, ostCat: selectedCategory === 'Все' ? undefined : selectedCategory }, '')
    setFilterMenuOpen(true)
  }

  function closeFilters() {
    if (history.state?.ostMenu) history.back()
    else setFilterMenuOpen(false)
  }

  function pickCategory(value: string) {
    setSelectedCategory(value)
    if (history.state?.ostMenu) history.back()
    else setFilterMenuOpen(false)
  }

  function openDetail(product: Product, origin?: HTMLElement) {
    const code = product.code || product.id
    const url = '/product/' + encodeURIComponent(code)
    if (!detail) listScrollRef.current = window.scrollY
    // Переход между похожими товарами заменяет запись, чтобы «Назад» вёл в каталог, а не по цепочке товаров.
    if (detail) history.replaceState(history.state?.ostDetail ? { ostDetail: code } : null, '', url)
    else history.pushState({ ostDetail: code }, '', url)
    const photo = origin?.querySelector<HTMLImageElement>('img')
    changePage(() => setDetail(product), photo, '.detail-main-image')
  }

  function closeDetail() {
    if (history.state?.ostDetail) { history.back(); return }
    if (window.location.pathname.startsWith('/product/')) history.replaceState(null, '', '/')
    changePage(() => setDetail(null))
  }

  function handleHeaderClick(event: React.MouseEvent<HTMLElement>) {
    const target = event.target
    if (!(target instanceof Element) || target.closest('button, a:not(.brand), .site-nav.open')) return

    if (detail && target.closest('.brand')) {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
      event.preventDefault()
      setNavOpen(false)
      closeDetail()
      return
    }

    event.preventDefault()
    window.scrollTo({ top: 0, behavior: catalogVisible ? 'smooth' : 'instant' })
    if (!catalogVisible) window.location.reload()
  }

  // Смена темы: новая тема раскрывается кругом от кнопки (View Transitions). Без поддержки или при reduced-motion переключается сразу.
  function toggleTheme(button: HTMLElement) {
    const next = theme === 'dark' ? 'light' : 'dark'
    const root = document.documentElement
    const start = (document as Document & { startViewTransition?: (cb: () => void) => { finished: Promise<void> } }).startViewTransition
    if (!start || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setTheme(next); return }
    // outerWidth/outerHeight не меняются при появлении/скрытии адресной строки на мобильных,
    // поэтому радиус, снятый один раз, остаётся валидным до конца анимации и круг не «замирает».
    const rect = button.getBoundingClientRect()
    const x = rect.left + rect.width / 2
    const y = rect.top + rect.height / 2
    const vw = Math.max(window.innerWidth, window.outerWidth || 0)
    const vh = Math.max(window.innerHeight, window.outerHeight || 0)
    const radius = Math.hypot(Math.max(x, vw - x), Math.max(y, vh - y))
    root.style.setProperty('--theme-x', `${x}px`)
    root.style.setProperty('--theme-y', `${y}px`)
    root.style.setProperty('--theme-r', `${radius}px`)
    root.classList.add('theme-switching')
    const transition = start.call(document, () => { root.dataset.theme = next; setTheme(next) })
    void transition.finished.finally(() => root.classList.remove('theme-switching'))
  }

  function openInfo(key: InfoPageKey) {
    if (infoPage === key) { window.scrollTo({ top: 0, behavior: 'smooth' }); return }
    if (!detail && !aboutPage && !infoPage) listScrollRef.current = window.scrollY
    aboutEnter.current = true
    history.pushState({ ostInfo: key }, '', '/' + key); setNavOpen(false)
    changePage(() => {
      setDetail(null)
      setAboutPage(false)
      setInfoPage(key)
    })
  }

  function closeInfo() {
    if (history.state?.ostInfo) { history.back(); return }
    if (infoPageFromPath(window.location.pathname)) history.replaceState(null, '', '/')
    changePage(() => setInfoPage(null))
  }

  function openAbout() {
    if (aboutPage) { window.scrollTo({ top: 0, behavior: 'smooth' }); return }
    aboutEnter.current = true
    if (!detail) listScrollRef.current = window.scrollY
    history.pushState({ ostAbout: true }, '', '/about')
    changePage(() => {
      setDetail(null)
      setAboutPage(true)
    })
  }

  function closeAbout() {
    if (history.state?.ostAbout) { history.back(); return }
    if (window.location.pathname.startsWith('/about')) history.replaceState(null, '', '/')
    changePage(() => setAboutPage(false))
  }

  // Переход строго в каталог из любой страницы (товар, «О нас», оферта, печать), без history.back().
  function goCatalog() {
    if (history.state?.ostDetail || history.state?.ostAbout || history.state?.ostInfo || /^\/(about|print|offer|product)/.test(window.location.pathname)) history.replaceState(null, '', '/')
    listScrollRef.current = 0
    changePage(() => {
      setDetail(null)
      setAboutPage(false)
      setInfoPage(null)
      setNavOpen(false)
    })
  }

  function goCatalogFromAbout() {
    if (window.location.pathname.startsWith('/about')) history.replaceState(null, '', '/')
    listScrollRef.current = 0
    setAboutPage(false)
  }

  async function copyProductLink(product: Product) {
    const url = window.location.origin + '/product/' + encodeURIComponent(product.code || product.id)
    try {
      await navigator.clipboard.writeText(url)
      showNotice('Ссылка на товар скопирована')
    } catch {
      window.prompt('Скопируй ссылку на товар', url)
    }
  }

  function moveContact(id: string, step: -1 | 1) {
    setContactsDraft(previous => {
      const from = previous.findIndex(row => row.id === id)
      const to = from + step
      if (from < 0 || to < 0 || to >= previous.length) return previous
      const next = [...previous]
      ;[next[from], next[to]] = [next[to], next[from]]
      return next
    })
  }

  function showNotice(message: string) {
    setNotice(message)
    window.setTimeout(() => setNotice(current => current === message ? '' : current), 3000)
  }

  function startAdd() {
    setEditing(null)
    setDuplicateSource(null)
    setForm({ ...BLANK, category: categories[0] || 'Без категории', specs: {} })
    setImageFile(null)
    setGalleryFiles([])
    setMainRemoved(false)
    setEditGallery([])
    setProductDialog(true)
  }

  function startEdit(product: Product) {
    setEditing(product)
    setDuplicateSource(null)
    setForm({
      name: product.name, sku: product.sku || '', category: product.category || categories[0] || 'Без категории',
      subcategory: product.subcategory || '', description: product.description || '', price: product.price || '',
      dimensions: product.dimensions || '', material: product.material || '', unit: product.unit || '',
      tags: (product.tags || []).join(', '), variants: (product.variants || []).join(', '),
      availability: product.availability || 'in-stock', specs: { ...(product.specs || {}) }
    })
    setImageFile(null)
    setGalleryFiles([])
    setMainRemoved(false)
    setEditGallery(product.gallery || [])
    setProductDialog(true)
  }

  async function submitProduct(event: FormEvent) {
    event.preventDefault()
    if (!isAdmin || !form.name.trim()) return
    if (!isCloudConfigured || !cloudToken) { showNotice('Нет подключения к серверу. Изменения не сохранены.'); return }
    try {
      // A duplicate reuses the source images but is saved as a new manual card.
      const origin = editing || duplicateSource
      const fallbackImageUrl = origin && !origin.imageUrl ? (imageUrls[origin.id] || '') : ''
      let imageId = mainRemoved ? undefined : origin?.imageId
      let imageUrl = mainRemoved ? '' : (origin?.imageUrl || fallbackImageUrl)
      if (imageFile) {
        imageUrl = await uploadCloudImage(imageFile, cloudToken)
        imageId = undefined
      }
      const gallery = [...editGallery]
      for (const file of galleryFiles) {
        gallery.push({ id: makeId(), label: file.name.replace(/\.[^.]+$/, ''), imageUrl: await uploadCloudImage(file, cloudToken) })
      }
      const now = new Date().toISOString()
      const item: Product = {
        ...form,
        name: form.name.trim(),
        sku: form.sku.trim(),
        category: form.category.trim() || 'Без категории',
        subcategory: form.subcategory.trim(),
        tags: splitList(form.tags),
        variants: splitList(form.variants),
        specs: Object.fromEntries(Object.entries(form.specs).map(([key, value]) => [key, value.trim()]).filter(([, value]) => value)),
        // A copy is a new card: fresh id and no inherited short code, so ensureCodes assigns a unique one.
        id: editing?.id || makeId(), code: editing ? editing.code : undefined, imageId, imageUrl, gallery, imageMissing: !(imageId || imageUrl || gallery.length),
        priceOverride: editing && (editing.source === 'google-sheets' || editing.source === 'excel')
          ? Boolean(editing.priceOverride || form.price !== editing.price)
          : true,
        // A copy is a standalone manual card: no import source/sync fields, so a later
        // spreadsheet import neither overwrites nor removes it.
        source: duplicateSource ? 'manual' : (editing?.source || 'manual'), sourceRow: editing?.sourceRow,
        sourceImageUrl: editing?.sourceImageUrl,
        // Any manual edit protects this imported card from future spreadsheet overwrites.
        syncLocked: Boolean(editing?.syncLocked || editing?.source === 'google-sheets' || editing?.source === 'excel'),
        hidden: editing?.hidden || false,
        createdAt: editing?.createdAt || now, updatedAt: now
      }
      setProducts(previous => editing ? previous.map(product => product.id === editing.id ? item : product) : [item, ...previous])
      setCategories(previous => normalizeCategories([...previous, item.category]))
      setDetail(item)
      setProductDialog(false)
      if (!editing) setDuplicateSource(null)
      showNotice('Карточка сохранена')
    } catch {
      showNotice('Не удалось сохранить карточку')
    }
  }

  // Copy as a brand-new manual card: fresh id/code by the existing save path,
  // and no sync fields, so a later spreadsheet import cannot touch the copy.
  function duplicateProduct(product: Product) {
    setEditing(null)
    setForm({
      name: `${product.name} (копия)`, sku: product.sku || '', category: product.category || categories[0] || 'Без категории',
      subcategory: product.subcategory || '', description: product.description || '', price: product.price || '',
      dimensions: product.dimensions || '', material: product.material || '', unit: product.unit || '',
      tags: (product.tags || []).join(', '), variants: (product.variants || []).join(', '),
      availability: product.availability || 'in-stock', specs: { ...(product.specs || {}) }
    })
    setDuplicateSource(product)
    setImageFile(null)
    setGalleryFiles([])
    setMainRemoved(false)
    setEditGallery((product.gallery || []).map(item => ({ ...item })))
    setProductDialog(true)
  }

  async function removeProduct(product: Product) {
    if (!isAdmin || !window.confirm(`Удалить «${product.name}»?`)) return
    if (product.imageId) await deleteAsset(product.imageId)
    setProducts(previous => previous.filter(item => item.id !== product.id))
    setFavorites(previous => previous.filter(id => id !== product.id))
    if (detail?.id === product.id) setDetail(null)
    showNotice('Карточка удалена')
  }

  function toggleHidden(product: Product) {
    if (!isAdmin) return
    setProducts(previous => previous.map(item => item.id === product.id ? { ...item, hidden: !item.hidden, updatedAt: new Date().toISOString() } : item))
    setDetail(current => current?.id === product.id ? { ...current, hidden: !current.hidden } : current)
    showNotice(product.hidden ? 'Товар снова отображается в каталоге' : 'Товар скрыт с витрины')
  }

  function toggleFavorite(productId: string) {
    setFavorites(previous => previous.includes(productId) ? previous.filter(id => id !== productId) : [...previous, productId])
  }

  // Блок «О нас»: данные лежат в content.aboutJson, редактируются в админке.
  const about = useMemo(() => parseAbout(content.aboutJson), [content.aboutJson])
  // Заранее греем фото и шрифты «О нас», чтобы при первом открытии ничего не догружалось на глазах.
  useEffect(() => {
    if (!loaded || !about.enabled) return
    about.images.forEach(image => { const img = new Image(); img.decoding = 'async'; img.src = image.url })
    try {
      const style = getComputedStyle(document.documentElement)
      for (const name of ['--font-about', '--font-para']) {
        const family = style.getPropertyValue(name).trim()
        if (family) void document.fonts?.load(`600 16px ${family}`)
      }
    } catch { /* fonts API unavailable */ }
  }, [loaded, about])
  const [aboutDraft, setAboutDraft] = useState<About>(() => parseAbout(''))
  const [aboutUploading, setAboutUploading] = useState(false)
  function openAboutEditor() { setAboutDraft(about); setAboutOpen(true) }
  async function addAboutImages(files: FileList | null) {
    if (!files?.length) return
    if (!cloudToken) { showNotice('Нет активной сессии администратора. Войди заново.'); return }
    setAboutUploading(true)
    try {
      const added: { id: string; url: string }[] = []
      for (const file of Array.from(files)) added.push({ id: makeId(), url: await uploadCloudImage(file, cloudToken) })
      setAboutDraft(previous => ({ ...previous, images: [...previous.images, ...added] }))
    } catch (error) {
      showNotice(error instanceof Error ? error.message : 'Не удалось загрузить фото')
    } finally { setAboutUploading(false) }
  }
  async function saveAbout(event: FormEvent) {
    event.preventDefault()
    const nextContent: SiteContent = { ...content, aboutJson: serializeAbout(aboutDraft) }
    setContent(nextContent)
    setAboutOpen(false)
    try {
      if (!cloudToken) throw new Error('Нет активной сессии администратора. Войди заново.')
      await saveCloudCatalog({ products, categories, content: nextContent, excelConfig: sheetsConfig, profile }, cloudToken)
      showNotice(aboutDraft.enabled ? 'Блок «О нас» сохранён и показывается' : 'Блок «О нас» сохранён, но скрыт')
    } catch (error) {
      showNotice(`«О нас» НЕ сохранено: ${error instanceof Error ? error.message : 'ошибка сервера'}`)
    }
  }

  // Тексты «Оферта» и «Заказная печать» и реквизиты продавца: лежат в content.pagesJson, пусто = текст по умолчанию.
  const infoTexts = useMemo(() => parseInfoTexts(content.pagesJson), [content.pagesJson])
  const seller = useMemo(() => parseSeller(content.pagesJson), [content.pagesJson])
  function openInfoEditor(key: InfoPageKey) { setInfoDraft(infoTexts[key] ?? defaultInfoText(key)); setSellerDraft(seller); setInfoEdit(key) }
  async function saveInfoText(event: FormEvent) {
    event.preventDefault()
    if (!infoEdit) return
    const key = infoEdit
    const next = { ...infoTexts }
    if (!infoDraft.trim() || infoDraft.trim() === defaultInfoText(key).trim()) delete next[key]; else next[key] = infoDraft
    const nextContent: SiteContent = { ...content, pagesJson: buildPagesJson(next, serializeSeller(sellerDraft), content.pagesJson) }
    setContent(nextContent)
    setInfoEdit(null)
    try {
      if (!cloudToken) throw new Error('Нет активной сессии администратора. Войди заново.')
      await saveCloudCatalog({ products, categories, content: nextContent, excelConfig: sheetsConfig, profile }, cloudToken)
      showNotice(`«${INFO_TITLES[key]}» сохранено`)
    } catch (error) {
      showNotice(`«${INFO_TITLES[key]}» НЕ сохранено: ${error instanceof Error ? error.message : 'ошибка сервера'}`)
    }
  }

  // История просмотров: любое открытие карточки (клик, ссылка #p=, «Назад») попадает в список.
  useEffect(() => {
    if (!detail) return
    setRecentIds(previous => pushRecent(previous, detail.id))
  }, [detail?.id])

  async function copySku(sku: string) {
    try { await navigator.clipboard.writeText(sku); showNotice('Артикул скопирован') }
    catch { window.prompt('Скопируй артикул', sku) }
  }

  function resetFilters() { setFilters(EMPTY_FILTERS) }
  function toggleInFilter<K extends 'materials' | 'subcategories' | 'availability'>(key: K, value: Filters[K][number]) {
    setFilters(previous => {
      const list = previous[key] as string[]
      const next = list.includes(value as string) ? list.filter(item => item !== value) : [...list, value as string]
      return { ...previous, [key]: next }
    })
  }
  function toggleSpecFilter(key: string, value: string) {
    setFilters(previous => {
      const list = previous.specs[key] || []
      const next = list.includes(value) ? list.filter(item => item !== value) : [...list, value]
      const specs = { ...previous.specs, [key]: next }
      if (!next.length) delete specs[key]
      return { ...previous, specs }
    })
  }

  function openEditAccess() {
    if (isAdmin) { void signOut(); return }
    setPassword('')
    setAccessError('')
    setAccessOpen(true)
  }

  async function unlockEditing(event: FormEvent) {
    event.preventDefault()
    try {
      if (!isCloudConfigured) throw new Error('Сервер не настроен. Вход администратора недоступен.')
      if (!adminEmail.trim()) throw new Error('Укажи email администратора')
      const session = await signInAdmin(adminEmail.trim(), password)
      // Public GET /api/catalog hides hidden products; admins must load the full catalog or autosave would drop them.
      const full = await loadCloudCatalog(session.access_token)
      const sourceProducts = full?.products ? full.products.map(normalizeProduct) : products
      if (full?.excelConfig) { setSheetsConfig({ ...EMPTY_SHEETS_CONFIG, ...full.excelConfig }); setSpreadsheetUrl(full.excelConfig.spreadsheetUrl || ''); setSpreadsheetGid(full.excelConfig.gid || '0') }
        const publishedProducts = await Promise.all(sourceProducts.map(async product => {
          let imageUrl = product.imageUrl || ''
          if (!imageUrl && product.imageId) {
            const file = await getAssetFile(product.imageId)
            if (file) { try { imageUrl = await uploadCloudImage(file, session.access_token) } catch { /* keep the local copy; retried on next login */ } }
          }
          const gallery = await Promise.all((product.gallery || []).map(async item => {
            if (item.imageUrl || !item.imageId) return item
            const file = await getAssetFile(item.imageId)
            if (!file) return item
            try { return { ...item, imageUrl: await uploadCloudImage(file, session.access_token), imageId: undefined } } catch { return item }
          }))
          return { ...product, imageUrl, imageId: undefined, gallery, imageMissing: !(imageUrl || gallery.some(item => item.imageUrl)) }
        }))
      setProducts(publishedProducts)
      setCloudToken(session.access_token)
      setCloudRefreshToken(session.refresh_token || '')
      setIsAdmin(true)
      setAccessOpen(false)
      setPassword('')
      setAccessError('')
      showNotice('Вход выполнен. Режим редактирования включён')
    } catch (error) {
      setAccessError(error instanceof Error ? error.message : 'Не удалось включить редактирование')
    }
  }

  async function signOut() {
    try {
      if (!isCloudConfigured || !cloudToken) throw new Error('Нет активной облачной сессии администратора')
      await saveCloudCatalog({ products, categories, content, excelConfig: sheetsConfig, profile }, cloudToken)
    } catch {
      // Do not trap the admin in edit mode when the token is already invalid.
      showNotice('Не удалось сохранить последние изменения. Режим редактирования выключен')
    }
    try { if (cloudToken) await signOutAdmin(cloudToken) } catch { /* session may already be gone */ }
    try { localStorage.removeItem('ostrovok-admin-session') } catch { /* ignore */ }
    if (/^\/admin\/?$/.test(window.location.pathname)) history.replaceState(null, '', '/')
    setIsAdmin(false)
    setCloudToken('')
    setCloudRefreshToken('')
    setSettingsOpen(false)
    showNotice('Режим редактирования выключен')
  }


  function openContentEditor() { setContentDraft(content); setContactsDraft(parseContacts(content)); setContentDialog(true) }
  async function saveContent(event: FormEvent) {
    event.preventDefault()
    const nextContent: SiteContent = { ...contentDraft, contactsJson: serializeContacts(contactsDraft), contactUrl: '' }
    setContent(nextContent)
    setContentDialog(false)
    try {
      if (!cloudToken) throw new Error('Нет активной сессии администратора. Войди заново.')
      await saveCloudCatalog({ products, categories, content: nextContent, excelConfig: sheetsConfig, profile }, cloudToken)
      showNotice('Тексты сохранены на сервере')
    } catch (error) {
      showNotice(`Тексты НЕ сохранены: ${error instanceof Error ? error.message : 'ошибка сервера'}`)
    }
  }

  const importBusy = useRef(false)
  async function runGoogleSheetsImport(silent = false) {
    if (importBusy.current) return
    if (!isCloudConfigured || !cloudToken) { if (!silent) setSyncStatus('Сначала запусти сервер и войди как администратор.'); return }
    if (!spreadsheetUrl.trim()) { if (!silent) setSyncStatus('Вставь ссылку на Google Sheets.'); return }
    importBusy.current = true
    setSyncStatus(silent ? 'Автообновление из Google Sheets…' : 'Скачиваю таблицу Google Sheets…')
    try {
      const config: GoogleSheetsConfig = { ...sheetsConfig, spreadsheetUrl: spreadsheetUrl.trim(), gid: spreadsheetGid.trim() || '0' }
      setSheetsConfig(config)
      if (!cloudToken) throw new Error('Для импорта сначала войди в панель администратора.')
      const result = await importGoogleSheetsCatalog(config.spreadsheetUrl || '', config.gid || '0', config, products, categories)
      let normalized = result.products.map(normalizeProduct)
      if (isCloudConfigured) {
        normalized = await Promise.all(normalized.map(async product => {
          let imageUrl = product.imageUrl || ''
          if (product.imageId) {
            const file = await getAssetFile(product.imageId)
            if (file) imageUrl = await uploadCloudImage(file, cloudToken)
          }
          const gallery = await Promise.all((product.gallery || []).map(async item => {
            if (!item.imageId) return item
            const file = await getAssetFile(item.imageId)
            return file ? { ...item, imageUrl: await uploadCloudImage(file, cloudToken), imageId: undefined } : item
          }))
          return { ...product, imageUrl, imageId: undefined, gallery, imageMissing: !(imageUrl || gallery.some(item => item.imageUrl)) }
        }))
      }
      const nextCategories = normalizeCategories([...categories, ...result.categories])
      setProducts(normalized)
      setCategories(nextCategories)
      await saveCloudCatalog({ products: normalized, categories: nextCategories, content, excelConfig: config, profile }, cloudToken)
      setSyncStatus(`Импортировано ${result.imported} товаров из ${result.rows} строк. Сохранено фото: ${result.downloadedImages}. Не удалось скачать фото: ${result.failedImages}.`)
      if (!silent) showNotice(`Импортировано товаров: ${result.imported}`)
    } catch (error) {
      setSyncStatus(error instanceof Error ? error.message : 'Не удалось загрузить Google Sheets. Проверь ссылку, доступ и интернет.')
    } finally {
      importBusy.current = false
    }
  }
  // Автообновление: пока открыта админка, таблица подтягивается сразу после включения и каждые 10 минут.
  const importRef = useRef<(silent?: boolean) => Promise<void>>(async () => {})
  importRef.current = runGoogleSheetsImport
  useEffect(() => {
    if (!loaded || !isAdmin || !cloudToken || !sheetsConfig.autoSync || !sheetsConfig.spreadsheetUrl) return
    const first = window.setTimeout(() => { void importRef.current(true) }, 3000)
    const interval = window.setInterval(() => { void importRef.current(true) }, 10 * 60 * 1000)
    return () => { window.clearTimeout(first); window.clearInterval(interval) }
  }, [loaded, isAdmin, cloudToken, sheetsConfig.autoSync, sheetsConfig.spreadsheetUrl])

  async function downloadBackup() {
    try {
      const blob = await exportCatalogBackup({ products, categories, content, excelConfig: sheetsConfig, profile })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `ostrovok-backup-${new Date().toISOString().slice(0, 10)}.json`
      anchor.click()
      URL.revokeObjectURL(url)
      showNotice('Резервная копия подготовлена')
    } catch (error) {
      showNotice(error instanceof Error ? error.message : 'Не удалось создать резервную копию')
    }
  }

  async function downloadXlsx() {
    try {
      if (!cloudToken || !isAdmin) throw new Error('Для выгрузки войди в панель администратора.')
      const blob = await downloadCatalogXlsx(cloudToken)
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `catalog-${new Date().toISOString().slice(0, 10)}.xlsx`
      anchor.click()
      URL.revokeObjectURL(url)
      showNotice('Excel-файл со всеми карточками подготовлен')
    } catch (error) {
      showNotice(error instanceof Error ? error.message : 'Не удалось выгрузить Excel')
    }
  }

  async function importBackup() {
    if (!backupFile) return
    if (!window.confirm('Заменить каталог и фотографии на данные из резервной копии?')) return
    try {
      if (!cloudToken || !isAdmin) throw new Error('Для восстановления войди в панель администратора.')
      const state: CatalogState = await readCatalogBackup(backupFile, cloudToken)
      const restoredProducts = (state.products || []).map(normalizeProduct)
      const restoredCategories = normalizeCategories([...(state.categories || []), ...restoredProducts.map(product => product.category)])
      await saveCloudCatalog({ products: restoredProducts, categories: restoredCategories, content: state.content || {}, excelConfig: state.excelConfig, profile: state.profile }, cloudToken)
      setProducts(restoredProducts)
      setCategories(restoredCategories)
      setProfile(migrateProfile(state.profile))
      setContent(normalizeContent(state.content))
      setSheetsConfig({ ...EMPTY_SHEETS_CONFIG, ...(state.excelConfig || {}) })
      setSpreadsheetUrl(state.excelConfig?.spreadsheetUrl || '')
      setSpreadsheetGid(state.excelConfig?.gid || '0')
      setBackupFile(null)
      showNotice('Резервная копия загружена на сервер')
    } catch (error) {
      showNotice(error instanceof Error ? error.message : 'Не удалось восстановить копию')
    }
  }

  function addCategory() {
    const value = newCategory.trim()
    if (!value) return
    if (categories.some(category => category.toLocaleLowerCase() === value.toLocaleLowerCase())) {
      showNotice('Такая категория уже существует')
      return
    }
    setCategories(previous => [...previous, value])
    setNewCategory('')
  }

  function removeCategory(value: string) {
    if (products.some(product => product.category === value)) {
      showNotice('Нельзя удалить категорию, пока в ней есть товары')
      return
    }
    setCategories(previous => previous.filter(category => category !== value))
    if (selectedCategory === value) setSelectedCategory('Все')
  }

  function addProfileField() {
    const label = newFieldLabel.trim()
    if (!label) return
    const key = `field_${makeId().replace(/-/g, '').slice(0, 8)}`
    setProfile(previous => ({ ...previous, fields: [...previous.fields, { key, label }] }))
    setNewFieldLabel('')
  }

  if (!loaded || !minWaitDone) return <CatalogSkeleton/>

  return <div className="app-shell">{!loaderGone && <CatalogSkeleton fading/>}
    {catalogLoadError && <div className="form-error" role="alert" style={{ margin: '12px auto', maxWidth: 1100, padding: 14 }}>Каталог не загружен с сервера: {catalogLoadError}. Проверь, что локальный сервер запущен.</div>}
    <header className={`topbar ${headerHidden ? 'topbar-hidden' : ''}`} onClick={handleHeaderClick}>
      <div className="scroll-progress" aria-hidden="true" ref={progressRef}/>
      <button type="button" className={`login-button icon-only nav-toggle${navOpen ? ' is-open' : ''}`} aria-label={navOpen ? 'Закрыть меню' : 'Меню'} aria-expanded={navOpen} onClick={() => setNavOpen(open => !open)}><span className="nav-toggle-lines" aria-hidden="true"><span/><span/><span/></span></button>
      <a className="brand brand-text" href={detail ? '/' : catalogVisible ? '#top' : window.location.href}><b>{content.brand}</b></a>
      <nav className={`site-nav${navOpen ? ' open' : ''}`} aria-label="Разделы">
        <button type="button" className="nav-link" style={{ '--nav-i': 0 } as React.CSSProperties} aria-current={!detail && !aboutPage && !infoPage ? 'page' : undefined} onClick={() => { setNavOpen(false); if (infoPage || aboutPage || detail) goCatalog(); else window.scrollTo({ top: 0, behavior: 'smooth' }) }}>Каталог</button>
        {(about.enabled || isAdmin) && <button type="button" className="nav-link nav-about" style={{ '--nav-i': 1 } as React.CSSProperties} aria-current={aboutPage ? 'page' : undefined} onClick={() => { setNavOpen(false); openAbout() }}>{about.title.trim() || 'О нас'}</button>}
        <button type="button" className="nav-link" style={{ '--nav-i': 2 } as React.CSSProperties} aria-current={infoPage === 'offer' ? 'page' : undefined} onClick={() => { setNavOpen(false); openInfo('offer') }}>{INFO_TITLES.offer === 'Публичная оферта' ? 'Оферта' : INFO_TITLES.offer}</button>
        <button type="button" className="nav-link" style={{ '--nav-i': 3 } as React.CSSProperties} aria-current={infoPage === 'print' ? 'page' : undefined} onClick={() => { setNavOpen(false); openInfo('print') }}>{INFO_TITLES.print}</button>
        {isAdmin && <>
          <button type="button" className="nav-link nav-admin" style={{ '--nav-i': 4 } as React.CSSProperties} onClick={() => { setNavOpen(false); openAppearance() }}>Внешний вид и шрифты</button>
          <button type="button" className="nav-link nav-admin" style={{ '--nav-i': 5 } as React.CSSProperties} onClick={() => { setNavOpen(false); openContentEditor() }}>Тексты и контакты</button>
          <button type="button" className="nav-link nav-admin" style={{ '--nav-i': 6 } as React.CSSProperties} onClick={() => { setNavOpen(false); openAboutEditor() }}>Изменить «О нас»</button>
          <button type="button" className="nav-link nav-admin" style={{ '--nav-i': 7 } as React.CSSProperties} onClick={() => { setNavOpen(false); openInfoEditor('offer') }}>Изменить оферту</button>
          <button type="button" className="nav-link nav-admin" style={{ '--nav-i': 8 } as React.CSSProperties} onClick={() => { setNavOpen(false); openInfoEditor('print') }}>Изменить заказную печать</button>
          <button type="button" className="nav-link nav-admin" style={{ '--nav-i': 9 } as React.CSSProperties} onClick={() => { setNavOpen(false); setSettingsOpen(true) }}>Настройки каталога</button>
        </>}
      </nav>
      <div className="header-actions">
        
        {(about.enabled || isAdmin) && <button type="button" className="contact-button about-link" aria-current={aboutPage ? 'page' : undefined} onClick={() => { if (aboutPage) closeAbout(); else openAbout() }}><span>{about.title.trim() || 'О нас'}</span></button>}
        {isAdmin && <button className="login-button" title="Внешний вид" aria-label="Внешний вид" onClick={openAppearance}><Palette size={17}/></button>}
        {isAdmin && <button className="login-button" title="Настройки каталога" onClick={() => setSettingsOpen(true)}><Settings size={17}/></button>}
        
        <button className="login-button icon-only theme-toggle" onClick={event => toggleTheme(event.currentTarget)} aria-label={theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'} title={theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'}>{theme === 'dark' ? <Sun size={17}/> : <Moon size={17}/>}</button>
      </div>
    </header>

    {aboutPage && !detail && <main id="about-page" className={`about-page${aboutEnter.current ? ' about-enter' : ''}`}>
      <AboutSection about={about} isAdmin={isAdmin} hasContacts={contacts.length > 0} onEdit={openAboutEditor} onContacts={() => setContactsOpen(true)} onCatalog={goCatalog} onPrint={() => openInfo('print')}/>
    </main>}

    {infoPage && !detail && !aboutPage && <InfoPage key={infoPage} enter={aboutEnter.current} page={infoPage} brand={content.brand} text={infoTexts[infoPage] ?? defaultInfoText(infoPage)} seller={seller} isAdmin={isAdmin} hasContacts={contacts.length > 0} onEdit={() => openInfoEditor(infoPage)} onContacts={() => setContactsOpen(true)} onCatalog={goCatalog}/>}

    <main id="top" hidden={Boolean(detail) || aboutPage || Boolean(infoPage)}>
      <section className="catalog-section" id="catalog">
        {(content.catalogTitle || content.subtitle || isAdmin) && <div className="section-heading">
          <div>{content.catalogTitle && <h2>{content.catalogTitle}</h2>}{content.subtitle && <p className="catalog-subtitle">{content.subtitle}</p>}</div>
          <div className="heading-right">{isAdmin && <button className="edit-content" onClick={openContentEditor}><Pencil size={14}/> Тексты</button>}</div>
        </div>}
        <div className="search-wrap" onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setSuggestOpen(false) }}>
          <div className="catalog-search" role="search"><Search size={18}/><input name="f1" ref={searchRef} role="combobox" aria-expanded={suggestOpen && search.trim().length > 0} aria-controls="search-suggestions" aria-autocomplete="list" autoComplete="off" enterKeyHint="search" value={search} placeholder="Поиск" aria-label="Поиск по каталогу"
            onChange={event => { setSearch(event.target.value); setSuggestOpen(true); setSuggestIndex(-1) }}
            onMouseDown={onSearchMouseDown}
            onClick={() => { if (!isTouch()) liftSearch() }}
            onFocus={() => { setSuggestOpen(true); if (!isTouch()) liftSearch() }}
            onKeyDown={event => {
              if (event.key === 'ArrowDown' && suggestions.length) { event.preventDefault(); setSuggestOpen(true); setSuggestIndex(index => (index + 1) % suggestions.length) }
              else if (event.key === 'ArrowUp' && suggestions.length) { event.preventDefault(); setSuggestIndex(index => (index - 1 + suggestions.length) % suggestions.length) }
              else if (event.key === 'Enter' && suggestIndex >= 0 && suggestions[suggestIndex]) { event.preventDefault(); setSuggestOpen(false); openDetail(suggestions[suggestIndex]) }
              else if (event.key === 'Enter') { setSuggestOpen(false); searchRef.current?.blur() }
              else if (event.key === 'Escape') setSuggestOpen(false)
            }}/>
            {search && <button type="button" className="search-clear" onClick={() => { setSearch(''); setSuggestIndex(-1); searchRef.current?.focus() }} aria-label="Очистить поиск"><X size={16}/></button>}<button type="button" className="search-go" onClick={() => { setSuggestOpen(false); searchRef.current?.blur() }} aria-label="Найти" title="Найти"><Search size={16}/><span>Найти</span></button></div>
          {suggestOpen && search.trim() && <div className="search-suggest" id="search-suggestions" role="listbox">
            {suggestions.length > 0 ? <>
              {suggestions.map((product, index) => <button type="button" role="option" aria-selected={index === suggestIndex} key={product.id} className={`suggest-item ${index === suggestIndex ? 'active' : ''}`} onMouseDown={event => event.preventDefault()} onMouseEnter={() => setSuggestIndex(index)} onClick={() => { setSuggestOpen(false); openDetail(product) }}>
                <span className="suggest-thumb">{imageUrls[product.id] ? <img src={imageUrls[product.id]} alt="" width={96} height={96} loading="lazy"/> : <ImageIcon size={18}/>}</span>
                <span className="suggest-text"><b><Highlight text={product.name} query={search}/></b><small>{matchHint(product, search) ? <Highlight text={matchHint(product, search)} query={search}/> : (formatPrice(product.price) || product.category)}</small></span>
                <ChevronRight size={15}/>
              </button>)}
              <button type="button" className="suggest-all" onMouseDown={event => event.preventDefault()} onClick={() => { setSuggestOpen(false); searchRef.current?.blur() }}>Показать все результаты: {visible.length}</button>
            </> : <div className="suggest-empty"><b>Ничего не найдено</b><span>По запросу «{search.trim()}» товаров нет. Проверь написание или попробуй артикул, материал или часть названия.</span></div>}
          </div>}
        </div>
        <div className="catalog-toolbar">
          <div className="toolbar-left">
            <button className={`filter-chip fav-chip ${showFavoritesOnly ? 'selected' : ''}`} onClick={() => setShowFavoritesOnly(value => !value)} aria-label="Избранное" title="Избранное" aria-pressed={showFavoritesOnly}><Star size={14}/>{favorites.length > 0 && <span className="fav-badge" aria-hidden="true">{favorites.length > 99 ? '99+' : favorites.length}</span>}<span className="chip-label"> Избранное{favorites.length ? ` (${favorites.length})` : ''}</span></button>
            {isAdmin && <button className="manual-add-button" onClick={startAdd}><Plus size={15}/> Добавить товар</button>}
          </div>
          <div className="toolbar-right">
            <button type="button" className="dd-button" onClick={openFilters} aria-label="Категории" title="Категории"><SlidersHorizontal size={16}/><span>Фильтры{filtersCount > 0 ? ` (${filtersCount})` : ''}</span></button>
            <Dropdown label="Сортировка каталога" icon={<ArrowDownWideNarrow size={16}/>} value={sortOrder} onChange={value => setSortOrder(value as SortOrder)} alignRight options={[
              { value: 'default', label: 'По умолчанию' }, { value: 'asc', label: 'Цена: по возрастанию' }, { value: 'desc', label: 'Цена: по убыванию' },
              { value: 'name-asc', label: 'Название: А–Я' }, { value: 'name-desc', label: 'Название: Я–А' }, { value: 'newest', label: 'Сначала изменённые' }
            ]}/>
            <Dropdown extraClass="dd-cols" label="Количество столбцов товаров" caption="Столбцы" value={columnCount} onChange={setColumnCount} alignRight options={[
              { value: 'auto', label: 'Авто' }, ...[2, 3, 4, 5, 6].map(count => ({ value: String(count), label: String(count) }))
            ]}/>
          </div>
        </div>
        <div className="catalog-layout">
          <aside className={`filter-drawer ${filterMenuOpen ? 'open' : ''}`}>
            <div className="drawer-heading"><b>Фильтры каталога</b><button className="icon-button" onClick={closeFilters} aria-label="Закрыть фильтры"><X size={18}/></button></div>
            <div className="filter-block filter-block-top"><span className="drawer-label">ЦЕНА, ₽</span><div className="price-range"><input name="f2" autoComplete="off" type="text" inputMode="decimal" aria-label="Минимальная цена" placeholder="От" value={filters.min} onChange={event => setFilters(previous => ({ ...previous, min: event.target.value.replace(/[^\d.,\s]/g, '') }))}/><span>—</span><input name="f3" autoComplete="off" type="text" inputMode="decimal" aria-label="Максимальная цена" placeholder="До" value={filters.max} onChange={event => setFilters(previous => ({ ...previous, max: event.target.value.replace(/[^\d.,\s]/g, '') }))}/></div></div>
            {filterOptions.materials.length > 0 && <div className="filter-block filter-block-top"><span className="drawer-label">МАТЕРИАЛ</span><div className="option-chips">{filterOptions.materials.map(value => <button type="button" key={value} aria-pressed={filters.materials.includes(value)} className={`option-chip ${filters.materials.includes(value) ? 'selected' : ''}`} onClick={() => toggleInFilter('materials', value)}>{value}</button>)}</div></div>}
            <span className="drawer-label drawer-label-category">КАТЕГОРИЯ</span>
            <button className={`category-link ${selectedCategory === 'Все' ? 'selected' : ''}`} onClick={() => pickCategory('Все')}>Все изделия</button>
            {categories.map(category => <button key={category} className={`category-link ${selectedCategory === category ? 'selected' : ''}`} onClick={() => pickCategory(category)}>{category}</button>)}
            {filterOptions.availability.length > 1 && <div className="filter-block"><span className="drawer-label">НАЛИЧИЕ</span><div className="option-chips">{filterOptions.availability.map(value => <button type="button" key={value} aria-pressed={filters.availability.includes(value)} className={`option-chip ${filters.availability.includes(value) ? 'selected' : ''}`} onClick={() => toggleInFilter('availability', value)}>{STATUS_LABEL[value]}</button>)}</div></div>}
            {filterOptions.subcategories.length > 0 && <div className="filter-block"><span className="drawer-label">ПОДКАТЕГОРИЯ</span><div className="option-chips">{filterOptions.subcategories.map(value => <button type="button" key={value} aria-pressed={filters.subcategories.includes(value)} className={`option-chip ${filters.subcategories.includes(value) ? 'selected' : ''}`} onClick={() => toggleInFilter('subcategories', value)}>{value}</button>)}</div></div>}
            {Object.entries(filterOptions.specs).map(([key, values]) => <div className="filter-block" key={key}><span className="drawer-label">{(profile.fields.find(field => field.key === key)?.label || key).toLocaleUpperCase()}</span><div className="option-chips">{values.map(value => <button type="button" key={value} aria-pressed={(filters.specs[key] || []).includes(value)} className={`option-chip ${(filters.specs[key] || []).includes(value) ? 'selected' : ''}`} onClick={() => toggleSpecFilter(key, value)}>{value}</button>)}</div></div>)}
            <div className="drawer-footer"><button type="button" className="secondary-button" onClick={() => { resetFilters(); pickCategory('Все') }} disabled={filtersCount === 0 && selectedCategory === 'Все'}>Сбросить всё</button><button type="button" className="primary-button" onClick={closeFilters}>Показать: {visible.length}</button></div>
            {isAdmin && <button className="add-product-sidebar" onClick={() => { closeFilters(); startAdd() }}><Plus size={16}/> Добавить товар</button>}
          </aside>
          <div className={`drawer-scrim ${filterMenuOpen ? 'visible' : ''}`} onClick={closeFilters} />
          <div className="catalog-main">
            <div className="results-line" aria-live="polite"><span>{selectedCategory === 'Все' ? 'Все категории' : selectedCategory}</span></div>
            {(() => {
              const chips: { key: string; label: string; remove: () => void }[] = []
              if (selectedCategory !== 'Все') chips.push({ key: 'cat', label: selectedCategory, remove: () => pickCategory('Все') })
              if (filters.min.trim()) chips.push({ key: 'min', label: `От ${filters.min.trim()} ₽`, remove: () => setFilters(previous => ({ ...previous, min: '' })) })
              if (filters.max.trim()) chips.push({ key: 'max', label: `До ${filters.max.trim()} ₽`, remove: () => setFilters(previous => ({ ...previous, max: '' })) })
              filters.availability.forEach(value => chips.push({ key: `av-${value}`, label: STATUS_LABEL[value], remove: () => toggleInFilter('availability', value) }))
              filters.subcategories.forEach(value => chips.push({ key: `sub-${value}`, label: value, remove: () => toggleInFilter('subcategories', value) }))
              filters.materials.forEach(value => chips.push({ key: `mat-${value}`, label: `Материал: ${value}`, remove: () => toggleInFilter('materials', value) }))
              Object.entries(filters.specs).forEach(([key, values]) => values.forEach(value => chips.push({ key: `spec-${key}-${value}`, label: `${profile.fields.find(field => field.key === key)?.label || key}: ${value}`, remove: () => toggleSpecFilter(key, value) })))
              if (!chips.length) return null
              return <div className="active-filters">{chips.map(chip => <span className="filter-tag" key={chip.key}>{chip.label}<button type="button" onClick={chip.remove} aria-label={`Убрать фильтр: ${chip.label}`}><X size={13}/></button></span>)}<button type="button" className="reset-filters" onClick={() => { resetFilters(); setShowFavoritesOnly(false); pickCategory('Все') }}>Сбросить все</button></div>
            })()}
            {visible.length ? <div ref={gridRef} className={`product-grid ${columnCount === 'auto' ? '' : `cols-${columnCount}`}`}>{visible.slice(0, shownLimit).map(product => <article className={`product-card ${product.hidden ? 'product-hidden' : ''}`} key={product.id} data-product-id={product.id}>
              <button className="card-open" onClick={event => openDetail(product, event.currentTarget)}>
                <div className="card-image">
                  {imageUrls[product.id] ? <img src={imageUrls[product.id]} alt={product.name} width={400} height={400} loading="lazy" decoding="async"/> : <div className="image-placeholder"><ImageIcon size={42}/><span>{product.imageMissing ? 'ПОКА НЕТ ФОТО' : 'ФОТОГРАФИЯ'}</span></div>}
                  <span className="card-category">{product.category}</span>
                  {product.hidden && <span className="hidden-label">СКРЫТО</span>}
                  {product.availability && product.availability !== 'in-stock' && <span className="stock-label">{STATUS_LABEL[product.availability]}</span>}
                </div>
                <div className="card-copy">
                  <h3><Highlight text={product.name} query={search}/></h3>
                  {(product.description || product.subcategory || product.material) && <p>{product.description || product.subcategory || product.material}</p>}
                  <div className="card-bottom">
                    <b className={product.price ? '' : 'price-empty'}>{formatPrice(product.price) || 'Пока нет цены'}{product.unit ? ` / ${product.unit}` : ''}</b>
                    <ArrowUpRight className="card-arrow" size={19} aria-hidden="true"/>
                  </div>
                </div>
              </button>
              <FavoriteButton product={product} active={favorites.includes(product.id)} onToggle={toggleFavorite} compact/>
              {isAdmin && <div className="card-admin"><button onClick={() => startEdit(product)}><Pencil size={14}/> Изменить</button><button onClick={() => duplicateProduct(product)}><Copy size={14}/> Дублировать</button><button onClick={() => toggleHidden(product)}>{product.hidden ? <Eye size={14}/> : <EyeOff size={14}/>} {product.hidden ? 'Показать' : 'Скрыть'}</button><button onClick={() => removeProduct(product)}><Trash2 size={14}/> Удалить</button></div>}
            </article>)}</div> : <div className="empty-state"><Search size={30}/><b>{search.trim() ? `По запросу «${search.trim()}» ничего не найдено` : 'Ничего не найдено'}</b><span>Проверь написание, попробуй артикул, материал или часть названия, либо ослабь фильтры.</span><div className="empty-actions">{search.trim() && <button type="button" className="secondary-button" onClick={() => { setSearch(''); searchRef.current?.focus() }}><X size={15}/> Очистить поиск</button>}{(filtersCount > 0 || selectedCategory !== 'Все' || showFavoritesOnly) && <button type="button" className="secondary-button" onClick={() => { resetFilters(); setShowFavoritesOnly(false); pickCategory('Все') }}>Сбросить фильтры</button>}</div></div>}
            {visible.length > shownLimit && <div className="load-more" ref={setMoreEl} aria-hidden="true"/>}
          </div>
        </div>
      </section>
      {recentProducts.length > 0 && <section className="recent-section" aria-label="Вы недавно смотрели">
        <div className="recent-heading"><h3><History size={16}/> Вы недавно смотрели</h3><button type="button" className="reset-filters" onClick={() => setRecentIds([])}>Очистить историю</button></div>
        <div className="recent-row">{recentProducts.map(product => <button type="button" key={product.id} className="recent-item" onClick={event => openDetail(product, event.currentTarget)}><span className="recent-thumb">{imageUrls[product.id] ? <img src={imageUrls[product.id]} alt="" width={96} height={96} loading="lazy"/> : <ImageIcon size={22}/>}</span><b>{product.name}</b><small>{formatPrice(product.price) || product.category}</small></button>)}</div>
      </section>}
    </main>
    {detail && <ProductPage key={detail.id} product={detail} products={shopProducts} imageUrls={imageUrls} specLabels={Object.fromEntries(profile.fields.map(field => [field.key, field.label]))} favorites={favorites} isAdmin={isAdmin} hasContacts={contacts.length > 0} contactLabel={content.contactLabel} siteName={content.brand} onBack={closeDetail} onOpen={openDetail} onToggleFavorite={toggleFavorite} onContacts={() => setContactsOpen(true)} onCopyLink={product => void copyProductLink(product)} onCopySku={sku => void copySku(sku)} onEdit={startEdit} onToggleHidden={toggleHidden}/>}

    <footer><b>{content.brand}</b><span className="footer-text">{content.footerText}</span><span>© {new Date().getFullYear()}</span><button type="button" className="admin-link" onClick={() => openInfo('offer')}>{INFO_TITLES.offer}</button><button type="button" className="admin-link" onClick={() => openInfo('print')}>{INFO_TITLES.print}</button><button type="button" className="admin-link wall-toggle" aria-pressed={wallPaused} onClick={() => { const next = !wallPaused; setWallPaused(next); document.documentElement.classList.toggle('wall-paused', next) }}>{wallPaused ? 'Запустить фон' : 'Остановить фон'}</button>{isAdmin && <button className="admin-link" onClick={openEditAccess} aria-label={isAdmin ? 'Выключить редактирование' : 'Включить редактирование'} title={isAdmin ? 'Завершить редактирование' : 'Режим редактирования'}>{isAdmin ? <Lock size={14}/> : <LockKeyhole size={14}/>}<span>Выйти из админки</span></button>}</footer>

    {accessOpen && <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setAccessOpen(false) }}><form className="modal-card login-form" role="dialog" aria-modal="true" aria-label="Вход администратора" onSubmit={unlockEditing}>
      <div className="modal-heading"><div><div className="eyebrow">СЛУЖЕБНЫЙ РЕЖИМ</div><h2>Вход администратора</h2></div><button type="button" className="icon-button" onClick={() => setAccessOpen(false)} aria-label="Закрыть"><X/></button></div>
      {!isCloudConfigured && <p className="form-error">Локальный сервер недоступен. Административный вход отключён.</p>}
      <label>Email администратора<input required type="email" name="email" spellCheck={false} autoComplete="username" value={adminEmail} onChange={event => setAdminEmail(event.target.value)} placeholder="admin@example.com"/></label>
      <label>Пароль<input required autoFocus type="password" name="password" autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)}/></label>
      {accessError && <p className="form-error">{accessError}</p>}<button className="primary-button" type="submit" disabled={!isCloudConfigured}>Войти <ChevronRight size={16}/></button>
    </form></div>}

    {productDialog && <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setProductDialog(false) }}><form className="modal-card product-form" role="dialog" aria-modal="true" aria-label="Карточка товара" onSubmit={submitProduct}>
      <div className="modal-heading"><div><div className="eyebrow">КАРТОЧКА КАТАЛОГА</div><h2>{editing ? 'Редактировать карточку' : duplicateSource ? 'Копия карточки' : 'Новая карточка'}</h2></div><button type="button" className="icon-button" onClick={() => setProductDialog(false)} aria-label="Закрыть"><X/></button></div>
      <label>Название<input name="f4" autoComplete="off" required value={form.name} onChange={event => setForm({ ...form, name: event.target.value })}/></label>
      <div className="form-grid"><label>Артикул / SKU<input name="sku" autoComplete="off" spellCheck={false} value={form.sku} onChange={event => setForm({ ...form, sku: event.target.value })} placeholder="Необязательно"/></label><label>Категория<input name="f5" autoComplete="off" list="catalog-category-options" value={form.category} onChange={event => setForm({ ...form, category: event.target.value })}/><datalist id="catalog-category-options">{categories.map(category => <option key={category} value={category}/>)}</datalist></label></div>
      <div className="form-grid"><label>Цена<input name="f6" autoComplete="off" value={form.price} onChange={event => setForm({ ...form, price: event.target.value })} placeholder="Например, 1 500 ₽"/></label><label>Единица измерения<input name="f7" autoComplete="off" value={form.unit} onChange={event => setForm({ ...form, unit: event.target.value })} placeholder="шт., усл., м²..."/></label></div>
      <div className="form-grid"><label>Подкатегория<input name="f8" autoComplete="off" value={form.subcategory} onChange={event => setForm({ ...form, subcategory: event.target.value })}/></label><label>Наличие<select name="f9" autoComplete="off" value={form.availability} onChange={event => setForm({ ...form, availability: event.target.value as Availability })}><option value="in-stock">В наличии</option><option value="order">Под заказ</option><option value="out">Нет в наличии</option></select></label></div>
      <label>Описание<textarea name="f10" autoComplete="off" rows={3} value={form.description} onChange={event => setForm({ ...form, description: event.target.value })}/></label>
      <div className="form-grid"><label>Размеры<input name="f11" autoComplete="off" value={form.dimensions} onChange={event => setForm({ ...form, dimensions: event.target.value })}/></label><label>Материал<input name="f12" autoComplete="off" value={form.material} onChange={event => setForm({ ...form, material: event.target.value })}/></label></div>
      {profile.fields.length > 0 && <div className="dynamic-fields"><div className="sidebar-title"><span>ДОПОЛНИТЕЛЬНЫЕ ХАРАКТЕРИСТИКИ</span><SlidersHorizontal size={15}/></div><div className="form-grid">{profile.fields.map(field => <label key={field.key}>{field.label}<input name="f13" autoComplete="off" value={form.specs[field.key] || ''} onChange={event => setForm({ ...form, specs: { ...form.specs, [field.key]: event.target.value } })}/></label>)}</div></div>}
      <label>Теги<input name="f14" autoComplete="off" value={form.tags} onChange={event => setForm({ ...form, tags: event.target.value })} placeholder="Например: новинка, популярное, акция"/></label>
      <label>Варианты исполнения<input name="f15" autoComplete="off" value={form.variants} onChange={event => setForm({ ...form, variants: event.target.value })} placeholder="Цвета, размеры, комплектации через запятую"/></label>
      <label className="upload-field"><span><ImageIcon size={17}/> Главное фото</span><small>{imageFile?.name || ((editing || duplicateSource)?.imageUrl || (editing || duplicateSource)?.imageId ? 'Фото уже загружено' : 'JPG, PNG, WebP')}</small><input name="f16" type="file" accept="image/*" onChange={event => setImageFile(event.target.files?.[0] || null)}/></label><label className="upload-field"><span><ImageIcon size={17}/> Вариации / галерея</span><small>{galleryFiles.length ? `Выбрано фотографий: ${galleryFiles.length}` : `Уже добавлено: ${(editing || duplicateSource)?.gallery?.length || 0}. Можно выбрать несколько файлов`}</small><input name="f17" type="file" accept="image/*" multiple onChange={event => setGalleryFiles(Array.from(event.target.files || []))}/></label>
      {(editing || duplicateSource) && (editGallery.length > 0 || (!mainRemoved && Boolean((editing || duplicateSource)!.imageUrl || imageUrls[(editing || duplicateSource)!.id]))) && <div className="photo-edit"><div className="sidebar-title"><span>ТЕКУЩИЕ ФОТО</span></div><div className="photo-edit-list">{!mainRemoved && ((editing || duplicateSource)!.imageUrl || imageUrls[(editing || duplicateSource)!.id]) && <div className="photo-edit-item"><img src={(editing || duplicateSource)!.imageUrl || imageUrls[(editing || duplicateSource)!.id]} alt=""/><small>Главное</small><button type="button" aria-label="Удалить главное фото" onClick={() => setMainRemoved(true)}><X size={14}/></button></div>}{editGallery.map(item => item.imageUrl ? <div className="photo-edit-item" key={item.id}><img src={item.imageUrl} alt=""/><small>{item.label || 'Вариант'}</small><button type="button" aria-label="Удалить фото" onClick={() => setEditGallery(previous => previous.filter(photo => photo.id !== item.id))}><X size={14}/></button></div> : null)}</div></div>}
      <div className="form-footer"><button type="button" className="secondary-button" onClick={() => setProductDialog(false)}>Отмена</button><button type="submit" className="primary-button"><Save size={16}/> Сохранить</button></div>
    </form></div>}

    {contentDialog && <div className="modal-backdrop"><form className="modal-card product-form" onSubmit={saveContent}>
      <div className="modal-heading"><div><div className="eyebrow">НАСТРОЙКА ВИТРИНЫ</div><h2>Редактирование текстов</h2></div><button type="button" className="icon-button" onClick={() => setContentDialog(false)} aria-label="Закрыть"><X/></button></div>
      {(Object.keys(contentDraft) as (keyof SiteContent)[]).filter((key): key is Exclude<keyof SiteContent, 'contactsJson' | 'appearanceJson' | 'aboutJson' | 'pagesJson' | 'pageSize'> => key !== 'contactsJson' && key !== 'contactUrl' && key !== 'appearanceJson' && key !== 'aboutJson' && key !== 'pagesJson' && key !== 'pageSize').map(key => <label key={key}>{({ brand: 'Название сайта', subtitle: 'Подзаголовок', catalogTitle: 'Заголовок каталога', footerText: 'Текст в подвале', contactLabel: 'Текст кнопки контактов', contactUrl: 'Ссылка контактов (Telegram, WhatsApp, телефон или сайт)' })[key]}{key === 'footerText' ? <textarea name="f18" autoComplete="off" rows={4} value={contentDraft[key]} onChange={event => setContentDraft({ ...contentDraft, [key]: event.target.value })}/> : <input name="f18" autoComplete="off" value={contentDraft[key]} onChange={event => setContentDraft({ ...contentDraft, [key]: event.target.value })}/>}</label>)}
      <label>Сколько карточек показывать сразу (4–200, пусто = 24)<input name="f19" autoComplete="off" type="number" min={4} max={200} inputMode="numeric" value={contentDraft.pageSize} onChange={event => setContentDraft({ ...contentDraft, pageSize: event.target.value.replace(/\D/g, '').slice(0, 3) })} placeholder="24"/></label>
      <div className="contacts-editor"><div className="sidebar-title"><span>КОНТАКТЫ В ШАПКЕ</span><Phone size={15}/></div>{contactsDraft.map(item => <div className="contact-edit-row" key={item.id}><select name="f20" autoComplete="off" aria-label="Тип контакта" value={item.type} onChange={event => setContactsDraft(previous => previous.map(row => row.id === item.id ? { ...row, type: event.target.value as ContactType } : row))}>{Object.entries(CONTACT_TYPES).map(([key, info]) => <option key={key} value={key}>{info.name}</option>)}</select><input name="f21" autoComplete="off" aria-label="Подпись" value={item.label} placeholder="Подпись (необязательно)" onChange={event => setContactsDraft(previous => previous.map(row => row.id === item.id ? { ...row, label: event.target.value } : row))}/><input name="f22" autoComplete="off" aria-label="Значение" value={item.value} placeholder={CONTACT_TYPES[item.type].placeholder} onChange={event => setContactsDraft(previous => previous.map(row => row.id === item.id ? { ...row, value: event.target.value } : row))}/>{item.type === 'address' && <input name="f23" autoComplete="off" aria-label="Ссылка на Яндекс.Карты" inputMode="url" value={item.url || ''} placeholder="Ссылка на Яндекс.Карты (покажется под названием)" onChange={event => setContactsDraft(previous => previous.map(row => row.id === item.id ? { ...row, url: event.target.value } : row))}/>}<span className="contact-move"><button type="button" className="icon-button small-icon" aria-label="Поднять контакт выше" onClick={() => moveContact(item.id, -1)}><ChevronUp size={14}/></button><button type="button" className="icon-button small-icon" aria-label="Опустить контакт ниже" onClick={() => moveContact(item.id, 1)}><ChevronDown size={14}/></button></span><button type="button" className="icon-button small-icon" aria-label="Удалить контакт" onClick={() => setContactsDraft(previous => previous.filter(row => row.id !== item.id))}><Trash2 size={14}/></button></div>)}<button type="button" className="secondary-button" onClick={() => setContactsDraft(previous => [...previous, { id: makeId(), type: 'telegram', label: '', value: '' }])}><Plus size={15}/> Добавить контакт</button></div>
      <div className="form-footer"><button type="button" className="secondary-button" onClick={() => setContentDialog(false)}>Отмена</button><button type="submit" className="primary-button">Сохранить</button></div>
    </form></div>}

    {settingsOpen && <div className="modal-backdrop"><section className="modal-card product-form settings-modal" role="dialog" aria-modal="true" aria-label="Настройки каталога">
      <div className="modal-heading"><div><div className="eyebrow">УПРАВЛЕНИЕ КАТАЛОГОМ</div><h2>Настройки каталога</h2></div><button type="button" className="icon-button" onClick={() => setSettingsOpen(false)} aria-label="Закрыть"><X/></button></div>
      <div className="settings-section"><div className="sidebar-title"><span>ПРОФИЛЬ КАТАЛОГА</span><Layers size={15}/></div><p className="settings-help">Профиль меняет набор рекомендуемых характеристик. Существующие товары и их данные не удаляются.</p>
        <label>Назначение каталога<select name="f24" autoComplete="off" value={profile.template} onChange={event => { const next = createProfile(event.target.value as CatalogTemplate); setProfile(next); showNotice(`Выбран профиль: ${TEMPLATE_LABELS[next.template]}`) }}>{Object.entries(TEMPLATE_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
        <div className="field-list">{profile.fields.map(field => <div className="field-list-row" key={field.key}><span>{field.label}</span><button type="button" className="icon-button small-icon" onClick={() => setProfile(previous => ({ ...previous, fields: previous.fields.filter(item => item.key !== field.key) }))} aria-label={`Удалить поле ${field.label}`}><X size={15}/></button></div>)}</div>
        <div className="inline-add"><input name="f25" autoComplete="off" value={newFieldLabel} onChange={event => setNewFieldLabel(event.target.value)} placeholder="Название нового поля"/><button type="button" className="secondary-button" onClick={addProfileField} disabled={!newFieldLabel.trim()}><Plus size={15}/> Добавить поле</button></div>
      </div>
      <div className="settings-section"><div className="sidebar-title"><span>КАТЕГОРИИ</span><Tag size={15}/></div><div className="category-list">{categories.map(category => <div className="category-list-row" key={category}><span>{category}</span><button type="button" className="icon-button small-icon" onClick={() => removeCategory(category)} title="Удалить категорию"><Trash2 size={14}/></button></div>)}</div>
        <div className="inline-add"><input name="f26" autoComplete="off" value={newCategory} onChange={event => setNewCategory(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); addCategory() } }} placeholder="Новая категория"/><button type="button" className="secondary-button" onClick={addCategory} disabled={!newCategory.trim()}><Plus size={15}/> Добавить</button></div>
      </div>
      <p className="settings-help">Каталог и фотографии хранятся на локальном сервере и доступны всем устройствам в сети. Локальное сохранение каталога отключено.</p>
      <div className="sheets-import"><div className="sidebar-title"><span>ИМПОРТ ИЗ GOOGLE SHEETS</span><RefreshCw size={15}/></div><p className="settings-help">Импорт выполняется по ссылке на доступную для чтения таблицу Google Sheets. После импорта товары и фотографии сохраняются на локальном сервере и доступны всем устройствам в сети. Для фотографий указывай прямые URL в ячейках.</p>
        <label>Ссылка на Google Sheets<input name="sheets-url" autoComplete="off" spellCheck={false} value={spreadsheetUrl} onChange={event => { const value = event.target.value; setSpreadsheetUrl(value); const gidMatch = value.match(/[?#&]gid=(\d+)/); if (gidMatch) setSpreadsheetGid(gidMatch[1]) }} placeholder="https://docs.google.com/spreadsheets/d/..."/></label>
        <label>GID листа<input name="sheets-gid" autoComplete="off" spellCheck={false} value={spreadsheetGid} onChange={event => setSpreadsheetGid(event.target.value)} placeholder="0"/></label>
        <details className="mapping-details"><summary>Сопоставление колонок (необязательно)</summary><p className="settings-help">Оставь пустым для автоматического поиска по заголовкам. Можно указать точное название заголовка или букву столбца (например C).</p>
          <div className="form-grid">
            <label>Название<input name="f27" autoComplete="off" value={sheetsConfig.titleColumn} onChange={event => setSheetsConfig({ ...sheetsConfig, titleColumn: event.target.value })} placeholder="Авто / C"/></label>
            <label>Цена<input name="f28" autoComplete="off" value={sheetsConfig.priceColumn} onChange={event => setSheetsConfig({ ...sheetsConfig, priceColumn: event.target.value })} placeholder="Авто / F"/></label>
            <label>Фото / URL<input name="f29" autoComplete="off" value={sheetsConfig.imageColumn} onChange={event => setSheetsConfig({ ...sheetsConfig, imageColumn: event.target.value })} placeholder="Авто / F"/></label>
            <label>Категория<input name="f30" autoComplete="off" value={sheetsConfig.categoryColumn} onChange={event => setSheetsConfig({ ...sheetsConfig, categoryColumn: event.target.value })} placeholder="Авто / B"/></label>
            <label>Артикул / SKU<input name="f31" autoComplete="off" value={sheetsConfig.skuColumn || ''} onChange={event => setSheetsConfig({ ...sheetsConfig, skuColumn: event.target.value })} placeholder="Авто"/></label>
            <label>Описание<input name="f32" autoComplete="off" value={sheetsConfig.descriptionColumn || ''} onChange={event => setSheetsConfig({ ...sheetsConfig, descriptionColumn: event.target.value })} placeholder="Авто"/></label>
            <label>Материал<input name="f33" autoComplete="off" value={sheetsConfig.materialColumn || ''} onChange={event => setSheetsConfig({ ...sheetsConfig, materialColumn: event.target.value })} placeholder="Авто"/></label>
            <label>Размеры<input name="f34" autoComplete="off" value={sheetsConfig.dimensionsColumn || ''} onChange={event => setSheetsConfig({ ...sheetsConfig, dimensionsColumn: event.target.value })} placeholder="Авто"/></label>
            <label>Подкатегория<input name="f35" autoComplete="off" value={sheetsConfig.subcategoryColumn || ''} onChange={event => setSheetsConfig({ ...sheetsConfig, subcategoryColumn: event.target.value })} placeholder="Авто"/></label>
            <label>Теги<input name="f36" autoComplete="off" value={sheetsConfig.tagsColumn || ''} onChange={event => setSheetsConfig({ ...sheetsConfig, tagsColumn: event.target.value })} placeholder="Авто"/></label>
            <label>Наличие<input name="f37" autoComplete="off" value={sheetsConfig.availabilityColumn || ''} onChange={event => setSheetsConfig({ ...sheetsConfig, availabilityColumn: event.target.value })} placeholder="Авто"/></label>
            <label>Единица измерения<input name="f38" autoComplete="off" value={sheetsConfig.unitColumn || ''} onChange={event => setSheetsConfig({ ...sheetsConfig, unitColumn: event.target.value })} placeholder="Авто"/></label>
            <label>Название варианта<input name="f39" autoComplete="off" value={sheetsConfig.variantColumn || ""} onChange={event => setSheetsConfig({ ...sheetsConfig, variantColumn: event.target.value })} placeholder="Цвет / исполнение"/></label>
          </div>
        </details>
        <div className="form-footer"><button type="button" className="primary-button" onClick={() => void runGoogleSheetsImport()}><RefreshCw size={15}/> Скачать / обновить</button></div>
        <label className="auto-sync"><span><input name="f40" type="checkbox" checked={Boolean(sheetsConfig.autoSync)} onChange={event => setSheetsConfig({ ...sheetsConfig, autoSync: event.target.checked, spreadsheetUrl: spreadsheetUrl.trim(), gid: spreadsheetGid.trim() || '0' })}/> Обновлять автоматически каждые 10 минут</span><small>Работает, пока админка открыта в браузере (вкладка не закрыта и вход выполнен).</small></label>{syncStatus && <p className="sync-status">{syncStatus}</p>}
      </div>
      <div className="category-editor"><div className="sidebar-title">РЕЗЕРВНАЯ КОПИЯ</div><p className="settings-help">Переноси каталог вместе с фотографиями на другой планшет.</p><div className="form-footer"><button type="button" className="secondary-button" onClick={downloadBackup}>Скачать копию</button><button type="button" className="secondary-button" onClick={downloadXlsx}>Скачать Excel</button><label className="upload-field"><span>Выбрать копию</span><small>{backupFile?.name || 'Файл .json'}</small><input name="f41" type="file" accept="application/json,.json" onChange={event => setBackupFile(event.target.files?.[0] || null)}/></label><button type="button" className="secondary-button" disabled={!backupFile} onClick={importBackup}>Восстановить</button></div></div>
      <div className="form-footer"><button type="button" className="secondary-button" onClick={() => setSettingsOpen(false)}>Закрыть настройки</button></div>
    </section></div>}


    {aboutOpen && <div className="modal-backdrop"><form className="modal-card product-form about-editor" role="dialog" aria-modal="true" aria-label="Редактирование блока «О нас»" onSubmit={saveAbout}>
      <div className="modal-heading"><div><div className="eyebrow">ГЛАВНАЯ СТРАНИЦА</div><h2>Блок «О нас»</h2></div><button type="button" className="icon-button" onClick={() => setAboutOpen(false)} aria-label="Закрыть"><X/></button></div>
      <label className="switch-row"><span className="switch-text"><b>Показывать блок «О нас»</b><small>{aboutDraft.enabled ? 'Блок виден всем посетителям' : 'Блок скрыт, виден только в админке'}</small></span><input name="f42" type="checkbox" role="switch" className="switch" checked={aboutDraft.enabled} onChange={event => setAboutDraft({ ...aboutDraft, enabled: event.target.checked })}/></label>
      <label>Заголовок<input name="f43" autoComplete="off" value={aboutDraft.title} onChange={event => setAboutDraft({ ...aboutDraft, title: event.target.value })} placeholder="О нас"/></label>
      <label>Текст<textarea name="f44" autoComplete="off" rows={10} value={aboutDraft.text} onChange={event => setAboutDraft({ ...aboutDraft, text: event.target.value })} placeholder="Расскажи о себе. Абзацы разделяй пустой строкой."/></label>
      <p className="settings-help">Оформление: <b>**жирный**</b>, *курсив*, «# Заголовок», «## Подзаголовок», «- пункт списка», [текст](https://ссылка). Пустая строка делает новый абзац.</p>
      <div className="settings-section"><div className="sidebar-title"><span>ГАЛЕРЕЯ</span><ImageIcon size={15}/></div>
        <label className="switch-row"><span className="switch-text"><b>Показывать галерею</b><small>{aboutDraft.galleryEnabled ? 'Галерея видна посетителям' : 'Галерея скрыта, фото сохранены'}</small></span><input name="f45" type="checkbox" role="switch" className="switch" checked={aboutDraft.galleryEnabled} onChange={event => setAboutDraft({ ...aboutDraft, galleryEnabled: event.target.checked })}/></label>
        <label>Заголовок галереи (пусто = без заголовка)<input name="f46" autoComplete="off" value={aboutDraft.galleryTitle} onChange={event => setAboutDraft({ ...aboutDraft, galleryTitle: event.target.value })} placeholder="Галерея"/></label>
        {aboutDraft.images.length > 0 && <div className="photo-edit-list">{aboutDraft.images.map((image, index) => <div className="photo-edit-item" key={image.id}><img src={image.url} alt=""/><small>Фото {index + 1}</small><button type="button" aria-label="Удалить фото" onClick={() => setAboutDraft(previous => ({ ...previous, images: previous.images.filter(item => item.id !== image.id) }))}><X size={14}/></button></div>)}</div>}
        <label className="upload-field"><span><ImageIcon size={17}/> {aboutUploading ? 'Загрузка…' : 'Добавить фото'}</span><small>Можно выбрать несколько файлов. JPG, PNG, WebP</small><input name="f47" type="file" accept="image/*" multiple disabled={aboutUploading} onChange={event => { void addAboutImages(event.target.files); event.target.value = '' }}/></label>
      </div>
      <div className="settings-section"><div className="sidebar-title"><span>ССЫЛКИ ПОД ТЕКСТОМ И ГАЛЕРЕЕЙ</span></div>
        <div className="contacts-editor">{aboutDraft.contacts.map((item, index) => { const patch = (change: Partial<ContactItem>) => setAboutDraft(previous => ({ ...previous, contacts: previous.contacts.map(row => row.id === item.id ? { ...row, ...change } : row) })); const move = (step: -1 | 1) => setAboutDraft(previous => { const to = index + step; if (to < 0 || to >= previous.contacts.length) return previous; const next = [...previous.contacts]; [next[index], next[to]] = [next[to], next[index]]; return { ...previous, contacts: next } }); return <div className="contact-edit-row" key={item.id}><select autoComplete="off" aria-label="Тип ссылки" value={item.type} onChange={event => patch({ type: event.target.value as ContactType })}>{Object.entries(CONTACT_TYPES).map(([key, info]) => <option key={key} value={key}>{info.name}</option>)}</select><input autoComplete="off" aria-label="Текст ссылки" value={item.label} placeholder="Текст (необязательно)" onChange={event => patch({ label: event.target.value })}/><input autoComplete="off" aria-label="Ссылка или значение" value={item.value} placeholder={CONTACT_TYPES[item.type].placeholder} onChange={event => patch({ value: event.target.value })}/><span className="contact-move"><button type="button" className="icon-button small-icon" aria-label="Поднять выше" onClick={() => move(-1)}><ChevronUp size={14}/></button><button type="button" className="icon-button small-icon" aria-label="Опустить ниже" onClick={() => move(1)}><ChevronDown size={14}/></button></span><button type="button" className="icon-button small-icon" aria-label="Удалить" onClick={() => setAboutDraft(previous => ({ ...previous, contacts: previous.contacts.filter(row => row.id !== item.id) }))}><Trash2 size={14}/></button></div> })}<button type="button" className="secondary-button" onClick={() => setAboutDraft(previous => ({ ...previous, contacts: [...previous.contacts, { id: makeId(), type: 'instagram', label: '', value: '' }] }))}>+ Добавить ссылку</button></div>
        {aboutDraft.links.trim() && <label>Старые ссылки (текстом, можно очистить после переноса в список выше)<textarea name="f55" autoComplete="off" rows={3} value={aboutDraft.links} onChange={event => setAboutDraft({ ...aboutDraft, links: event.target.value })}/></label>}
      </div>
      <div className="settings-section"><div className="sidebar-title"><span>АДРЕС / ГДЕ КУПИТЬ</span></div>
        <label>Название адреса (показывается под кнопками)<input name="f48" autoComplete="off" value={aboutDraft.addressTitle} onChange={event => setAboutDraft({ ...aboutDraft, addressTitle: event.target.value })} placeholder="Например: Москва, Тверская 1"/></label>
        <label>Ссылка на Яндекс.Карты (необязательно)<input name="f49" autoComplete="off" inputMode="url" value={aboutDraft.addressUrl} onChange={event => setAboutDraft({ ...aboutDraft, addressUrl: event.target.value })} placeholder="https://yandex.ru/maps/-/..."/></label>
        <label>Часы работы (необязательно, перенос строки сохраняется)<textarea name="f50" autoComplete="off" rows={3} value={aboutDraft.hours} onChange={event => setAboutDraft({ ...aboutDraft, hours: event.target.value })} placeholder={'Пн–Пт 10:00–19:00\nСб 11:00–16:00'}/></label>
      </div>
      <div className="settings-section"><div className="sidebar-title"><span>КНОПКИ</span></div>
        <label className="switch-row"><span className="switch-text"><b>Кнопка «К каталогу»</b><small>Прокрутит страницу к каталогу</small></span><input name="f53" type="checkbox" role="switch" className="switch" checked={aboutDraft.catalogButton} onChange={event => setAboutDraft({ ...aboutDraft, catalogButton: event.target.checked })}/></label>
        {aboutDraft.catalogButton && <label>Подпись кнопки каталога<input name="f54" autoComplete="off" value={aboutDraft.catalogLabel} onChange={event => setAboutDraft({ ...aboutDraft, catalogLabel: event.target.value })}/></label>}
      </div>
      <div className="form-footer"><button type="button" className="secondary-button" onClick={() => setAboutOpen(false)}>Отмена</button><button type="submit" className="primary-button" disabled={aboutUploading}><Save size={16}/> Сохранить</button></div>
    </form></div>}

    {infoEdit !== null && <div className="modal-backdrop"><form className="modal-card product-form about-editor" role="dialog" aria-modal="true" aria-label={`Редактирование: ${INFO_TITLES[infoEdit]}`} onSubmit={saveInfoText}>
      <div className="modal-heading"><div><div className="eyebrow">СТРАНИЦА</div><h2>{INFO_TITLES[infoEdit]}</h2></div><button type="button" className="icon-button" onClick={() => setInfoEdit(null)} aria-label="Закрыть"><X/></button></div>
      <label>Текст<textarea name="info-text" autoComplete="off" rows={16} value={infoDraft} onChange={event => setInfoDraft(event.target.value)}/></label>
      <p className="settings-help">Оформление: <b>**жирный**</b>, *курсив*, «# Заголовок», «## Подзаголовок», «- пункт списка», [текст](https://ссылка). Пустая строка делает новый абзац. Пустой текст вернёт вариант по умолчанию.</p>
      {infoEdit === 'offer' && <div className="settings-section"><div className="sidebar-title"><span>РЕКВИЗИТЫ ПРОДАВЦА</span></div>
        <label>Заголовок блока<input name="seller-title" autoComplete="off" value={sellerDraft.title} onChange={event => setSellerDraft({ ...sellerDraft, title: event.target.value })} placeholder="Реквизиты продавца"/></label>
        <label>Тип продавца<select autoComplete="off" value={sellerDraft.kind} onChange={event => setSellerDraft({ ...sellerDraft, kind: event.target.value as Seller['kind'] })}>{(Object.keys(SELLER_KIND_LABELS) as Seller['kind'][]).map(kind => <option key={kind} value={kind}>{SELLER_KIND_LABELS[kind]}</option>)}</select></label>
        <label>{sellerDraft.kind === 'ooo' ? 'Наименование' : 'ФИО'}<input name="seller-name" autoComplete="off" value={sellerDraft.name} onChange={event => setSellerDraft({ ...sellerDraft, name: event.target.value })}/></label>
        <label>ИНН<input name="seller-inn" autoComplete="off" inputMode="numeric" value={sellerDraft.inn} onChange={event => setSellerDraft({ ...sellerDraft, inn: event.target.value })}/></label>
        {sellerDraft.kind !== 'self' && <label>{sellerDraft.kind === 'ooo' ? 'ОГРН' : 'ОГРНИП'}<input name="seller-ogrn" autoComplete="off" inputMode="numeric" value={sellerDraft.ogrn} onChange={event => setSellerDraft({ ...sellerDraft, ogrn: event.target.value })}/></label>}
        <label>Адрес<input name="seller-address" autoComplete="off" value={sellerDraft.address} onChange={event => setSellerDraft({ ...sellerDraft, address: event.target.value })}/></label>
        <label>Телефон<input name="seller-phone" autoComplete="off" inputMode="tel" value={sellerDraft.phone} onChange={event => setSellerDraft({ ...sellerDraft, phone: event.target.value })}/></label>
        <label>Email<input name="seller-email" autoComplete="off" inputMode="email" value={sellerDraft.email} onChange={event => setSellerDraft({ ...sellerDraft, email: event.target.value })}/></label>
        <label>Оплата (пусто = только в тексте оферты)<textarea name="seller-payment" autoComplete="off" rows={2} value={sellerDraft.payment} onChange={event => setSellerDraft({ ...sellerDraft, payment: event.target.value })}/></label>
        <label>Доставка<textarea name="seller-delivery" autoComplete="off" rows={2} value={sellerDraft.delivery} onChange={event => setSellerDraft({ ...sellerDraft, delivery: event.target.value })}/></label>
        <label>Возврат<textarea name="seller-refund" autoComplete="off" rows={2} value={sellerDraft.refund} onChange={event => setSellerDraft({ ...sellerDraft, refund: event.target.value })}/></label>
        <label>Порядок предъявления претензий<textarea name="seller-claims" autoComplete="off" rows={2} value={sellerDraft.claims} onChange={event => setSellerDraft({ ...sellerDraft, claims: event.target.value })}/></label>
        <label className="switch-row"><span className="switch-text"><b>Товары подлежат обязательному подтверждению соответствия</b><small>Например, сертификат или декларация соответствия</small></span><input name="seller-conformity-required" type="checkbox" role="switch" className="switch" checked={sellerDraft.conformityRequired} onChange={event => setSellerDraft({ ...sellerDraft, conformityRequired: event.target.checked })}/></label>
        {sellerDraft.conformityRequired && <label>Сведения о подтверждении соответствия<textarea name="seller-conformity" autoComplete="off" rows={2} value={sellerDraft.conformity} onChange={event => setSellerDraft({ ...sellerDraft, conformity: event.target.value })}/></label>}
        <label>Дата редакции оферты<input name="seller-offer-date" autoComplete="off" inputMode="numeric" value={sellerDraft.offerDate} onChange={event => setSellerDraft({ ...sellerDraft, offerDate: event.target.value })} placeholder="12.12.2026"/></label>
        <p className="settings-help">Незаполненные поля не показываются на странице. Пустые реквизиты скрывают весь блок.</p>
      </div>}
      <div className="form-footer"><button type="button" className="secondary-button" onClick={() => setInfoDraft(defaultInfoText(infoEdit))}>Сбросить к исходному</button><button type="button" className="secondary-button" onClick={() => setInfoEdit(null)}>Отмена</button><button type="submit" className="primary-button"><Save size={16}/> Сохранить</button></div>
    </form></div>}

    {contactsOpen && <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setContactsOpen(false) }}><div className="modal-card contacts-modal" role="dialog" aria-modal="true" aria-label="Контакты">
      <div className="modal-heading"><div><div className="eyebrow">СВЯЗЬ</div><h2>{content.contactLabel || 'Контакты'}</h2></div><button type="button" className="icon-button" onClick={() => setContactsOpen(false)} aria-label="Закрыть"><X/></button></div>
      <div className="contact-list">{contacts.map(item => false
        ? <div key={item.id} className="contact-expand"><button type="button" className="contact-row" aria-expanded={openContact === item.id} onClick={() => setOpenContact(current => current === item.id ? '' : item.id)}><span><small>{CONTACT_TYPES[item.type].name}</small><b>{item.label || item.value}</b></span><ChevronDown size={16} style={{ transform: openContact === item.id ? 'rotate(180deg)' : undefined, transition: 'transform .2s' }}/></button>{openContact === item.id && <a className="contact-link" href={contactHref(item)} target="_blank" rel="noreferrer">{item.label && item.value !== item.label && !/^https?:\/\//i.test(item.value) ? <span>{item.value}</span> : null}<u>{item.url || (/^https?:\/\//i.test(item.value) ? item.value : contactHref(item))}</u></a>}</div>
        : <a key={item.id} className="contact-row" href={contactHref(item)} target="_blank" rel="noreferrer"><span><small>{CONTACT_TYPES[item.type].name}</small><b>{item.type === 'address' && <MapPin size={15} style={{ marginRight: 6, verticalAlign: '-2px' }}/>}{item.label || item.value}</b></span><ChevronRight size={16}/></a>)}</div>
    </div></div>}

    <button type="button" className={`to-top ${showTop && !aboutPage && !anyModalOpen && !appearanceOpen ? 'visible' : ''}`} tabIndex={showTop && !aboutPage && !anyModalOpen && !appearanceOpen ? 0 : -1} aria-hidden={!(showTop && !aboutPage && !anyModalOpen && !appearanceOpen)} onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} aria-label="Наверх" title="Наверх"><ChevronUp size={22}/></button>

    {isAdmin && appearanceOpen && <VisualEditor draft={appearanceDraft} onChange={setAppearanceDraft}/>}
    {isAdmin && appearanceOpen && <AppearancePanel inline draft={appearanceDraft} onChange={setAppearanceDraft} onSave={() => void saveAppearance()} onCancel={() => setAppearanceOpen(false)} />}

    {notice && <div className="toast" role="status" aria-live="polite"><Check size={15}/>{notice}</div>}
  </div>
}
