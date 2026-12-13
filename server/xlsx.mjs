import zlib from 'node:zlib'

// Минимальный генератор .xlsx без зависимостей: один лист, текстовые ячейки (inline strings).

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()
function crc32(buffer) {
  let c = 0xffffffff
  for (let i = 0; i < buffer.length; i++) c = CRC_TABLE[(c ^ buffer[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

export function zip(files, modifiedAt) {
  // В ZIP дата и время записываются в формате DOS в оба заголовка файла.
  const time = modifiedAt
    ? (modifiedAt.getHours() << 11) | (modifiedAt.getMinutes() << 5) | (modifiedAt.getSeconds() >> 1)
    : 0
  const date = modifiedAt
    ? ((modifiedAt.getFullYear() - 1980) << 9) | ((modifiedAt.getMonth() + 1) << 5) | modifiedAt.getDate()
    : 0
  const parts = []
  const central = []
  let offset = 0
  for (const [name, content] of files) {
    const nameBuf = Buffer.from(name, 'utf8')
    const raw = Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8')
    const data = zlib.deflateRawSync(raw)
    const crc = crc32(raw)
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(0x0800, 6)
    local.writeUInt16LE(8, 8)
    local.writeUInt16LE(time, 10)
    local.writeUInt16LE(date, 12)
    local.writeUInt32LE(crc, 14)
    local.writeUInt32LE(data.length, 18)
    local.writeUInt32LE(raw.length, 22)
    local.writeUInt16LE(nameBuf.length, 26)
    parts.push(local, nameBuf, data)
    const entry = Buffer.alloc(46)
    entry.writeUInt32LE(0x02014b50, 0)
    entry.writeUInt16LE(20, 4)
    entry.writeUInt16LE(20, 6)
    entry.writeUInt16LE(0x0800, 8)
    entry.writeUInt16LE(8, 10)
    entry.writeUInt16LE(time, 12)
    entry.writeUInt16LE(date, 14)
    entry.writeUInt32LE(crc, 16)
    entry.writeUInt32LE(data.length, 20)
    entry.writeUInt32LE(raw.length, 24)
    entry.writeUInt16LE(nameBuf.length, 28)
    entry.writeUInt32LE(offset, 42)
    central.push(entry, nameBuf)
    offset += local.length + nameBuf.length + data.length
  }
  const centralBuf = Buffer.concat(central)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(files.length, 8)
  end.writeUInt16LE(files.length, 10)
  end.writeUInt32LE(centralBuf.length, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...parts, centralBuf, end])
}

const esc = value => String(value ?? '')
  .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

function columnName(index) {
  let name = ''
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + ((n - 1) % 26)) + name
  return name
}

const XML = '<?xml version=\'1.0\' encoding=\'UTF-8\' standalone=\'yes\'?>'

/** rows: массив массивов строк, первая строка — заголовки. widths: ширины колонок в символах. */
export function buildXlsx(rows, widths = [], sheetName = 'Каталог') {
  const sheetRows = rows.map((row, r) => `<row r='${r + 1}'>${row.map((cell, c) =>
    `<c r='${columnName(c)}${r + 1}' t='inlineStr' s='${r === 0 ? 1 : 2}'><is><t xml:space='preserve'>${esc(cell)}</t></is></c>`).join('')}</row>`).join('')
  const cols = widths.length ? `<cols>${widths.map((w, i) => `<col min='${i + 1}' max='${i + 1}' width='${w}' customWidth='1'/>`).join('')}</cols>` : ''
  const lastCol = columnName(Math.max(0, (rows[0]?.length || 1) - 1))
  const sheet = `${XML}<worksheet xmlns='http://schemas.openxmlformats.org/spreadsheetml/2006/main'><sheetViews><sheetView workbookViewId='0'><pane ySplit='1' topLeftCell='A2' activePane='bottomLeft' state='frozen'/></sheetView></sheetViews>${cols}<sheetData>${sheetRows}</sheetData><autoFilter ref='A1:${lastCol}${Math.max(1, rows.length)}'/></worksheet>`
  const styles = `${XML}<styleSheet xmlns='http://schemas.openxmlformats.org/spreadsheetml/2006/main'><fonts count='2'><font><sz val='11'/><name val='Calibri'/></font><font><b/><sz val='11'/><name val='Calibri'/></font></fonts><fills count='2'><fill><patternFill patternType='none'/></fill><fill><patternFill patternType='gray125'/></fill></fills><borders count='1'><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count='1'><xf numFmtId='0' fontId='0' fillId='0' borderId='0'/></cellStyleXfs><cellXfs count='3'><xf numFmtId='0' fontId='0' fillId='0' borderId='0' xfId='0'/><xf numFmtId='0' fontId='1' fillId='0' borderId='0' xfId='0' applyFont='1'/><xf numFmtId='49' fontId='0' fillId='0' borderId='0' xfId='0' applyNumberFormat='1' applyAlignment='1'><alignment vertical='top' wrapText='1'/></xf></cellXfs></styleSheet>`
  return zip([
    ['[Content_Types].xml', `${XML}<Types xmlns='http://schemas.openxmlformats.org/package/2006/content-types'><Default Extension='rels' ContentType='application/vnd.openxmlformats-package.relationships+xml'/><Default Extension='xml' ContentType='application/xml'/><Override PartName='/xl/workbook.xml' ContentType='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml'/><Override PartName='/xl/worksheets/sheet1.xml' ContentType='application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml'/><Override PartName='/xl/styles.xml' ContentType='application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml'/></Types>`],
    ['_rels/.rels', `${XML}<Relationships xmlns='http://schemas.openxmlformats.org/package/2006/relationships'><Relationship Id='rId1' Type='http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument' Target='xl/workbook.xml'/></Relationships>`],
    ['xl/workbook.xml', `${XML}<workbook xmlns='http://schemas.openxmlformats.org/spreadsheetml/2006/main' xmlns:r='http://schemas.openxmlformats.org/officeDocument/2006/relationships'><sheets><sheet name='${esc(sheetName).slice(0, 31)}' sheetId='1' r:id='rId1'/></sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${XML}<Relationships xmlns='http://schemas.openxmlformats.org/package/2006/relationships'><Relationship Id='rId1' Type='http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet' Target='worksheets/sheet1.xml'/><Relationship Id='rId2' Type='http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles' Target='styles.xml'/></Relationships>`],
    ['xl/styles.xml', styles],
    ['xl/worksheets/sheet1.xml', sheet]
  ])
}

const AVAIL = { 'in-stock': 'В наличии', order: 'Под заказ', out: 'Нет в наличии' }
const SOURCE = { 'google-sheets': 'Google Sheets', excel: 'Excel', manual: 'Сайт / Telegram' }

export const PRODUCT_HEADERS = ['Артикул', 'Название', 'Категория', 'Подкатегория', 'Цена', 'Ед. изм.', 'Наличие', 'Материал', 'Размеры', 'Теги', 'Варианты', 'Описание', 'Фото (главное)', 'Фото (галерея)', 'Скрыт', 'Источник', 'Код', 'Создано', 'Обновлено', 'ID']
export const PRODUCT_WIDTHS = [14, 32, 18, 18, 12, 9, 15, 16, 16, 22, 22, 50, 40, 50, 8, 16, 12, 20, 20, 36]

export function productRows(products, origin) {
  const abs = url => url && !String(url).startsWith('data:') ? new URL(url, origin).href : ''
  return [PRODUCT_HEADERS, ...products.map(p => [
    p.sku, p.name, p.category, p.subcategory, p.price, p.unit, AVAIL[p.availability || 'in-stock'], p.material, p.dimensions,
    (p.tags || []).join(', '), (p.variants || []).join(', '), p.description,
    abs(p.imageUrl), (p.gallery || []).map(item => abs(item.imageUrl)).filter(Boolean).join('\n'),
    p.hidden ? 'да' : '', SOURCE[p.source || 'manual'] || p.source, p.code, p.createdAt, p.updatedAt, p.id
  ])]
}
