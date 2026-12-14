import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowUpRight, ChevronLeft, ChevronRight, Copy, Eye, EyeOff, Image as ImageIcon, Link2, Pencil, Phone, Star, X, ZoomIn, ZoomOut } from 'lucide-react'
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
  onOpen: (product: Product, origin: HTMLElement) => void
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

export function FavoriteButton({ product, active, onToggle, compact = false }: {
  product: Product
  active: boolean
  onToggle: (id: string) => void
  compact?: boolean
}) {
  const [clicked, setClicked] = useState(false)
  const label = active ? 'Убрать из избранного' : 'Добавить в избранное'
  return <button type="button" className={`${compact ? 'card-favorite' : 'secondary-button pp-favorite'}${clicked ? ' is-added' : ''}`}
    aria-label={compact ? `${label} — ${product.name}` : undefined} aria-pressed={active} title={label}
    onClick={() => { setClicked(true); onToggle(product.id) }}>
    <Star size={compact ? 18 : 17} fill={active ? 'currentColor' : 'none'}/>
    {!compact && (active ? 'В избранном' : 'В избранное')}
  </button>
}

function useSwipe(step: (delta: number) => void) {
  const start = useRef<React.Touch | null>(null)
  return {
    onTouchStart(event: React.TouchEvent) {
      start.current = event.touches.length === 1 ? event.touches[0] : null
    },
    onTouchCancel() { start.current = null },
    onTouchEnd(event: React.TouchEvent) {
      const touch = start.current
      start.current = null
      if (!touch || event.touches.length) return
      const dx = event.changedTouches[0].clientX - touch.clientX
      const dy = event.changedTouches[0].clientY - touch.clientY
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.4) step(dx < 0 ? 1 : -1)
    }
  }
}

function PhotoViewer({ photo, position, count, step, close }: {
  photo: { url: string; label: string }
  position: number
  count: number
  step: (delta: number) => void
  close: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; y: number; left: number; top: number } | null>(null)
  const moved = useRef(false)
  const [enlarged, setEnlarged] = useState(false)
  const swipe = useSwipe(turn)

  function turn(delta: number) {
    if (count < 2) return
    setEnlarged(false)
    step(delta)
  }

  useLayoutEffect(() => {
    const viewer = dialog.current!
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    viewer.showModal()
    return () => { viewer.close(); document.body.style.overflow = prev }
  }, [])

  useLayoutEffect(() => {
    const el = stage.current!
    el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2
    el.scrollTop = (el.scrollHeight - el.clientHeight) / 2
  }, [enlarged, position])

  return <dialog ref={dialog} className="zoom-overlay photo-viewer" aria-label="Просмотр фото" {...(enlarged ? {} : swipe)}
    onCancel={close} onClick={event => { if (event.target === event.currentTarget) close() }}
    onKeyDown={event => {
      event.stopPropagation()
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault()
        turn(event.key === 'ArrowLeft' ? -1 : 1)
      }
    }}>
    <button type="button" className="zoom-close" onClick={close} aria-label="Закрыть просмотр"><X size={20}/></button>
    <div className="photo-stage" ref={stage}
      onClick={event => { if (event.target === event.currentTarget && !moved.current) close() }}
      onPointerDown={event => {
        moved.current = false
        if (!enlarged || event.pointerType !== 'mouse') return
        const el = event.currentTarget
        drag.current = { x: event.clientX, y: event.clientY, left: el.scrollLeft, top: el.scrollTop }
        const target = event.target as HTMLElement
        target.setPointerCapture(event.pointerId)
      }}
      onPointerMove={event => {
        const from = drag.current
        if (!from) return
        const dx = event.clientX - from.x, dy = event.clientY - from.y
        if (Math.hypot(dx, dy) < 4 && !moved.current) return
        moved.current = true
        event.currentTarget.scrollLeft = from.left - dx
        event.currentTarget.scrollTop = from.top - dy
      }}
      onLostPointerCapture={() => { drag.current = null }}>
      <img key={photo.url} className={enlarged ? 'is-enlarged' : 'img-fade'} src={photo.url} alt={photo.label} draggable={false}
        onLoad={event => {
          const image = event.currentTarget
          image.style.setProperty('--photo-ratio', String(image.naturalWidth / image.naturalHeight))
        }}
        onClick={() => { if (!moved.current) setEnlarged(value => !value) }}/>
    </div>
    <button type="button" className="zoom-close zoom-size" onClick={() => setEnlarged(value => !value)}
      aria-label={enlarged ? 'Уменьшить фото' : 'Увеличить фото'}>{enlarged ? <ZoomOut size={20}/> : <ZoomIn size={20}/>}</button>
    {count > 1 && <>
      <button type="button" className="gallery-arrow gallery-prev" onClick={() => turn(-1)} aria-label="Предыдущее фото"><ChevronLeft size={20}/></button>
      <button type="button" className="gallery-arrow gallery-next" onClick={() => turn(1)} aria-label="Следующее фото"><ChevronRight size={20}/></button>
      <span className="gallery-counter" aria-live="polite">{position + 1} / {count}</span>
    </>}
  </dialog>
}

