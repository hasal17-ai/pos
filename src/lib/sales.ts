import type { Bill } from './cart'
import { emptyCart } from './cart'
import type { Catalogue } from './catalogue'
import { newId, type PosDb, type SaleItemRow, type SalePaymentRow, type SaleRow } from './db'
import type { Payment } from './payment'
import type { Shop } from './shop'
import { moveStock } from './stock'

/**
 * Saves a finished bill. Everything is one transaction: the bill, its items and payments, the
 * upload queue entry, the stock that leaves the shelf, the next bill number, and clearing the cart. Either all of it is on the
 * device or none of it is, and the same saleId can only be saved once.
 */
export async function completeSale(db: PosDb, shop: Shop, cat: Catalogue, o: {
  saleId: string; bill: Bill; payments: Payment[]; rounding: number; soldAt?: Date
}): Promise<SaleRow> {
  const { bill, saleId } = o
  const total = bill.total + o.rounding
  if (!bill.lines.length || o.payments.reduce((a, p) => a + p.amount, 0) !== total) throw new Error('Payments do not match the bill')

  return db.transaction('rw', [db.sales, db.sale_items, db.sale_payments, db.outbox, db.meta, db.stock_movements, db.stock_levels], async () => {
    const already = await db.sales.get(saleId)
    if (already) return already

    const seq = (((await db.meta.get('bill_seq'))?.value as number | undefined) ?? 0) + 1
    const sale: SaleRow = {
      id: saleId, shop_id: shop.id, device_id: shop.deviceId, session_id: shop.sessionId,
      bill_seq: seq, bill_no: billNo(shop, seq), cashier_id: shop.cashierId, customer_id: null,
      gross_cents: bill.gross, discount_cents: bill.lineDiscounts + bill.billDiscount,
      tax_cents: 0, tax_inclusive: true, rounding_cents: o.rounding, total_cents: total,
      sold_at: (o.soldAt ?? new Date()).toISOString(),
    }
    const items: SaleItemRow[] = bill.lines.map((l, i) => {
      const v = cat.variant(l.variantId)
      return {
        id: newId(), sale_id: saleId, line_no: i + 1, variant_id: l.variantId, name_snapshot: cat.fullName(v, 'en'), unit: v.unit,
        qty_milli: l.qtyMilli, unit_price_cents: l.priceCents, price_qty_milli: l.priceQtyMilli,
        gross_cents: l.gross, line_discount_cents: l.lineDiscount, bill_discount_cents: l.billDiscount, net_cents: l.net,
        tax_rate_bp: 0, tax_cents: 0,
      }
    })
    const payments: SalePaymentRow[] = o.payments.map(p => ({
      id: p.id, sale_id: saleId, method: p.method, amount_cents: p.amount, tendered_cents: p.tendered, reference: p.reference,
    }))
    await db.sales.add(sale)
    await db.sale_items.bulkAdd(items)
    await db.sale_payments.bulkAdd(payments)
    await moveStock(db, shop, items.filter(i => cat.variant(i.variant_id).tracked).map(i => ({ variant_id: i.variant_id, reason: 'sale', qty_milli: -i.qty_milli, sale_item_id: i.id })), sale.sold_at)
    await db.outbox.add({ kind: 'record_sale', ref_id: saleId, created_at: sale.sold_at })
    await db.meta.bulkPut([{ key: 'bill_seq', value: seq }, { key: 'cart', value: emptyCart }])
    return sale
  })
}

export const billNo = (shop: Shop, seq: number) => `${shop.deviceCode}-${String(seq).padStart(6, '0')}`
