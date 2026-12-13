import { useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { contactHref, parseContacts, type ContactItem } from './contacts'
import { Printer, MapPin, Clock, Pencil, ChevronDown, ChevronLeft, ChevronRight, EyeOff, Pause, Play, X } from 'lucide-react'

export type AboutImage = { id: string; url: string }
export type About = {
  enabled: boolean
  title: string
  galleryTitle: string
  galleryEnabled: boolean
  text: string
  images: AboutImage[]
  contactsButton: boolean
  catalogButton: boolean
  contactsLabel: string
  catalogLabel: string
  addressTitle: string
  addressUrl: string
  hours: string
  links: string
  contacts: ContactItem[]
}

export const DEFAULT_ABOUT: About = {
  enabled: false, title: 'О нас', galleryTitle: 'Галерея', galleryEnabled: true, text: '', images: [],
  contactsButton: true, catalogButton: true, contactsLabel: 'Контакты', catalogLabel: 'К каталогу', addressTitle: '', addressUrl: '', hours: '', links: '', contacts: []
}

export function parseAbout(raw?: string): About {
  try {
    const data = JSON.parse(raw || '{}') as Partial<About>
    if (!data || typeof data !== 'object') return { ...DEFAULT_ABOUT }
    const str = (value: unknown, fallback: string) => typeof value === 'string' ? value : fallback
    return {
      enabled: Boolean(data.enabled),
      title: str(data.title, DEFAULT_ABOUT.title),
      galleryTitle: str(data.galleryTitle, DEFAULT_ABOUT.galleryTitle),
      galleryEnabled: data.galleryEnabled !== false,
      text: str(data.text, ''),
      images: Array.isArray(data.images) ? data.images.filter(item => item && typeof item.id === 'string' && typeof item.url === 'string' && item.url).map(item => ({ id: item.id, url: item.url })) : [],
      contactsButton: data.contactsButton !== false,
      catalogButton: data.catalogButton !== false,
      contactsLabel: str(data.contactsLabel, DEFAULT_ABOUT.contactsLabel),
      catalogLabel: str(data.catalogLabel, DEFAULT_ABOUT.catalogLabel),
      addressTitle: str(data.addressTitle, ''),
      hours: str(data.hours, ''),
      links: str(data.links, ''),
      contacts: parseContacts({ contactsJson: JSON.stringify(data.contacts ?? []) }),
      addressUrl: (() => { const u = str(data.addressUrl, '').trim(); if (!u || /^https?:\/\//i.test(u)) return u; return /^[\w-]+(\.[\w-]+)+(\/|$)/.test(u) ? `https://${u}` : '' })()
    }
  } catch { return { ...DEFAULT_ABOUT } }
}

export function serializeAbout(about: About): string {
  return JSON.stringify({ ...about, contacts: about.contacts.filter(item => item.value.trim()).map(item => ({ id: item.id, type: item.type, label: item.label.trim(), value: item.value.trim() })) })
}

// Мини-разметка: **жирный**, *курсив*, [текст](https://ссылка), «# » заголовок, «## » подзаголовок, «- » список.
// Автоссылки: https://…, домены (instagram.com/name, t.me/name), почта, телефон и @ник (платформа берётся из слов в строке: инста/тг/вк).
const AUTO_LINK = /(https?:\/\/[^\s<>]+|(?:www\.)?(?:[\w-]+\.)+(?:com|ru|org|net|io|me|ee|ly|su|shop|store|online|site|app|art|club|рф)(?:\/[^\s<>]*)?|[\w.+-]+@[\w-]+\.[\w.-]+|\+?\d[\d\s()-]{8,}\d|@[A-Za-z0-9_.]{2,})/gi
function linkify(text: string, ctx: string, base: number): ReactNode[] {
  return text.split(AUTO_LINK).map((chunk, i) => {
    const key = `${base}-${i}`
    if (i % 2 === 0 || !chunk) return chunk ? <span key={key}>{chunk}</span> : null
    const tail = chunk.match(/[.,;:!?)]+$/)?.[0] || ''
    const raw = tail ? chunk.slice(0, -tail.length) : chunk
    let href = ''
    if (/^https?:\/\//i.test(raw)) href = raw
    else if (raw.startsWith('@')) {
      const nick = raw.slice(1)
      if (/инст|insta|\big\b/i.test(ctx)) href = `https://instagram.com/${nick}`
      else if (/тг|тел|tg|telegram/i.test(ctx)) href = `https://t.me/${nick}`
      else if (/вк|vk/i.test(ctx)) href = `https://vk.com/${nick}`
    }
    else if (/^[\w.+-]+@[\w-]+\.[\w.-]+$/.test(raw)) href = `mailto:${raw}`
    else if (/^\+?\d[\d\s()-]+$/.test(raw)) href = `tel:${raw.replace(/[^\d+]/g, '')}`
    else href = `https://${raw}`
    if (!href) return <span key={key}>{chunk}</span>
    const external = !/^(mailto|tel):/i.test(href)
    return <span key={key}><a href={href} {...(external ? { target: '_blank', rel: 'noreferrer' } : {})}>{raw}</a>{tail}</span>
  })
}

function inline(text: string, ctx: string = text): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|\*[^*]+\*|\[[^\]]+\]\([^)]+\))/g).filter(Boolean).map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) return <strong key={index}>{part.slice(2, -2)}</strong>
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) return <em key={index}>{part.slice(1, -1)}</em>
    const link = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/)
    if (link && /^(https?:\/\/|mailto:|tel:)/i.test(link[2].trim())) return <a key={index} href={link[2].trim()} target="_blank" rel="noreferrer">{link[1]}</a>
    return <span key={index}>{linkify(part, ctx, index)}</span>
  })
}

