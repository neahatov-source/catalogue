import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { BLOCKS, GOOGLE_FONT_SUGGESTIONS } from './appearance'
import type { Appearance, FontSetting } from './appearance'

type Props = { draft: Appearance; onChange: (next: Appearance) => void }

const IGNORE = '.appearance-panel, .ve-pop'

function findBlock(target: EventTarget | null) {
  if (!(target instanceof Element) || target.closest(IGNORE)) return null
  for (const block of BLOCKS) {
    const el = target.closest(block.selector)
    if (el) return { block, el: el as HTMLElement }
  }
  return null
}

// Визуальный редактор: клик по блоку на странице открывает мини-окно со шрифтом и размером.
// Правка применяется ко всем блокам того же типа.
export default function VisualEditor({ draft, onChange }: Props) {
  const [sel, setSel] = useState<{ id: string; el: HTMLElement } | null>(null)
  const [, tick] = useState(0)
  const selRef = useRef(sel)
  selRef.current = sel

  useEffect(() => {
    document.documentElement.classList.add('ve-active')
    let hover: HTMLElement | null = null
    const setHover = (el: HTMLElement | null) => {
      if (hover === el) return
      hover?.classList.remove('ve-hover')
      hover = el
      hover?.classList.add('ve-hover')
    }
    const onMove = (event: MouseEvent) => setHover(findBlock(event.target)?.el ?? null)
    const onClick = (event: MouseEvent) => {
      const found = findBlock(event.target)
      if (found) { event.preventDefault(); event.stopPropagation(); setSel({ id: found.block.id, el: found.el }) }
      else if (!(event.target instanceof Element && event.target.closest(IGNORE))) setSel(null)
    }
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setSel(null) }
    const onScroll = () => tick(value => value + 1)
    document.addEventListener('mousemove', onMove)
    document.addEventListener('click', onClick, true)
    document.addEventListener('keydown', onKey)
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      document.documentElement.classList.remove('ve-active')
      setHover(null)
      document.removeEventListener('mousemove', onMove)
      document.removeEventListener('click', onClick, true)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
    }
  }, [])

  const block = sel ? BLOCKS.find(item => item.id === sel.id) : undefined
  // Подсветка всех блоков того же типа и выбранного элемента.
  useEffect(() => {
    if (!sel || !block) return
    const same = Array.from(document.querySelectorAll<HTMLElement>(block.selector))
    same.forEach(el => el.classList.add('ve-same'))
    sel.el.classList.add('ve-selected')
    return () => { same.forEach(el => el.classList.remove('ve-same')); sel.el.classList.remove('ve-selected') }
  }, [sel, block])

  if (!sel || !block || !sel.el.isConnected) return null
  const rect = sel.el.getBoundingClientRect()
  const width = 300
  const top = Math.max(8, Math.min(rect.bottom + 8, window.innerHeight - 270))
  const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8))
  const font = draft.fonts[block.font]
  const setFont = (patch: Partial<FontSetting>) => onChange({ ...draft, fonts: { ...draft.fonts, [block.font]: { ...font, ...patch } } })
  const setSize = (value: string) => { if (block.size) onChange({ ...draft, sizes: { ...draft.sizes, [block.size]: value } }) }
  const count = document.querySelectorAll(block.selector).length

  return <div className='ve-pop' style={{ top, left, width }} role='dialog' aria-label={block.label}>
    <div className='ve-head'><b>{block.label}</b><button type='button' className='icon-button small-icon' onClick={() => setSel(null)} aria-label='Закрыть'><X size={14}/></button></div>
    <small className='ve-note'>Шрифт и размер общие для всех таких блоков ({count}).</small>
    <datalist id='ve-fonts'>{GOOGLE_FONT_SUGGESTIONS.map(name => <option key={name} value={name}/>)}</datalist>
    <label>Шрифт<input list='ve-fonts' value={font.family} placeholder='По умолчанию' onChange={event => setFont({ family: event.target.value })}/></label>
    <label>Веса<input value={font.weights} placeholder='400;700' onChange={event => setFont({ weights: event.target.value })}/></label>
    {block.size && <label>Размер<input value={draft.sizes[block.size]} placeholder='По умолчанию: 18 или clamp(...)' onChange={event => setSize(event.target.value)}/></label>}
  </div>
}
