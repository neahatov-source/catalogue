import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, ArrowUpRight, ChevronLeft, ChevronRight, Copy, Eye, EyeOff, Image as ImageIcon, Link2, Pencil, Phone, Star, X, ZoomIn } from 'lucide-react'
import type { Availability, Product } from './types'
import { formatPrice } from './profiles'

const STATUS: Record<Availability, string> = { 'in-stock': 'В наличии', order: 'Под заказ', out: 'Нет в наличии' }

type Props = {
  product: Product
  products: Product[]
  imageUrls: Record<string, string>
  specLabels: Record<string, string>
  favorites: string[]
  isAdmin: boolean
  hasContacts: boolean
  contactLabel: string
  siteName: string
  onBack: () => void
  onOpen: (product: Product) => void
  onToggleFavorite: (id: string) => void
  onContacts: () => void
  onCopyLink: (product: Product) => void
  onCopySku: (sku: string) => void
  onEdit: (product: Product) => void
  onToggleHidden: (product: Product) => void
}

function setMeta(selector: string, attr: 'name' | 'property', key: string, value: string): () => void {
  let el = document.head.querySelector<HTMLMetaElement>(selector)
  const created = !el
  const previous = el?.getAttribute('content') ?? null
  if (!el) { el = document.createElement('meta'); el.setAttribute(attr, key); document.head.appendChild(el) }
  el.setAttribute('content', value)
  return () => { if (created) el!.remove(); else if (previous !== null) el!.setAttribute('content', previous) }
}

