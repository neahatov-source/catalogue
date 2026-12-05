import { Save, X, RotateCcw } from 'lucide-react'
import { COLOR_KEYS, COLOR_LABELS, DEFAULT_COLORS, FONT_ROLE_KEYS, GOOGLE_FONT_SUGGESTIONS, ROLE_LABELS, SIZE_KEYS, SIZE_LABELS, defaultAppearance } from './appearance'
import type { Appearance, ColorKey, FontRoleKey, FontSetting, SizeKey, TextCase } from './appearance'

type Props = { draft: Appearance; onChange: (next: Appearance) => void; onSave: () => void; onCancel: () => void; inline?: boolean }

// Боковая панель: страница за ней остаётся видимой, правки применяются сразу (живой предпросмотр).
export default function AppearancePanel({ draft, onChange, onSave, onCancel, inline }: Props) {
  const setFont = (role: FontRoleKey, patch: Partial<FontSetting>) => onChange({ ...draft, fonts: { ...draft.fonts, [role]: { ...draft.fonts[role], ...patch } } })
  const setWall = (patch: Partial<Appearance['wall']>) => onChange({ ...draft, wall: { ...draft.wall, ...patch } })
  const setSize = (key: SizeKey, value: string) => onChange({ ...draft, sizes: { ...draft.sizes, [key]: value } })
  const setColor = (theme: 'light' | 'dark', key: ColorKey, value: string) => onChange(theme === 'light' ? { ...draft, light: { ...draft.light, [key]: value } } : { ...draft, dark: { ...draft.dark, [key]: value } })
  return <aside className={`modal-card appearance-panel${inline ? ' ve-panel' : ''}`} role='dialog' aria-label='Внешний вид сайта'>
    {inline && <p className='settings-help ve-hint'>Кликни по любому блоку на странице: откроется окно шрифта и размера. Правка применяется ко всем таким же блокам.</p>}
    <div className='modal-heading'><div><div className='eyebrow'>РЕДАКТОР ВИДА</div><h2>Внешний вид</h2></div><button type='button' className='icon-button' onClick={onCancel} aria-label='Закрыть'><X/></button></div>
    <p className='settings-help'>Изменения видны сразу. Чтобы их увидели посетители, нажми «Сохранить». Пустое поле = значение по умолчанию.</p>
    <datalist id='google-font-suggestions'>{GOOGLE_FONT_SUGGESTIONS.map(name => <option key={name} value={name}/>)}</datalist>
    <div className='settings-section'><div className='sidebar-title'><span>ШРИФТЫ (GOOGLE FONTS)</span></div><p className='settings-help'>Впиши название как на fonts.google.com (лучше с кириллицей). Веса через точку с запятой, например 400;700;900.</p>
      {FONT_ROLE_KEYS.map(role => <div className='font-row' key={role}><span className='row-caption'>{ROLE_LABELS[role]}</span><input list='google-font-suggestions' value={draft.fonts[role].family} placeholder='По умолчанию' onChange={event => setFont(role, { family: event.target.value })} aria-label={ROLE_LABELS[role]}/><input value={draft.fonts[role].weights} placeholder='400;700' onChange={event => setFont(role, { weights: event.target.value })} aria-label='Веса шрифта'/></div>)}
    </div>
    <div className='settings-section'><div className='sidebar-title'><span>РАЗМЕРЫ ТЕКСТА</span></div><p className='settings-help'>Число (18) или CSS-значение: 1.2rem, clamp(28px, 3.6vw, 44px). Серым показано значение по умолчанию. На телефоне (до 640px) размеры сами ограничиваются безопасным диапазоном, поэтому на компьютере можно ставить любые.</p>
      {SIZE_KEYS.map(key => <div className='size-row' key={key}><span>{SIZE_LABELS[key].label}</span><input value={draft.sizes[key]} placeholder={SIZE_LABELS[key].hint} onChange={event => setSize(key, event.target.value)} aria-label={SIZE_LABELS[key].label}/></div>)}
    </div>
    {(['light', 'dark'] as const).map(theme => <div className='settings-section' key={theme}><div className='sidebar-title'><span>{theme === 'light' ? 'ЦВЕТА: СВЕТЛАЯ ТЕМА' : 'ЦВЕТА: ТЁМНАЯ ТЕМА'}</span></div>
      {COLOR_KEYS.map(key => <div className='color-row' key={key}><span>{COLOR_LABELS[key]}</span><input type='color' value={draft[theme][key] || DEFAULT_COLORS[theme][key]} onChange={event => setColor(theme, key, event.target.value)} aria-label={COLOR_LABELS[key]}/><button type='button' className='icon-button small-icon' onClick={() => setColor(theme, key, '')} aria-label='Сбросить цвет' disabled={!draft[theme][key]}><RotateCcw size={14}/></button></div>)}
    </div>)}
    <div className='settings-section'><div className='sidebar-title'><span>ФОН-СТЕНКА ИЗ ТЕКСТА</span></div><p className='settings-help'>Текст плывёт рядами по всему фону за каталогом. Пустой текст = стенка выключена.</p>
      <label>Текст<input value={draft.wall.text} maxLength={200} placeholder='Например: да ты гонишь' onChange={event => setWall({ text: event.target.value })}/></label>
      <label>Шрифт<select value={draft.wall.role} onChange={event => setWall({ role: event.target.value as FontRoleKey })}>{FONT_ROLE_KEYS.map(role => <option key={role} value={role}>{ROLE_LABELS[role]}</option>)}</select></label>
      <label>Размер: {draft.wall.size} px<input type='range' min={12} max={300} value={draft.wall.size} onChange={event => setWall({ size: Number(event.target.value) })}/></label>
      <label>Прозрачность (видимость): {draft.wall.opacity}%<input type='range' min={1} max={100} value={draft.wall.opacity} onChange={event => setWall({ opacity: Number(event.target.value) })}/></label>
      <label>Скорость: {draft.wall.speed} px/с<input type='range' min={5} max={300} value={draft.wall.speed} onChange={event => setWall({ speed: Number(event.target.value) })}/></label>
      <label>Наклон: {draft.wall.angle}°<input type='range' min={-45} max={45} value={draft.wall.angle} onChange={event => setWall({ angle: Number(event.target.value) })}/></label>
      <div className='color-row'><span>Цвет текста: светлая тема (пусто = цвет текста темы)</span><input type='color' value={draft.wall.colorLight || '#888888'} onChange={event => setWall({ colorLight: event.target.value })} aria-label='Цвет стенки в светлой теме'/><button type='button' className='icon-button small-icon' onClick={() => setWall({ colorLight: '' })} aria-label='Сбросить цвет' disabled={!draft.wall.colorLight}><RotateCcw size={14}/></button></div>
      <div className='color-row'><span>Цвет текста: тёмная тема (пусто = цвет текста темы)</span><input type='color' value={draft.wall.colorDark || '#888888'} onChange={event => setWall({ colorDark: event.target.value })} aria-label='Цвет стенки в тёмной теме'/><button type='button' className='icon-button small-icon' onClick={() => setWall({ colorDark: '' })} aria-label='Сбросить цвет' disabled={!draft.wall.colorDark}><RotateCcw size={14}/></button></div>
    </div>
    <div className='settings-section'><div className='sidebar-title'><span>ФОРМА И РЕГИСТР</span></div>
      <label>Скругление углов: {draft.radius || '2'} px<input type='range' min={0} max={32} value={draft.radius || '2'} onChange={event => onChange({ ...draft, radius: event.target.value })}/></label>
      <label>Заголовки и название<select value={draft.headingCase} onChange={event => onChange({ ...draft, headingCase: event.target.value as TextCase })}><option value='default'>Как сейчас</option><option value='upper'>ЗАГЛАВНЫМИ</option><option value='none'>Обычным регистром</option></select></label>
      <label>Кнопки, фильтры, меню<select value={draft.uiCase} onChange={event => onChange({ ...draft, uiCase: event.target.value as TextCase })}><option value='default'>Как сейчас</option><option value='upper'>ЗАГЛАВНЫМИ</option><option value='none'>Обычным регистром</option></select></label>
    </div>
    <div className='form-footer'><button type='button' className='secondary-button' onClick={() => onChange(defaultAppearance())}><RotateCcw size={15}/> Сбросить всё</button><button type='button' className='secondary-button' onClick={onCancel}>Отмена</button><button type='button' className='primary-button' onClick={onSave}><Save size={16}/> Сохранить</button></div>
  </aside>
}
