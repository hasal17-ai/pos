import { allocate, lineGross, percentOf } from './money'

export type Discount = { kind: 'percent'; bp: number } | { kind: 'amount'; cents: number }

export interface CartLine {
  id: string
  variantId: string
  qtyMilli: number
  /** Price when the item was added, so a held bill keeps the price the customer was told. */
  priceCents: number
  priceQtyMilli: number
  discount: Discount | null
}

export interface Cart { lines: CartLine[]; discount: Discount | null }

export const emptyCart: Cart = { lines: [], discount: null }

export interface BillLine extends CartLine { gross: number; lineDiscount: number; billDiscount: number; net: number }
export interface Bill { lines: BillLine[]; gross: number; lineDiscounts: number; billDiscount: number; total: number }

const limitOf = (cents: number, limitBp: number) => Math.floor((cents * limitBp) / 10000)

export function discountCents(d: Discount | null, base: number, max: number): number {
  if (!d) return 0
  return Math.max(0, Math.min(d.kind === 'percent' ? percentOf(base, d.bp) : d.cents, max, base))
}

/** The one place a bill is calculated. Screen, receipt and saved sale all use it. */
export function computeBill(cart: Cart, limitBp: number): Bill {
  const base = cart.lines.map(l => {
    const gross = lineGross(l.priceCents, l.qtyMilli, l.priceQtyMilli)
    return { ...l, gross, lineDiscount: discountCents(l.discount, gross, limitOf(gross, limitBp)) }
  })
  const gross = base.reduce((a, l) => a + l.gross, 0)
  const lineDiscounts = base.reduce((a, l) => a + l.lineDiscount, 0)
  const billDiscount = discountCents(cart.discount, gross - lineDiscounts, maxBillDiscount(gross, lineDiscounts, limitBp))
  const shares = allocate(billDiscount, base.map(l => l.gross - l.lineDiscount))
  const lines = base.map((l, i) => ({ ...l, billDiscount: shares[i]!, net: l.gross - l.lineDiscount - shares[i]! }))
  return { lines, gross, lineDiscounts, billDiscount, total: gross - lineDiscounts - billDiscount }
}

/** Item and bill discounts share one limit, so stacking them cannot get round it. */
export function maxBillDiscount(gross: number, lineDiscounts: number, limitBp: number): number {
  return Math.max(0, limitOf(gross, limitBp) - lineDiscounts)
}
export const maxLineDiscount = limitOf

export const MAX_QTY_MILLI = 9_999_000

export function addPiece(cart: Cart, v: { id: string; priceCents: number; priceQtyMilli: number }, newId: string): Cart {
  const same = cart.lines.find(l => l.variantId === v.id && l.priceCents === v.priceCents)
  if (same) return setLine(cart, same.id, { qtyMilli: Math.min(same.qtyMilli + 1000, MAX_QTY_MILLI) })
  return addLine(cart, v, 1000, newId)
}

/** Weighed goods always get their own line: two bags were weighed, so two bags are listed. */
export function addLine(cart: Cart, v: { id: string; priceCents: number; priceQtyMilli: number }, qtyMilli: number, newId: string): Cart {
  const line: CartLine = { id: newId, variantId: v.id, qtyMilli, priceCents: v.priceCents, priceQtyMilli: v.priceQtyMilli, discount: null }
  return { ...cart, lines: [...cart.lines, line] }
}

export function setLine(cart: Cart, id: string, patch: Partial<CartLine>): Cart {
  return { ...cart, lines: cart.lines.map(l => (l.id === id ? { ...l, ...patch } : l)) }
}

export function removeLine(cart: Cart, id: string): Cart {
  const lines = cart.lines.filter(l => l.id !== id)
  return lines.length ? { ...cart, lines } : emptyCart
}