export function renderRichText(text: string): ReactNode[] {
  const blocks: ReactNode[] = []
  let list: string[] = []
  let paragraph: string[] = []
  const flushList = () => { if (list.length) { blocks.push(<ul key={blocks.length}>{list.map((item, index) => <li key={index}>{inline(item)}</li>)}</ul>); list = [] } }
  const flushParagraph = () => { if (paragraph.length) { blocks.push(<p key={blocks.length}>{paragraph.map((line, index) => <span key={index}>{index > 0 && <br/>}{inline(line)}</span>)}</p>); paragraph = [] } }
  for (const raw of text.replace(/\r/g, '').split('\n')) {
    const line = raw.trim()
    if (!line) { flushList(); flushParagraph(); continue }
    if (line.startsWith('## ')) { flushList(); flushParagraph(); blocks.push(<h4 key={blocks.length}>{inline(line.slice(3))}</h4>) }
    else if (line.startsWith('# ')) { flushList(); flushParagraph(); blocks.push(<h3 key={blocks.length}>{inline(line.slice(2))}</h3>) }
    else if (/^[-•] /.test(line)) { flushParagraph(); list.push(line.slice(2)) }
    else { flushList(); paragraph.push(line) }
  }
  flushList(); flushParagraph()
  return blocks
}

type SectionProps = {
  about: About
  isAdmin: boolean
  hasContacts: boolean
  onEdit: () => void
  onContacts: () => void
  onCatalog: () => void
  onPrint: () => void
}

export function AboutSection({ about, isAdmin, onEdit, onCatalog, onPrint }: SectionProps) {
  const showGallery = about.galleryEnabled && about.images.length > 0
  const hasContent = Boolean(about.title.trim() || about.text.trim() || showGallery)
  if (!about.enabled) {
    if (!isAdmin) return null
    return <section className="about-section about-off" aria-label="О нас (скрыто)"><span><EyeOff size={16}/> Блок «О нас» скрыт с сайта</span><button type="button" className="secondary-button" onClick={onEdit}><Pencil size={14}/> Настроить</button></section>
  }
  if (!hasContent && !isAdmin) return null
  return <section className="about-section" id="about" aria-label={about.title || 'О нас'}>
    {isAdmin && <button type="button" className="about-edit secondary-button" onClick={onEdit}><Pencil size={14}/> Изменить «О нас»</button>}
    <div className={`about-grid ${showGallery ? 'has-images' : ''}`}>
      <div className="about-copy">
        {about.title.trim() && <h2>{about.title}</h2>}
        {about.text.trim() ? <>
          <div className="about-text">{renderRichText(about.text)}</div>
        </> : isAdmin && <p className="about-placeholder">Текст пока не добавлен.</p>}
      </div>
      {showGallery && <AboutGallery title={about.galleryTitle} images={about.images}/>}
    </div>
    {(about.contacts.length > 0 || about.links.trim()) && <div className="about-links">
      {about.contacts.map(item => { const href = contactHref(item); const text = item.label || item.value; return <p key={item.id}>{href ? <a href={href} {...(/^(mailto|tel):/i.test(href) ? {} : { target: '_blank', rel: 'noreferrer' })}>{text}</a> : text}</p> })}
      {about.links.trim() && renderRichText(about.links)}
    </div>}
    <div className="about-actions">
      <button type="button" className="secondary-button" onClick={onPrint}><Printer size={15}/> Заказная печать</button>
      {about.catalogButton && <button type="button" className="secondary-button" onClick={onCatalog}><ChevronDown size={15}/> {about.catalogLabel || 'К каталогу'}</button>}
      {(about.addressTitle.trim() || about.addressUrl) && (about.addressUrl
        ? <a className="about-address" href={about.addressUrl} target="_blank" rel="noreferrer"><MapPin size={16}/> {about.addressTitle.trim() || 'Показать на карте'}</a>
        : <span className="about-address"><MapPin size={16}/> {about.addressTitle}</span>)}
      {about.hours.trim() && <span className="about-hours"><Clock size={16}/> {about.hours}</span>}
    </div>
  </section>
}

