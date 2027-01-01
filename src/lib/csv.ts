import type { Catalogue, Product } from './catalogue'
import { newId, type CategoryRow } from './db'
import { lineGross, type Unit } from './money'
import { parseQty, type Count, type Levels } from './stock'
import { goodBarcode, inputOf, MAX_PRICE, newCategory, parseMoney, usualPriceQty, type ProductInput, type VariantInput } from './products'

const columns = ['name', 'name_si', 'name_ta', 'category', 'unit', 'size', 'price', 'cost', 'barcode', 'stock', 'low_stock'] as const
type Column = (typeof columns)[number]
const also: Record<Column, string[]> = {
  name: ['product', 'productname', 'item', 'itemname', 'description', 'නම', 'பெயர்'], name_si: ['namesinhala', 'sinhala', 'sinhalaname', 'සිංහල'], name_ta: ['nametamil', 'tamil', 'tamilname', 'தமிழ்'],
  category: ['shelf', 'group', 'department'], unit: ['soldby', 'uom', 'units'], size: ['variant', 'label', 'pack', 'packsize'],
  price: ['sellingprice', 'saleprice', 'unitprice', 'retailprice', 'මිල', 'விலை'], cost: ['costprice', 'buyingprice', 'purchaseprice'], barcode: ['barcodes', 'ean', 'upc', 'ean13'],
  stock: ['quantity', 'qty', 'onhand', 'instock', 'openingstock'], low_stock: ['warnat', 'reorderlevel', 'minstock', 'minimumstock'],
}

/** Excel saves UTF-8, UTF-16 or an old Windows encoding depending on the menu item chosen. */
export function decodeCsv(buf: ArrayBuffer): string {
  const b = new Uint8Array(buf)
  const as = b[0] === 0xff && b[1] === 0xfe ? 'utf-16le' : b[0] === 0xfe && b[1] === 0xff ? 'utf-16be' : 'utf-8'
  try { return new TextDecoder(as, { fatal: true }).decode(b) } catch { return new TextDecoder('windows-1252').decode(b) }
}

/** Commas, semicolons or tabs; quotes; line breaks inside quotes. */
export function parseCsv(text: string): string[][] {
  const first = (text.split(/\r?\n/, 1)[0] ?? '').replace(/"[^"]*"/g, '')
  const sep = [',', ';', '\t'].map(c => [c, first.split(c).length] as const).sort((a, b) => b[1] - a[1])[0]![0]
  const rows: string[][] = []
  let row: string[] = [], cell = '', quoted = false
  for (let i = text.charCodeAt(0) === 0xfeff ? 1 : 0; i < text.length; i++) {
    const c = text[i]!
    if (quoted) {
      if (c !== '"') cell += c
      else if (text[i + 1] === '"') { cell += '"'; i++ } else quoted = false
    } else if (c === '"' && !cell) quoted = true
    else if (c === sep) { row.push(cell); cell = '' }
    else if (c === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = '' }
    else cell += c
  }
  if (cell || row.length) { row.push(cell); rows.push(row) }
  return rows
}

const words: Record<string, Unit> = { pcs: 'pcs', pc: 'pcs', piece: 'pcs', pieces: 'pcs', each: 'pcs', nos: 'pcs', no: 'pcs', kg: 'kg', kilo: 'kg', g: 'g', gram: 'g', grams: 'g', l: 'l', ltr: 'l', litre: 'l', liter: 'l', ml: 'ml' }
/** "kg", "100g", "500 ml". A bare "g" means per 100 g, as loose goods are priced. */
export function parseUnit(s: string): { unit: Unit; qty: number } | null {
  const m = /^(\d{1,5})?\s*([a-z]+)\.?$/.exec(s.trim().toLowerCase()), unit = m && words[m[2]!]
  return unit ? { unit, qty: m[1] ? Number(m[1]) * 1000 : usualPriceQty(unit) } : null
}
const unitText = (unit: Unit, qty: number) => (qty === 1000 && unit !== 'g' && unit !== 'ml' ? unit : `${qty / 1000}${unit}`)

