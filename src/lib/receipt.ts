import type { Catalogue } from './catalogue'
import type { PosDb, SaleItemRow, SalePaymentRow, SaleRow } from './db'
import { translator, type Lang } from './i18n'
import { amount, perText, qtyText } from './money'
import type { Shop } from './shop'

export interface SaleData { sale: SaleRow; items: SaleItemRow[]; payments: SalePaymentRow[] }

/** One description of the receipt. The printer, the print dialog, the picture and the preview all draw this. */
export type Row =
  | { kind: 'text'; text: string; size: 'small' | 'body' | 'title'; bold?: boolean; align?: 'center' }
  | { kind: 'pair'; left: string; right: string; size: 'small' | 'body' | 'total'; bold?: boolean }
  | { kind: 'rule' }
  | { kind: 'gap' }

export async function loadSale(db: PosDb, saleId: string): Promise<SaleData> {
  const [sale, items, payments] = await Promise.all([
    db.sales.get(saleId), db.sale_items.where({ sale_id: saleId }).sortBy('line_no'), db.sale_payments.where({ sale_id: saleId }).toArray(),
  ])
  if (!sale) throw new Error(`No sale ${saleId}`)
  return { sale, items, payments }
}

const clock = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Colombo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
export const when = (iso: string) => clock.format(new Date(iso)).replace(',', '')

export const receiptLang = (shop: Shop, ui: Lang): Lang => (shop.receiptLang === 'same' ? ui : shop.receiptLang)

function facts(d: SaleData, cat: Catalogue, lang: Lang) {
  const t = translator(lang)
  const cash = d.payments.find(p => p.method === 'cash')
  const order = { card: 0, qr: 1, cash: 2 }
  return {
    t,
    lines: d.items.map(i => ({
      name: cat.has(i.variant_id) && lang !== 'en' ? cat.fullName(cat.variant(i.variant_id), lang) : i.name_snapshot,
      qty: `${qtyText(i.qty_milli, i.unit)} × ${amount(i.unit_price_cents)}${perText(i.unit, i.price_qty_milli)}`,
      gross: i.gross_cents, off: i.line_discount_cents,
    })),
    billOff: d.items.reduce((a, i) => a + i.bill_discount_cents, 0),
    // Cash shows what was handed over, so the change below it makes sense.
    paid: [...d.payments].sort((a, b) => order[a.method] - order[b.method]).map(p => ({
      label: t(p.method) + (p.reference ? ` (${p.reference})` : ''), cents: p.tendered_cents ?? p.amount_cents,
    })),
    change: cash ? (cash.tendered_cents ?? cash.amount_cents) - cash.amount_cents : 0,
  }
}

export function receiptRows(d: SaleData, shop: Shop, cat: Catalogue, lang: Lang): Row[] {
  const { t, lines, billOff, paid, change } = facts(d, cat, lang)
  const s = d.sale
  const rows: Row[] = [{ kind: 'text', text: shop.name || t('practice'), size: 'title', bold: true, align: 'center' }]
  for (const line of shop.address.split('\n').map(x => x.trim()).filter(Boolean)) rows.push({ kind: 'text', text: line, size: 'small', align: 'center' })
  if (shop.phone) rows.push({ kind: 'text', text: shop.phone, size: 'small', align: 'center' })
  rows.push({ kind: 'rule' }, { kind: 'pair', left: `${t('bill')} ${s.bill_no}`, right: when(s.sold_at), size: 'small' }, { kind: 'rule' })
  for (const l of lines) {
    rows.push({ kind: 'text', text: l.name, size: 'body', bold: true }, { kind: 'pair', left: l.qty, right: amount(l.gross), size: 'body' })
    if (l.off) rows.push({ kind: 'pair', left: t('discount'), right: `-${amount(l.off)}`, size: 'small' })
  }
  rows.push({ kind: 'rule' })
  const net = s.gross_cents - s.discount_cents + billOff
  if (billOff || s.rounding_cents) rows.push({ kind: 'pair', left: t('subtotalShort'), right: amount(net), size: 'body' })
  if (billOff) rows.push({ kind: 'pair', left: t('discount'), right: `-${amount(billOff)}`, size: 'body' })
  if (s.rounding_cents) rows.push({ kind: 'pair', left: t('roundingShort'), right: amount(s.rounding_cents), size: 'body' })
  rows.push({ kind: 'pair', left: t('total'), right: `Rs. ${amount(s.total_cents)}`, size: 'total', bold: true })
  for (const p of paid) rows.push({ kind: 'pair', left: p.label, right: amount(p.cents), size: 'body' })
  if (change) rows.push({ kind: 'pair', left: t('change'), right: amount(change), size: 'body', bold: true })
  rows.push({ kind: 'rule' })
  for (const line of (shop.footer || t('thankYou')).split('\n').map(x => x.trim()).filter(Boolean)) rows.push({ kind: 'text', text: line, size: 'body', align: 'center' })
  if (shop.practice) rows.push({ kind: 'gap' }, { kind: 'text', text: t('practiceBill'), size: 'small', align: 'center' })
  return rows
}