/** Галерея и информация о товаре, ниже — похожие товары. */
export default function ProductPage(props: Props) {
  const { product, products, imageUrls, specLabels, favorites, isAdmin, hasContacts, contactLabel, siteName } = props
  const [index, setIndex] = useState(0)
  const [viewing, setViewing] = useState(false)
  const [fade, setFade] = useState(false)

  const pictures = useMemo(() => [
    ...((product.imageUrl || imageUrls[product.id]) ? [{ id: 'main', label: 'Основное фото', url: product.imageUrl || imageUrls[product.id] || '' }] : []),
    ...(product.gallery || []).map((item, i) => ({ id: item.id || String(i), label: item.label || `Фото ${i + 2}`, url: item.imageUrl || '' }))
  ].filter(item => item.url), [product, imageUrls])

  const position = Math.min(index, Math.max(0, pictures.length - 1))
  const current = pictures[position]
  function step(delta: number) {
    if (pictures.length < 2) return
    setFade(true)
    setIndex(i => (Math.min(i, pictures.length - 1) + delta + pictures.length) % pictures.length)
  }
  const swipe = useSwipe(step)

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

  return <article className="pp" data-product-id={product.id} itemScope itemType="https://schema.org/Product">
    <nav className="pp-crumbs" aria-label="Навигация">
      <button type="button" className="pp-back" onClick={props.onBack} aria-label="Вернуться в каталог"><ArrowLeft size={18}/> Каталог</button>
      {product.category && <><ChevronRight size={14} aria-hidden="true"/><span className="pp-trail">{product.category}</span></>}
    </nav>
    <div className="pp-main">
      <section className="pp-gallery" aria-label="Фотографии товара">
        <div className="pp-view" tabIndex={0}
          onKeyDown={event => { if (pictures.length < 2) return; if (event.key === 'ArrowLeft') step(-1); if (event.key === 'ArrowRight') step(1) }}
          {...swipe}>
          {current
            ? <button type="button" className="detail-zoom" onClick={() => setViewing(true)} aria-label="Открыть фото на весь экран"><img key={current.url} className={`detail-main-image${fade ? ' img-fade' : ''}`} itemProp="image" width={960} height={960} src={current.url} alt={`${product.name} — ${current.label}`}/><span className="zoom-hint"><ZoomIn size={16}/></span></button>
            : <div className="viewer-empty"><ImageIcon size={38}/><strong>{product.imageMissing ? 'Пока нет фото' : 'Фотография не загружена'}</strong></div>}
          {pictures.length > 1 && <>
            <button type="button" className="gallery-arrow gallery-prev" onClick={() => step(-1)} aria-label="Предыдущее фото"><ChevronLeft size={20}/></button>
            <button type="button" className="gallery-arrow gallery-next" onClick={() => step(1)} aria-label="Следующее фото"><ChevronRight size={20}/></button>
            <span className="gallery-counter">{position + 1} / {pictures.length}</span>
          </>}
        </div>
        {pictures.length > 1 && <div className="gallery-thumbs pp-thumbs">{pictures.map((picture, i) => <button type="button" key={picture.id} className={i === position ? 'active' : ''} onClick={() => { setFade(true); setIndex(i) }} aria-label={`Фото ${i + 1}`} aria-current={i === position}><img src={picture.url} alt={picture.label} width={84} height={84} loading="lazy"/></button>)}</div>}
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
          <FavoriteButton product={product} active={fav} onToggle={props.onToggleFavorite}/>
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
        <button type="button" className="card-open" onClick={event => props.onOpen(item, event.currentTarget)}>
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

    {viewing && current && <PhotoViewer photo={current} position={position} count={pictures.length}
      step={step} close={() => setViewing(false)}/>}
  </article>
}
