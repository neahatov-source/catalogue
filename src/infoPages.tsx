import { Phone, ChevronDown, Pencil } from 'lucide-react'
import { renderRichText } from './about'

export type InfoPageKey = 'print' | 'offer'

export function infoPageFromPath(pathname: string): InfoPageKey | null {
  if (/^\/print\/?$/.test(pathname)) return 'print'
  if (/^\/offer\/?$/.test(pathname)) return 'offer'
  return null
}

export const INFO_TITLES: Record<InfoPageKey, string> = { print: 'Заказная печать', offer: 'Публичная оферта' }

const PRINT_TEXT = `Печатаем на заказ по вашей модели или идее: сувениры, детали, фигурки, держатели, прототипы, подарки.

## Как это работает
- Пишете нам в контакты и присылаете модель (STL, 3MF, OBJ), чертёж, фото или описание.
- Мы оцениваем работу: материал, размер, срок и стоимость.
- После согласования и оплаты печатаем и отправляем или передаём заказ.

## Что указать в заявке
- Что нужно напечатать и в каком количестве.
- Размеры и желаемый материал или цвет.
- Для чего изделие: от этого зависит выбор пластика.
- Желаемый срок и способ получения.

## Важно
Если готовой модели нет, мы можем помочь с доработкой идеи. Стоимость и срок зависят от сложности, размера и материала и называются после оценки.`

const OFFER_TEXT = `# 1. Общие положения
Настоящий документ является публичной офертой продавца (далее — Продавец) и адресован любому лицу (далее — Покупатель). Оформление заказа означает полное и безоговорочное принятие условий оферты.

Реквизиты Продавца указаны в блоке «Реквизиты продавца» ниже, а также в разделе «Контакты» на сайте.

# 2. Предмет договора
Продавец передаёт Покупателю товары, представленные в каталоге на сайте, а также изготавливает изделия на заказ (3D-печать), а Покупатель оплачивает их на условиях настоящей оферты.

# 3. Оформление заказа
- Заказ оформляется через контакты, указанные на сайте.
- Наличие, цена и срок подтверждаются Продавцом при согласовании заказа.
- Информация на сайте не является гарантией наличия товара в конкретный момент.

# 4. Цена и оплата
- Цены указаны в рублях РФ. Продавец вправе изменять цены; для оформленного и подтверждённого заказа действует цена на момент подтверждения.
- Порядок и способ оплаты согласуются при подтверждении заказа. Для изделий на заказ может требоваться предоплата.

# 5. Заказная печать
- Стоимость и срок рассчитываются индивидуально после оценки модели.
- Изделия по индивидуальным требованиям Покупателя изготавливаются под заказ. Покупатель отвечает за права на предоставленные модели и изображения.
- Допускаются небольшие отклонения по цвету и размеру, обусловленные технологией 3D-печати.

# 6. Доставка и получение
Способ, срок и стоимость доставки согласуются при подтверждении заказа. Риск случайной утраты или повреждения товара переходит к Покупателю с момента передачи заказа Покупателю или службе доставки.

# 7. Возврат и обмен
Возврат и обмен товара надлежащего качества, а также товара с недостатками осуществляются в порядке, предусмотренном законодательством РФ, в том числе Законом «О защите прав потребителей». Изделия, изготовленные по индивидуальному заказу, надлежащего качества возврату не подлежат.

# 8. Ответственность сторон
Стороны несут ответственность в соответствии с законодательством РФ. Продавец не отвечает за убытки, возникшие из-за неверных данных, предоставленных Покупателем.

# 9. Персональные данные
Покупатель даёт согласие на обработку персональных данных (имя, контакты, адрес доставки) в целях исполнения заказа. Данные не передаются третьим лицам, кроме служб доставки и оплаты, необходимых для исполнения заказа.

# 10. Порядок предъявления претензий
Претензии принимаются по указанным в реквизитах Продавца адресу, телефону или email. Срок рассмотрения претензии — 10 календарных дней с момента получения. Споры решаются путём переговоров, а при недостижении согласия — в суде по законодательству РФ.

# 11. Заключительные положения
Продавец вправе изменять условия оферты; новая редакция вступает в силу с момента публикации на сайте.`