/** Галерея и информация о товаре, ниже — похожие товары. */
export default function ProductPage(props: Props) {
  const { product, products, imageUrls, specLabels, favorites, isAdmin, hasContacts, contactLabel, siteName } = props
  const [index, setIndex] = useState(0)
  const [zoom, setZoom] = useState<number | null>(null)
  const [fade, setFade] = useState(false)
  const [favoriteClicked, setFavoriteClicked] = useState(false)

  const pictures = useMemo(() => [
    ...((product.imageUrl || imageUrls[product.id]) ? [{ id: 'main', label: 'Основное фото', url: product.imageUrl || imageUrls[product.id] || '' }] : []),
    ...(product.gallery || []).map((item, i) => ({ id: item.id || String(i), label: item.label || `Фото ${i + 2}`, url: item.imageUrl || '' }))
  ].filter(item => item.url), [product, imageUrls])

  const current = pictures[Math.min(index, Math.max(0, pictures.length - 1))]
  const step = (delta: number) => { setFade(true); setIndex(i => (i + delta + pictures.length) % pictures.length) }
  const stepZoom = (delta: number) => setZoom(z => z === null ? null : (z + delta + pictures.length) % pictures.length)

  // Полноэкранный просмотр: стрелки и Escape, прокрутка страницы заблокирована.
  useEffect(() => {
    if (zoom === null) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.stopPropagation(); setZoom(null) }
      else if (event.key === 'ArrowLeft' && pictures.length > 1) stepZoom(-1)
      else if (event.key === 'ArrowRight' && pictures.length > 1) stepZoom(1)
    }
    window.addEventListener('keydown', onKey, true)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { window.removeEventListener('keydown', onKey, true); document.body.style.overflow = prev }
  }, [zoom, pictures.length])

  // Похожие: та же категория и подкатегория важнее, затем материал и теги. Всегда не более 4.
  const similar = useMemo(() => {
    const tags = new Set((product.tags || []).map(tag => tag.toLowerCase()))
    return products
      .filter(item => item.id !== product.id && (isAdmin || !item.hidden))
      .map(item => {
        let score = 0
        if (item.category === product.category) score += 4
        if (product.subcategory && item.subcategory === product.subcategory) score += 3
        if (product.material && item.material === product.material) score += 2
        score += (item.tags || []).filter(tag => tags.has(tag.toLowerCase())).length
        return { item, score }
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 4)
      .map(entry => entry.item)
  }, [products, product, isAdmin])

  // SEO: title, description, canonical, Open Graph и JSON-LD. При уходе со страницы всё возвращается.
  useEffect(() => {
    const prevTitle = document.title
    const title = `${product.name}${product.sku ? ` (арт. ${product.sku})` : ''} — ${siteName}`
    const text = (product.description || `${product.name}. ${product.category}${product.material ? `, ${product.material}` : ''}.`).replace(/\s+/g, ' ').trim()
    const description = text.length > 160 ? text.slice(0, 157) + '…' : text
    const url = `${location.origin}/product/${encodeURIComponent(product.code || product.id)}`
    const image = current ? new URL(current.url, location.origin).href : ''
    document.title = title
    const undo: Array<() => void> = [
      setMeta('meta[name="description"]', 'name', 'description', description),
      setMeta('meta[property="og:title"]', 'property', 'og:title', title),
      setMeta('meta[property="og:description"]', 'property', 'og:description', description),
      setMeta('meta[property="og:type"]', 'property', 'og:type', 'product'),
      setMeta('meta[property="og:url"]', 'property', 'og:url', url),
      setMeta('meta[name="twitter:card"]', 'name', 'twitter:card', image ? 'summary_large_image' : 'summary')
    ]
    if (image) undo.push(setMeta('meta[property="og:image"]', 'property', 'og:image', image))
    let canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]')
    const canonicalCreated = !canonical
    const canonicalPrev = canonical?.getAttribute('href') ?? null
    if (!canonical) { canonical = document.createElement('link'); canonical.rel = 'canonical'; document.head.appendChild(canonical) }
    canonical.href = url
    const price = product.price ? String(product.price).replace(/[^\d.,]/g, '').replace(/\s/g, '').replace(',', '.') : ''
    const ld = document.createElement('script')
    ld.type = 'application/ld+json'
    ld.id = 'product-jsonld'
    ld.textContent = JSON.stringify({
      '@context': 'https://schema.org', '@type': 'Product', name: product.name, description, sku: product.sku || undefined,
      category: product.category, image: image || undefined, url,
      offers: price && Number.isFinite(Number(price)) ? {
        '@type': 'Offer', priceCurrency: 'RUB', price: Number(price), url,
        availability: product.availability === 'out' ? 'https://schema.org/OutOfStock' : product.availability === 'order' ? 'https://schema.org/PreOrder' : 'https://schema.org/InStock'
      } : undefined
    }).replace(/</g, '\\u003c')
    document.head.appendChild(ld)
    return () => {
      document.title = prevTitle
      undo.forEach(fn => fn())
      if (canonicalCreated) canonical!.remove(); else if (canonicalPrev !== null) canonical!.setAttribute('href', canonicalPrev)
      ld.remove()
    }
  }, [product, siteName, current?.url])

  const fav = favorites.includes(product.id)
  const availability = product.availability || 'in-stock'
  const specs: Array<[string, string]> = [
    ...(product.subcategory ? [['Подкатегория', product.subcategory] as [string, string]] : []),
    ...(product.material ? [['Материал', product.material] as [string, string]] : []),
    ...(product.dimensions ? [['Размеры', product.dimensions] as [string, string]] : []),
    ...((product.variants || []).length ? [['Варианты', (product.variants || []).join(', ')] as [string, string]] : []),
    ...Object.entries(product.specs || {}).filter(([, value]) => value).map(([key, value]) => [specLabels[key] || key, value] as [string, string]),
    ...((product.tags || []).length ? [['Теги', (product.tags || []).join(', ')] as [string, string]] : [])
  ]

  return <article className="pp" itemScope itemType="https://schema.org/Product">
    <nav className="pp-crumbs" aria-label="Навигация">
      <button type="button" className="pp-back" onClick={props.onBack} aria-label="Вернуться в каталог"><ArrowLeft size={18}/> Каталог</button>
      {product.category && <><ChevronRight size={14} aria-hidden="true"/><span className="pp-trail">{product.category}</span></>}
    </nav>
    <div className="pp-main">
      <section className="pp-gallery" aria-label="Фотографии товара">
        <div className="pp-view" tabIndex={0}
          onKeyDown={event => { if (pictures.length < 2) return; if (event.key === 'ArrowLeft') step(-1); if (event.key === 'ArrowRight') step(1) }}
          onTouchStart={event => { event.currentTarget.dataset.x = String(event.touches[0].clientX) }}
          onTouchEnd={event => { const dx = event.changedTouches[0].clientX - Number(event.currentTarget.dataset.x || 0); if (pictures.length > 1 && Math.abs(dx) > 40) step(dx < 0 ? 1 : -1) }}>
          {current
            ? <button type="button" className="detail-zoom" onClick={() => setZoom(Math.min(index, pictures.length - 1))} aria-label="Открыть фото на весь экран"><img key={current.url} className={`detail-main-image${fade ? ' img-fade' : ''}`} itemProp="image" width={960} height={960} src={current.url} alt={`${product.name} — ${current.label}`}/><span className="zoom-hint"><ZoomIn size={16}/></span></button>
            : <div className="viewer-empty"><ImageIcon size={38}/><strong>{product.imageMissing ? 'Пока нет фото' : 'Фотография не загружена'}</strong></div>}
          {pictures.length > 1 && <>
            <button type="button" className="gallery-arrow gallery-prev" onClick={() => step(-1)} aria-label="Предыдущее фото"><ChevronLeft size={20}/></button>
            <button type="button" className="gallery-arrow gallery-next" onClick={() => step(1)} aria-label="Следующее фото"><ChevronRight size={20}/></button>
            <span className="gallery-counter">{Math.min(index, pictures.length - 1) + 1} / {pictures.length}</span>
          </>}
        </div>
        {pictures.length > 1 && <div className="gallery-thumbs pp-thumbs">{pictures.map((picture, i) => <button type="button" key={picture.id} className={i === index ? 'active' : ''} onClick={() => { setFade(true); setIndex(i) }} aria-label={`Фото ${i + 1}`} aria-current={i === index}><img src={picture.url} alt={picture.label} width={84} height={84} loading="lazy"/></button>)}</div>}
      </section>

      <section className="pp-buy">
        <header className="pp-title">
          {product.sku && <button type="button" className="sku-copy pp-sku" onClick={() => props.onCopySku(product.sku || '')} title="Скопировать артикул" aria-label={`Скопировать артикул ${product.sku}`}><span>Арт. <span itemProp="sku" translate="no">{product.sku}</span></span><Copy size={14}/></button>}
          <h1 itemProp="name">{product.name}{product.hidden && <span className="tg-badge pp-hidden">скрыто</span>}</h1>
        </header>
        <div className="pp-offer">
          <div className="pp-price"><b>{formatPrice(product.price) || 'Цена не указана'}</b>{product.price && product.unit ? <small> / {product.unit}</small> : null}</div>
          <span className={`stock-badge stock-${availability}`}>{STATUS[availability]}</span>
        </div>
        <div className="pp-actions pp-tools">
          {hasContacts && <button type="button" className="primary-button pp-contact" onClick={props.onContacts}><Phone size={17}/> {contactLabel || 'Связаться'}</button>}
          <button type="button" className={`secondary-button pp-favorite${favoriteClicked ? ' is-added' : ''}`}
            onClick={() => { setFavoriteClicked(true); props.onToggleFavorite(product.id) }} aria-pressed={fav}>
            <Star size={17} fill={fav ? 'currentColor' : 'none'}/>{fav ? 'В избранном' : 'В избранное'}
          </button>
          <button type="button" className="secondary-button pp-share" onClick={() => props.onCopyLink(product)} title="Скопировать ссылку" aria-label="Скопировать ссылку на товар"><Link2 size={17}/> Ссылка</button>
        </div>
        {isAdmin && <div className="pp-actions">
          <button type="button" className="secondary-button" onClick={() => props.onToggleHidden(product)}>{product.hidden ? <Eye size={15}/> : <EyeOff size={15}/>} {product.hidden ? 'Показать на витрине' : 'Скрыть с витрины'}</button>
          <button type="button" className="primary-button" onClick={() => props.onEdit(product)}><Pencil size={15}/> Изменить</button>
        </div>}
        {(product.description || specs.length > 0) && <div className="pp-info">
          {product.description && <section>
            <h2>Описание</h2>
            <p className="detail-description pp-description" itemProp="description">{product.description}</p>
          </section>}
          {specs.length > 0 && <section>
            <h2>Характеристики</h2>
            <dl className="pp-specs">{specs.map(([label, value], i) => <div key={i}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
          </section>}
        </div>}
      </section>
    </div>

    {similar.length > 0 && <section className="pp-similar" aria-label="Смотрите также">
      <h2>Смотрите также</h2>
      <div className="pp-similar-grid">{similar.map(item => <article className="product-card" key={item.id}>
        <button type="button" className="card-open" onClick={() => props.onOpen(item)}>
          <div className="card-image">{imageUrls[item.id] ? <img src={imageUrls[item.id]} alt={item.name} width={400} height={400} loading="lazy" decoding="async"/> : <div className="image-placeholder"><ImageIcon size={42}/><span>{item.imageMissing ? 'ПОКА НЕТ ФОТО' : 'ФОТОГРАФИЯ'}</span></div>}</div>
          <div className="card-copy">
            <h3>{item.name}</h3>
            <div className="card-bottom">
              <b className={item.price ? '' : 'price-empty'}>{formatPrice(item.price) || 'Пока нет цены'}{item.unit ? ` / ${item.unit}` : ''}</b>
              <ArrowUpRight className="card-arrow" size={19} aria-hidden="true"/>
            </div>
          </div>
        </button>
      </article>)}</div>
    </section>}

    {zoom !== null && pictures[zoom] && <div className="zoom-overlay" role="dialog" aria-modal="true" aria-label="Просмотр фото" onClick={() => setZoom(null)}
      onTouchStart={event => { event.currentTarget.dataset.x = String(event.touches[0].clientX) }}
      onTouchEnd={event => { const dx = event.changedTouches[0].clientX - Number(event.currentTarget.dataset.x || 0); if (pictures.length > 1 && Math.abs(dx) > 50) stepZoom(dx < 0 ? 1 : -1) }}>
      <img src={pictures[zoom].url} alt={pictures[zoom].label} onClick={event => event.stopPropagation()}/>
      <button type="button" className="zoom-close" onClick={() => setZoom(null)} aria-label="Закрыть просмотр"><X size={20}/></button>
      {pictures.length > 1 && <>
        <button type="button" className="gallery-arrow gallery-prev" onClick={event => { event.stopPropagation(); stepZoom(-1) }} aria-label="Предыдущее фото"><ChevronLeft size={20}/></button>
        <button type="button" className="gallery-arrow gallery-next" onClick={event => { event.stopPropagation(); stepZoom(1) }} aria-label="Следующее фото"><ChevronRight size={20}/></button>
        <span className="gallery-counter">{zoom + 1} / {pictures.length}</span>
      </>}
    </div>}
  </article>
}