/** The same bill as a short message. Asterisks are WhatsApp's bold. */
export function receiptText(d: SaleData, shop: Shop, cat: Catalogue, lang: Lang): string {
  const { t, lines, billOff, paid, change } = facts(d, cat, lang)
  const bold = (s: string) => `*${s.replaceAll('*', '')}*`
  const s = d.sale
  return [
    bold(shop.name || t('practice')), `${t('bill')} ${s.bill_no}, ${when(s.sold_at)}`, '',
    ...lines.flatMap(l => [`${l.name}: ${l.qty} = ${amount(l.gross)}`, ...(l.off ? [`  ${t('discount')} -${amount(l.off)}`] : [])]), '',
    ...(billOff ? [`${t('discount')}: -${amount(billOff)}`] : []),
    ...(s.rounding_cents ? [`${t('roundingShort')}: ${amount(s.rounding_cents)}`] : []),
    bold(`${t('total')}: Rs. ${amount(s.total_cents)}`),
    ...paid.map(p => `${p.label}: ${amount(p.cents)}`),
    ...(change ? [`${t('change')}: ${amount(change)}`] : []), '',
    shop.footer || t('thankYou'), ...(shop.practice ? [t('practiceBill')] : []),
  ].join('\n')
}

/** "077 123 4567" -> "94771234567". Null if it cannot be a phone number. */
export function whatsappNumber(typed: string): string | null {
  const plus = typed.trim().startsWith('+') || typed.trim().startsWith('00')
  if (/[^\d\s()+.-]/.test(typed)) return null
  let d = typed.replace(/\D/g, '')
  if (typed.trim().startsWith('00')) d = d.slice(2)
  if (plus && !d.startsWith('94')) return d.length >= 8 && d.length <= 15 ? d : null
  if (d.startsWith('94')) d = d.slice(2)
  if (d.startsWith('0')) d = d.slice(1)
  return /^[1-9]\d{8}$/.test(d) ? `94${d}` : null
}

export const whatsappLink = (number: string | null, text: string) => `https://wa.me/${number ?? ''}?text=${encodeURIComponent(text)}`

/** An invented bill for the test print: a weight, a discount, rounding and change, so every kind of row appears. */
export function sampleSale(cat: Catalogue): SaleData {
  const pick = (q: string) => cat.search(q)[0]?.variants[0]
  const rows = [['dhal', 375, 29500, 11063], ['coconut milk', 1000, 62000, 62000], ['egg', 10000, 3800, 38000]] as const
  const items = rows.map(([q, qty, price, gross], i): SaleItemRow => {
    const v = pick(q)
    return {
      id: String(i), sale_id: 'test', line_no: i + 1, variant_id: v?.id ?? '', name_snapshot: v ? cat.fullName(v, 'en') : q, unit: i ? 'pcs' : 'kg', qty_milli: qty,
      unit_price_cents: price, price_qty_milli: 1000, gross_cents: gross, line_discount_cents: i === 2 ? 1900 : 0, bill_discount_cents: 0, net_cents: gross, tax_rate_bp: 0, tax_cents: 0,
    }
  })
  const sale = { id: 'test', bill_no: 'TEST', gross_cents: 111063, discount_cents: 1900, rounding_cents: 37, total_cents: 109200, sold_at: new Date().toISOString() } as SaleRow
  return { sale, items, payments: [{ id: 'p', sale_id: 'test', method: 'cash', amount_cents: 109200, tendered_cents: 200000, reference: '' }] }
}