export type InfoTexts = Partial<Record<InfoPageKey, string>>

export function defaultInfoText(page: InfoPageKey): string {
  return page === 'print' ? PRINT_TEXT : OFFER_TEXT
}

// Правки текстов лежат в content.pagesJson: {"print": "...", "offer": "..."}. Пустое поле = текст по умолчанию.
// Реквизиты продавца — в том же pagesJson под ключом "seller".
export type InfoPayload = InfoTexts & { seller?: Record<string, unknown> }

function parsePagesJson(raw?: string): Record<string, unknown> {
  try {
    const data = JSON.parse(raw || '{}') as Record<string, unknown>
    return data && typeof data === 'object' ? data : {}
  } catch { return {} }
}

export function parseInfoTexts(raw?: string): InfoTexts {
  const data = parsePagesJson(raw)
  const out: InfoTexts = {}
  for (const key of ['print', 'offer'] as const) if (typeof data[key] === 'string' && (data[key] as string).trim()) out[key] = data[key] as string
  return out
}

export function serializeInfoTexts(payload: InfoPayload): string {
  return JSON.stringify(payload)
}

// mergedPagesJson: собирает pagesJson из текстов и реквизитов, не теряя соседние ключи.
export function buildPagesJson(texts: InfoTexts, seller?: Record<string, unknown>, raw?: string): string {
  const payload: InfoPayload = { ...texts }
  if (seller) payload.seller = seller
  return serializeInfoTexts(payload)
}

export type SellerKind = 'ooo' | 'ip' | 'self'

export const SELLER_KIND_LABELS: Record<SellerKind, string> = {
  ooo: 'ООО (юридическое лицо)',
  ip: 'ИП (индивидуальный предприниматель)',
  self: 'Самозанятый (плательщик НПД)'
}

export type Seller = {
  title: string
  kind: SellerKind
  name: string
  inn: string
  ogrn: string
  address: string
  phone: string
  email: string
  payment: string
  delivery: string
  refund: string
  claims: string
  conformity: string
  conformityRequired: boolean
  offerDate: string
}

export const DEFAULT_SELLER: Seller = {
  title: 'Реквизиты продавца',
  kind: 'ip', name: '', inn: '', ogrn: '', address: '', phone: '', email: '',
  payment: '', delivery: '', refund: '', claims: '', conformity: '', conformityRequired: false, offerDate: ''
}

export function parseSeller(raw?: string): Seller {
  const nested = parsePagesJson(raw).seller
  const data = (nested && typeof nested === 'object' ? nested : {}) as Record<string, unknown>
  const str = (result: unknown, fallback: string) => typeof result === 'string' ? result : fallback
  const kind: SellerKind = data.sellerKind === 'ooo' || data.sellerKind === 'ip' || data.sellerKind === 'self' ? data.sellerKind : DEFAULT_SELLER.kind
  return {
    title: str(data.sellerTitle, DEFAULT_SELLER.title),
    kind,
    name: str(data.sellerName, ''),
    inn: str(data.sellerInn, ''),
    ogrn: str(data.sellerOgrn, ''),
    address: str(data.sellerAddress, ''),
    phone: str(data.sellerPhone, ''),
    email: str(data.sellerEmail, ''),
    payment: str(data.sellerPayment, ''),
    delivery: str(data.sellerDelivery, ''),
    refund: str(data.sellerRefund, ''),
    claims: str(data.sellerClaims, ''),
    conformity: str(data.sellerConformity, ''),
    conformityRequired: Boolean(data.sellerConformityRequired),
    offerDate: str(data.sellerOfferDate, '')
  }
}

export function serializeSeller(seller: Seller): Record<string, unknown> {
  return {
    sellerTitle: seller.title.trim(),
    sellerKind: seller.kind,
    sellerName: seller.name.trim(),
    sellerInn: seller.inn.trim(),
    sellerOgrn: seller.kind === 'self' ? '' : seller.ogrn.trim(),
    sellerAddress: seller.address.trim(),
    sellerPhone: seller.phone.trim(),
    sellerEmail: seller.email.trim(),
    sellerPayment: seller.payment.trim(),
    sellerDelivery: seller.delivery.trim(),
    sellerRefund: seller.refund.trim(),
    sellerClaims: seller.claims.trim(),
    sellerConformity: seller.conformityRequired ? seller.conformity.trim() : '',
    sellerConformityRequired: seller.conformityRequired,
    sellerOfferDate: seller.offerDate.trim()
  }
}

