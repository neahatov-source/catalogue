// Ждём, пока видна часть ряда, а не только первый пиксель у края экрана.
const revealRatio = 0.12

export function observeCards(grid: HTMLElement | null) {
  if (!grid || !('IntersectionObserver' in window) || !Element.prototype.animate) return
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  if (motion.matches) return

  const observer = new IntersectionObserver(entries => {
    let delay = 0
    for (const entry of entries) {
      const card = entry.target as HTMLElement
      const { top } = entry.boundingClientRect
      if (motion.matches || card.matches(':focus-within') || top < 0) {
        delete card.dataset.reveal
      } else if (top >= (entry.rootBounds?.bottom ?? window.innerHeight)) {
        // Повторяем эффект только после полного выхода за нижнюю границу.
        card.dataset.reveal = 'pending'
      } else if (card.dataset.reveal && entry.intersectionRatio >= revealRatio) {
        delete card.dataset.reveal
        card.animate(
          [{ opacity: 0.18, translate: '0 18px' }, { translate: '0 0' }],
          { duration: 420, delay, fill: 'backwards', easing: 'cubic-bezier(.22, 1, .36, 1)' }
        )
        delay = Math.min(delay + 35, 105)
      }
    }
  }, { threshold: [0, revealRatio] })

  // При смене фильтров и подгрузке оставляем видимые карточки на месте.
  const cards = grid.querySelectorAll<HTMLElement>('.product-card')
  const viewport = window.innerHeight
  const pending = Array.from(cards).filter(card => {
    const { top, height } = card.getBoundingClientRect()
    return top > viewport - height * revealRatio
  })
  for (const card of pending) card.dataset.reveal = 'pending'
  for (const card of cards) observer.observe(card)
  return () => {
    observer.disconnect()
    for (const card of cards) delete card.dataset.reveal
  }
}
