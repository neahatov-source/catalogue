// Карточки выезжают при прокрутке вниз и на виду падают вниз при прокрутке вверх, после чего выгружаются.
// Направление решает, что делать: вниз только показываем, вверх только убираем. Это даёт гистерезис без мерцания.
// Состояние лежит в data-reveal, React его не перезаписывает. Выгрузка: content-visibility в styles.css.
const LOOK = 0.3 // карточка выезжает заранее: когда до нижней кромки экрана остаётся 30% её высоты, чтобы выезд шёл на виду
const EXIT_AT = 0.3  // при прокрутке вверх падает, когда видно меньше 30% её высоты

let lastY = window.scrollY
let ticking = false

function cards() {
  return document.querySelectorAll<HTMLElement>('.product-grid > .product-card[data-reveal]')
}

function update() {
  ticking = false
  const y = window.scrollY
  const dir = Math.sign(y - lastY)
  lastY = y
  const vh = window.innerHeight
  const falling: HTMLElement[] = []
  const rising: HTMLElement[] = []
  const list = Array.from(cards()).map(el => ({ el, r: el.getBoundingClientRect() }))
  // Верхний ряд из тех, что ещё на экране (или частично): он никогда не скрывается.
  const topRow = Math.min(...list.filter(c => c.r.bottom > 0).map(c => c.r.top))
  list.forEach(({ el, r }) => {
    const visible = (vh - r.top) / r.height // доля высоты карточки выше нижней кромки экрана
    // Появляемся заранее: карточка стартует, пока ещё за кадром на LOOK своих высот, чтобы на экране не было пустого места.
    // dir === 0 (после загрузки или «Показать ещё») тоже считается движением вниз.
    if (dir >= 0 && el.dataset.reveal === 'wait' && visible > -LOOK) rising.push(el)
    // Далеко внизу за кадром карточки тихо сбрасываются, чтобы при следующей прокрутке вниз снова выехать.
    if (dir < 0 && el.dataset.reveal === 'in' && visible < -(LOOK + 0.5)) { el.style.transitionDelay = '0ms'; el.dataset.reveal = 'wait' }
    if (dir < 0 && el.dataset.reveal === 'in' && visible < EXIT_AT && r.top - topRow > 8 && r.top < vh) falling.push(el)
  })
  rising.forEach((el, i) => {
    el.style.transitionDelay = `${Math.min(i, 5) * 50}ms`
    el.dataset.reveal = 'in'
  })
  // Нижние карточки падают первыми, верхние следом: получается волна сверху вниз.
  falling.reverse().forEach((el, i) => {
    el.style.transitionDelay = `${Math.min(i, 5) * 35}ms`
    el.dataset.reveal = 'wait'
  })
}

window.addEventListener('scroll', () => {
  if (!ticking) { ticking = true; requestAnimationFrame(update) }
}, { passive: true })

let queued = false
function scan() {
  queued = false
  document.querySelectorAll<HTMLElement>('.product-grid > .product-card:not([data-reveal])').forEach(el => {
    // Уже видимые карточки не анимируем: на старте их закрывает экран загрузки.
    el.dataset.reveal = el.getBoundingClientRect().top < window.innerHeight ? 'in' : 'wait'
  })
  // Новые карточки после «Показать ещё» ниже экрана ждут прокрутки вниз.
  if (!ticking) { ticking = true; requestAnimationFrame(update) }
}

new MutationObserver(() => { if (!queued) { queued = true; requestAnimationFrame(scan) } })
  .observe(document.body, { childList: true, subtree: true })