export function isSellerEmpty(seller: Seller): boolean {
  const value = serializeSeller(seller) as Record<string, string | boolean>
  return Object.entries(value).every(([key, item]) => key === 'sellerKind' || key === 'sellerTitle' || !item)
}

type Props = {
  page: InfoPageKey
  brand: string
  text: string
  seller?: Seller
  enter?: boolean
  isAdmin: boolean
  hasContacts: boolean
  onEdit: () => void
  onContacts: () => void
  onCatalog: () => void
}

export function InfoPage({ page, text, seller, enter, isAdmin, hasContacts, onEdit, onContacts, onCatalog }: Props) {
  const isPrint = page === 'print'
  const showSeller = page === 'offer' && seller && !isSellerEmpty(seller)
  return <main id="info-page" className={`about-page${enter ? ' about-enter' : ''}`}>
    <section className="about-section" aria-label={INFO_TITLES[page]}>
      {isAdmin && <button type="button" className="about-edit secondary-button" onClick={onEdit}><Pencil size={14}/> Изменить текст</button>}
      <div className="about-grid">
        <div className="about-copy">
          <h2>{INFO_TITLES[page]}</h2>
          <div className="about-text">{renderRichText(text)}</div>
          {showSeller && <SellerRequisites seller={seller}/>}
        </div>
      </div>
      <div className="about-actions">
        {isPrint && hasContacts && <button type="button" className="primary-button" onClick={onContacts}><Phone size={15}/> Заказать печать</button>}
        <button type="button" className="secondary-button" onClick={onCatalog}><ChevronDown size={15}/> К каталогу</button>
      </div>
    </section>
  </main>
}

const KIND_LABEL: Record<SellerKind, string> = { ooo: 'ООО', ip: 'ИП', self: 'Самозанятый' }

function sellerNameLabel(kind: SellerKind, name: string): string {
  const kindLabel = KIND_LABEL[kind]
  if (kind === 'self') return name ? `Самозанятый, ${name}` : kindLabel
  return name ? `${kindLabel} ${name}` : kindLabel
}

function SellerRequisites({ seller }: { seller: Seller }) {
  const rows: [string, string][] = [
    ['ИНН', seller.inn],
    [seller.kind === 'ooo' ? 'ОГРН' : 'ОГРНИП', seller.kind === 'self' ? '' : seller.ogrn],
    ['Адрес', seller.address],
    ['Телефон', seller.phone],
    ['Email', seller.email]
  ]
  const filled = rows.filter(([, value]) => value.trim())
  return <div className="seller-block">
    <h3 className="seller-block-title">{seller.title.trim() || 'Реквизиты продавца'}</h3>
    <p className="seller-kind">{sellerNameLabel(seller.kind, seller.name.trim())}</p>
    {filled.length > 0 && <dl className="seller-list">
      {filled.map(([label, value]) => <div className="seller-row" key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
    </dl>}
    {(seller.payment || seller.delivery || seller.refund || seller.claims || (seller.conformityRequired && seller.conformity)) && <div className="about-text seller-details">
      {seller.payment && <p><strong>Оплата.</strong> {seller.payment}</p>}
      {seller.delivery && <p><strong>Доставка.</strong> {seller.delivery}</p>}
      {seller.refund && <p><strong>Возврат.</strong> {seller.refund}</p>}
      {seller.claims && <p><strong>Предъявление претензий.</strong> {seller.claims}</p>}
      {seller.conformityRequired && seller.conformity && <p><strong>Подтверждение соответствия.</strong> {seller.conformity}</p>}
    </div>}
    {seller.offerDate.trim() && <p className="seller-date">Редакция действует с {seller.offerDate.trim()}.</p>}
  </div>
}
