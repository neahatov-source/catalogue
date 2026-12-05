/*
  ШРИФТЫ САЙТА. Меняй только этот файл.

  Как подключить шрифт:
    1. Положи файл (woff2, woff, ttf или otf) в папку src/fonts/
    2. Впиши ниже имя шрифта = имя файла без веса и расширения
    3. Сохрани. Dev-сервер обновится сам, для продакшена выполни npm run build

  Как называть файлы:
    Maratype.otf             -> шрифт "Maratype", подходит для всех весов
    Manrope-Variable.woff2   -> шрифт "Manrope", вариативный, все веса
    Unbounded-Black.woff2    -> шрифт "Unbounded", вес 900
    Unbounded-Bold.woff2     -> тот же "Unbounded", вес 700
    Слова веса: Thin, ExtraLight, Light, Regular, Medium, SemiBold, Bold, ExtraBold, Black
    Italic в имени делает начертание курсивным.

  Роли (пустая строка = системный шрифт):
    brand    название сайта в шапке
    display  заголовки, названия товаров, цены
    body     основной текст, описания, поля ввода
    ui       кнопки, фильтры, меню, подписи капсом

  Если имя написано неверно, в консоли браузера (F12) будет предупреждение
  со списком найденных шрифтов.
*/
// Имя шрифта: либо файл из src/fonts/ (без расширения), либо шрифт из GOOGLE_FONTS ниже.
export const FONT_ROLES: Record<string, string> = {
  brand: 'Maratype',
  display: 'HS_LunaObscura',
  price: 'IBM Plex Mono',
  body: 'IBM Plex Sans Condensed',
  ui: 'IBM Plex Mono'
}

/*
  GOOGLE FONTS (нужен интернет у посетителя).
  Добавь строку "Название:веса", как на fonts.google.com. Примеры:
    'Unbounded:400;700;900'
    'Manrope:400;600;800'
    'Rubik'            (без весов = 400)
  Потом впиши это же название (без весов) в FONT_ROLES, например body: 'Manrope'.
  Выбирай шрифты с кириллицей (на сайте Google фильтр Language: Cyrillic).
*/
export const GOOGLE_FONTS: string[] = [
  'IBM Plex Sans Condensed:400;500;600',
  'Unbounded:500;700',
  'IBM Plex Mono:400;500;600',
]

/*
  РАЗМЕРЫ ШРИФТОВ. Пустая строка = как сейчас. Любое CSS-значение: '18px', '1.2rem', 'clamp(28px, 3.6vw, 44px)'.
    brand    название сайта в шапке (сейчас clamp(28px, 3.6vw, 44px))
    heading  заголовок каталога (сейчас clamp(30px, 3.6vw, 48px))
    title    название товара в карточке (сейчас clamp(15px, 1.2vw, 18px))
    price    цена в карточке (сейчас clamp(15px, 1.2vw, 17px))
    body     описания в карточках и в окне товара (сейчас 13px и 14px)
    ui       кнопки, фильтры, меню (сейчас 12px)
*/
export const FONT_SIZES: Record<string, string> = {
  brand: '',
  heading: '',
  title: '',
  price: '',
  body: '',
  ui: ''
}
