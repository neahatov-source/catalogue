import { flushSync } from 'react-dom'

// Плавная смена разделов только вне страницы товара.
export function changePage(update: () => void) {
  if (!document.startViewTransition || document.querySelector('.pp') || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    update()
    return
  }
  document.startViewTransition(() => flushSync(update))
}
