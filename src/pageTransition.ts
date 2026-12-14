import { flushSync } from 'react-dom'

// Два снимка одной и той же фотографии, даже если React меняет страницу целиком.
export function changePage(update: () => void, source?: HTMLImageElement | null, destination?: string) {
  if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    update()
    return
  }

  const shared = source?.naturalWidth && destination ? source : null
  let target: HTMLImageElement | null = null
  if (shared) shared.style.viewTransitionName = 'product-photo'
  const transition = document.startViewTransition(() => {
    if (shared) shared.style.viewTransitionName = ''
    flushSync(update)
    if (!shared || !destination) return
    target = document.querySelector<HTMLImageElement>(destination)
    if (!target || target.src !== shared.src) return
    const bounds = target.getBoundingClientRect()
    if (bounds.top < innerHeight && bounds.bottom > 0) target.style.viewTransitionName = 'product-photo'
  })
  const cleanup = () => {
    if (target) target.style.viewTransitionName = ''
  }
  void transition.ready.then(cleanup, cleanup)
}