// A cell starting with = + - @ would run as a formula in a spreadsheet. The same mark is taken off again on import.
const quote = (s: string) => { const safe = /^[=+\-@\t]/.test(s) ? `'${s}` : s; return /[",;\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe }
// ="479..." keeps every digit of a barcode when Excel opens and saves the file.
const quoteCode = (s: string) => (/^\d+$/.test(s) ? `"=""${s}"""` : quote(s))
const plain = (cents: number | null) => (cents === null ? '' : `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, '0')}`)

/** What is on the shelf and what it cost, to look at rather than to import. */
export function exportStockCsv(cat: Catalogue, costs: Map<string, number>, levels: Levels): string {
  const lines = cat.active.flatMap(p => p.variants.filter(v => v.tracked).map(v => {
    const n = levels.get(v.id), cost = costs.get(v.id)
    return [p.row.name, v.label, v.unit, n === undefined ? '' : `${n < 0 ? '-' : ''}${plainQty(Math.abs(n))}`, v.lowMilli === null ? '' : plainQty(v.lowMilli), n === undefined || cost === undefined ? '' : plain(lineGross(cost, Math.max(0, n), v.priceQtyMilli))].map((s, i) => (i === 3 ? s : quote(s))).join(',')
  }))
  return `\ufeff${['name,size,unit,in_stock,warn_at,value_at_cost', ...lines].join('\r\n')}\r\n`
}

export function exportCsv(cat: Catalogue, costs: Map<string, number>): string {
  const shelf = new Map(cat.categories.map(c => [c.id, c.name]))
  const lines = cat.active.flatMap(p => inputOf(p, cat, costs).variants.map(v => [
    ...[p.row.name, p.row.name_si ?? '', p.row.name_ta ?? '', shelf.get(p.row.category_id) ?? '', unitText(p.row.unit, v.price_qty_milli), v.label, plain(v.price_cents), plain(v.cost_cents)].map(quote),
    v.barcodes.length > 1 ? quote(v.barcodes.join('|')) : quoteCode(v.barcodes[0] ?? ''),
    '', v.low_stock_milli === null ? '' : plainQty(v.low_stock_milli), // today's stock would be wrong by the time the file comes back
  ].join(',')))
  return `\ufeff${[columns.join(','), ...lines].join('\r\n')}\r\n`
}

const plainQty = (milli: number) => String(milli / 1000)

export const templateCsv = '\ufeff' + [
  columns.join(','), 'Red dhal,රතු පරිප්පු,மைசூர் பருப்பு,Dry goods,kg,,295,250,,12.5,5', 'Chilli powder,,,Dry goods,100g,,120,95,,2000,500',
  'Milk powder,,,Tea time,pcs,400 g,1100,1010,"=""2000000000046""",24,6', 'Milk powder,,,Tea time,pcs,1 kg,2650,2480,"=""2000000000053""",,',
].join('\r\n') + '\r\n'

export type CsvProblem = 'csvName' | 'csvPrice' | 'csvCost' | 'csvStock' | 'csvUnit' | 'csvUnitChange' | 'csvBarcode' | 'csvBarcodeTwice' | 'csvTwice' | 'csvSize' | 'csvLost' | 'csvLong'
export interface Plan {
  inputs: ProductInput[]; categories: CategoryRow[]
  added: number; changed: number; same: number
  problems: { row: number; what: CsvProblem; value: string }[]
  prices: { name: string; from: number; to: number }[]
  /** Opening stock. A file never overwrites a product already being counted: it has sold since the file was made. */
  counts: Count[]; stockKept: number
}

/** Works out what a file would do, without doing it. Null if the heading row cannot be understood. */
export function planImport(rows: string[][], cat: Catalogue, costs: Map<string, number>, levels: Levels = new Map()): Plan | null {
  const tidy = (s: string) => s.toLowerCase().replace(/[\s_.()-]/g, '')
  const at = new Map<Column, number>()
  rows[0]?.forEach((h, i) => { const k = columns.find(c => tidy(c) === tidy(h) || also[c].includes(tidy(h))); if (k && !at.has(k)) at.set(k, i) })
  if (!at.has('price') || !(at.has('name') || at.has('barcode'))) return null

  const key = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase()
  const plan: Plan = { inputs: [], categories: [], added: 0, changed: 0, same: 0, problems: [], prices: [], counts: [], stockKept: 0 }
  const drafts = new Map<string, ProductInput>(), before = new Map<string, string>()
  const byName = new Map<string, string[]>() // name -> product ids
  const shelves = new Map(cat.categories.flatMap(c => [c.name, c.name_si, c.name_ta].filter(n => n !== null).map(n => [key(n), c.id])))
  const products = new Map<string, Product>(cat.active.map(p => [p.row.id, p]))
  for (const p of cat.active) byName.set(key(p.row.name), [...(byName.get(key(p.row.name)) ?? []), p.row.id])
  const draft = (id: string) => {
    let d = drafts.get(id)
    if (!d) { d = inputOf(products.get(id)!, cat, costs); drafts.set(id, d); before.set(id, JSON.stringify(d)) }
    return d
  }
  const seen = new Set<string>(), codesSeen = new Map<string, string>()
  let sort = Math.max(0, ...cat.categories.map(c => c.sort))
  const shelf = (name: string) => {
    const other = !name, k = key(name || 'Other')
    let id = shelves.get(k)
    if (!id) {
      const c = other ? newCategory('Other', ++sort, 'වෙනත්', 'மற்றவை') : newCategory(name, ++sort)
      plan.categories.push(c)
      shelves.set(k, (id = c.id))
    }
    return id
  }

  for (const [n, cells] of rows.entries()) {
    if (!n || cells.every(c => !c.trim())) continue
    const get = (c: Column) => { const i = at.get(c), s = i === undefined ? '' : (cells[i] ?? '').trim(); return s.replace(/^="(.*)"$/, '$1').replace(/^'(?=[=+\-@\t])/, '').trim() }
    const bad = (what: CsvProblem, value = '') => { plan.problems.push({ row: n + 1, what, value: value.slice(0, 40) }) }
    const name = get('name'), size = get('size'), names = [name, get('name_si'), get('name_ta'), size, get('category')]
    const lost = names.find(s => /\?{2,}|\ufffd/.test(s))
    if (lost) { bad('csvLost', lost); continue }
    if (names.some(s => s.length > 80)) { bad('csvLong'); continue }
    const price = parseMoney(get('price'))
    if (!price || price > MAX_PRICE) { bad('csvPrice', get('price')); continue }
    const cost = get('cost') ? parseMoney(get('cost')) : null
    if (get('cost') && (cost === null || cost > MAX_PRICE)) { bad('csvCost', get('cost')); continue }
    const unit = get('unit') ? parseUnit(get('unit')) : null
    if (get('unit') && !unit?.qty) { bad('csvUnit', get('unit')); continue }
    const codes = [...new Set(get('barcode').split(/[|\s]+/).filter(Boolean))], wrong = codes.find(c => !goodBarcode(c))
    if (wrong) { bad('csvBarcode', wrong); continue }

    // Which product is this? The barcode knows best, then the name.
    const owners = [...new Set(codes.map(c => cat.barcode(c)?.id).filter(id => id !== undefined))]
    if (owners.length > 1) { bad('csvBarcodeTwice', codes.join(' ')); continue }
    const owner = owners[0] ? cat.variant(owners[0]) : undefined
    if (!name && !owner) { bad('csvName'); continue }
    const wantShelf = get('category') ? shelves.get(key(get('category'))) : undefined
    const sameName = name ? (byName.get(key(name)) ?? []) : []
    const pid = owner?.productId ?? sameName.find(id => draft(id).category_id === wantShelf) ?? sameName[0]
    const old = pid ? draft(pid) : undefined
    if (old && unit && unit.unit !== old.unit) { bad('csvUnitChange', get('unit')); continue }
    const counted = old?.unit ?? unit?.unit ?? 'pcs', stock = get('stock') ? parseQty(get('stock'), counted) : null, low = get('low_stock') ? parseQty(get('low_stock'), counted) : null
    if ((get('stock') && stock === null) || (get('low_stock') && low === null)) { bad('csvStock', stock === null && get('stock') ? get('stock') : get('low_stock')); continue }
    const variant = old?.variants.find(v => (owner ? v.id === owner.id : key(v.label) === key(size)))
    if (old && !variant && (!size || old.variants.some(v => !v.label))) { bad('csvSize', name); continue }
    if (owner && old && size && old.variants.some(v => v.id !== owner.id && key(v.label) === key(size))) { bad('csvSize', size); continue }
    const id = variant?.id ?? newId()
    if (seen.has(id)) { bad('csvTwice', name || codes[0]); continue }
    const clash = codes.find(c => (codesSeen.get(c.replace(/^0/, '')) ?? id) !== id)
    if (clash) { bad('csvBarcodeTwice', clash); continue }
    seen.add(id)
    codes.forEach(c => codesSeen.set(c.replace(/^0/, ''), id))

    const p: ProductInput = old ?? { id: newId(), category_id: '', name, name_si: null, name_ta: null, unit: unit?.unit ?? 'pcs', photo_path: null, track_stock: true, on_grid: true, variants: [] }
    if (!old) { drafts.set(p.id, p); byName.set(key(name), [...sameName, p.id]) }
    // An empty cell leaves what is already there.
    if (name) p.name = name
    if (get('name_si')) p.name_si = get('name_si')
    if (get('name_ta')) p.name_ta = get('name_ta')
    if (!old || get('category')) p.category_id = shelf(get('category'))
    const v: VariantInput = variant ?? { id, label: size, price_cents: price, price_qty_milli: unit?.qty ?? usualPriceQty(p.unit), cost_cents: null, low_stock_milli: null, barcodes: [] }
    if (variant) {
      const qty = unit?.qty ?? v.price_qty_milli
      if (v.price_cents !== price || v.price_qty_milli !== qty) plan.prices.push({ name: [p.name, v.label].filter(Boolean).join(' '), from: v.price_cents, to: price })
      v.price_cents = price
      v.price_qty_milli = qty
      if (size) v.label = size
    } else p.variants.push(v)
    if (cost !== null) v.cost_cents = cost
    if (low !== null) v.low_stock_milli = low
    if (stock !== null) { if (levels.has(id)) plan.stockKept += levels.get(id) === stock ? 0 : 1; else plan.counts.push({ variant_id: id, qty_milli: stock }) }
    for (const c of codes) if (!v.barcodes.includes(c) && !(variant && cat.barcode(c)?.id === id)) v.barcodes.push(c)
  }
  for (const [id, d] of drafts) {
    const was = before.get(id)
    if (was === undefined) plan.added++
    else if (was !== JSON.stringify(d)) plan.changed++
    else { if (d.variants.some(v => seen.has(v.id))) plan.same++; continue }
    plan.inputs.push(d)
  }
  return plan
}