// Горизонтальная лента: прокрутка свайпом/колесом/стрелками, края плавно уходят в прозрачность, клик открывает фото.
// Бесконечная лента: набор фото повторяется несколько раз, позиция всегда держится в средней копии.
// При загрузке лента стартует со случайной фазы, как будто уже давно крутится.
function AboutGallery({ title, images }: { title: string; images: AboutImage[] }) {
  const count = images.length
  const copies = count < 2 ? 1 : count < 4 ? 6 : 3
  const looped = copies > 1
  const items = useMemo(() => Array.from({ length: copies }, (_, copy) => images.map((image, index) => ({ image, index, key: `${copy}-${image.id}` }))).flat(), [images, copies])
  const [phase] = useState(() => Math.random())
  const touched = useRef(false)
  const track = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState<number | null>(null)
  const [paused, setPaused] = useState(false)
  const pausedRef = useRef(false)
  // Лента скрыта, пока фото не загружены и позиция не выставлена, чтобы она не прыгала на глазах.
  const [placed, setPlaced] = useState(false)
  // Ширина одного полного набора фото (расстояние между первым слайдом соседних копий).
  const loopWidth = () => {
    const el = track.current
    if (!el || !looped) return 0
    const a = el.children[0] as HTMLElement | undefined
    const b = el.children[count] as HTMLElement | undefined
    return a && b ? b.offsetLeft - a.offsetLeft : 0
  }
  const update = () => {
    const el = track.current
    if (!el) return
    const w = loopWidth()
    if (w > 0) {
      if (el.scrollLeft >= 2 * w) el.scrollLeft -= w
      else if (el.scrollLeft < w) el.scrollLeft += w
    }
  }
  // Ставит стартовую позицию; повторяется по мере загрузки фото, пока пользователь не тронул ленту.
  const place = () => {
    const el = track.current
    const w = loopWidth()
    if (el && w > 0 && !touched.current) el.scrollLeft = w * (1 + phase)
    if (el && (w > 0 || !looped) && Array.from(el.querySelectorAll('img')).every(img => img.complete)) setPlaced(true)
  }
  useEffect(() => {
    const fallback = window.setTimeout(() => setPlaced(true), 800)
    return () => window.clearTimeout(fallback)
  }, [])
  useEffect(() => {
    place()
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [count, copies])
  // Медленная автопрокрутка только на ПК (мышь): туда-обратно, пауза только пока открыт просмотр.
  useEffect(() => {
    if (open !== null) return
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let raf = 0
    let last = 0
    let pos = track.current?.scrollLeft || 0
    const step = (time: number) => {
      const el = track.current
      if (el && last && !pausedRef.current) {
        const w = loopWidth()
        if (w > 0) {
          // Если пользователь сам прокрутил ленту, продолжаем с её текущего места.
          if (Math.abs(el.scrollLeft - pos) > 2) pos = el.scrollLeft
          pos += 0.03 * Math.min(time - last, 64)
          // Дошли до конца набора: бесшовно переходим в такую же точку предыдущей копии, направление не меняется.
          if (pos >= 2 * w) pos -= w
          else if (pos < w) pos += w
          el.scrollLeft = pos
        }
      } else if (el) pos = el.scrollLeft
      last = time
      raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [open, images.length])
  useEffect(() => {
    if (open === null) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.stopPropagation(); setOpen(null) }
      else if (event.key === 'ArrowLeft') setOpen(index => index === null ? null : (index - 1 + images.length) % images.length)
      else if (event.key === 'ArrowRight') setOpen(index => index === null ? null : (index + 1) % images.length)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [open, images.length])
  return <div className="about-gallery">
    {title.trim() && <h3 className="about-gallery-title">{title}</h3>}
    <div className="gallery-rail" data-placed={placed || undefined}>
      <button type="button" className="rail-pause" aria-pressed={paused} aria-label={paused ? 'Запустить автопрокрутку' : 'Остановить автопрокрутку'} onClick={() => { pausedRef.current = !pausedRef.current; setPaused(pausedRef.current) }}>{paused ? <Play size={14}/> : <Pause size={14}/>}</button>
      <div className="gallery-track" ref={track} onScroll={update} onPointerDown={() => { touched.current = true }} onWheel={() => { touched.current = true }} onTouchStart={() => { touched.current = true }}>
        {items.map(({ image, index, key }) => <button type="button" className="gallery-slide" key={key} onClick={() => setOpen(index)} aria-label={`Открыть фото ${index + 1} из ${images.length}`}><img src={image.url} alt="" decoding="async" onLoad={place}/></button>)}
      </div>
    </div>
    {open !== null && images[open] && <div className="zoom-overlay" role="dialog" aria-modal="true" aria-label="Просмотр фото" onClick={() => setOpen(null)}>
      <img src={images[open].url} alt="" onClick={event => event.stopPropagation()}/>
      <button type="button" className="zoom-close" onClick={() => setOpen(null)} aria-label="Закрыть просмотр"><X size={20}/></button>
      {images.length > 1 && <>
        <button type="button" className="gallery-arrow gallery-prev" onClick={event => { event.stopPropagation(); setOpen((open - 1 + images.length) % images.length) }} aria-label="Предыдущее фото"><ChevronLeft size={20}/></button>
        <button type="button" className="gallery-arrow gallery-next" onClick={event => { event.stopPropagation(); setOpen((open + 1) % images.length) }} aria-label="Следующее фото"><ChevronRight size={20}/></button>
        <span className="gallery-counter">{open + 1} / {images.length}</span>
      </>}
    </div>}
  </div>
}
