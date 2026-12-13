// Карточка остаётся доступной до и после анимации, в том числе при переходе по Tab.
export function observeCards(grid: HTMLElement | null) {
  if (!grid || !('IntersectionObserver' in window) || !Element.prototype.animate) return
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  if (motion.matches) return

  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue
      observer.unobserve(entry.target)
      const card = entry.target as HTMLElement
      card.dataset.reveal = 'seen'
      if (!motion.matches && !card.matches(':focus-within')) {
        card.animate(
          [{ opacity: 0.35, translate: '0 12px' }, { translate: '0 0' }],
          { duration: 260, easing: 'cubic-bezier(.16, 1, .3, 1)' }
        )
      }
    }
  })

  // Не переигрываем появление в видимой области при поиске и смене сортировки.
  const viewport = window.innerHeight
  for (const card of grid.querySelectorAll<HTMLElement>('.product-card:not([data-reveal])')) {
    if (card.getBoundingClientRect().top < viewport) card.dataset.reveal = 'seen'
    else observer.observe(card)
  }
  return () => observer.disconnect()
}
