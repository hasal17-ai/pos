import Dexie, { type EntityTable, type Table } from 'dexie'
import type { Cart } from './cart'
import type { Unit } from './money'
import type { Method } from './payment'

/* Rows use the server's column names, so syncing is a straight copy. */

interface Names { name: string; name_si: string | null; name_ta: string | null }
export interface CategoryRow extends Names { id: string; sort: number }
export interface ProductRow extends Names { id: string; category_id: string; unit: Unit; photo_path: string | null; on_grid: boolean; sort: number }
export interface VariantRow { id: string; product_id: string; label: string; price_cents: number; price_qty_milli: number; sort: number }
export interface BarcodeRow { barcode: string; variant_id: string }

export interface SaleRow {
  id: string; shop_id: string; device_id: string; session_id: string; bill_seq: number; bill_no: string
  cashier_id: string; customer_id: string | null
  gross_cents: number; discount_cents: number; tax_cents: number; tax_inclusive: boolean; rounding_cents: number; total_cents: number
  sold_at: string
}
export interface SaleItemRow {
  id: string; sale_id: string; line_no: number; variant_id: string; name_snapshot: string; unit: Unit
  qty_milli: number; unit_price_cents: number; price_qty_milli: number
  gross_cents: number; line_discount_cents: number; bill_discount_cents: number; net_cents: number; tax_rate_bp: number; tax_cents: number
}
export interface SalePaymentRow { id: string; sale_id: string; method: Method; amount_cents: number; tendered_cents: number | null; reference: string }
export interface OutboxRow { seq: number; kind: 'record_sale'; ref_id: string; created_at: string }
export interface HeldBill { id: string; cart: Cart; held_at: string }
export interface Meta { key: string; value: unknown }

export class PosDb extends Dexie {
  categories!: EntityTable<CategoryRow, 'id'>
  products!: EntityTable<ProductRow, 'id'>
  variants!: EntityTable<VariantRow, 'id'>
  barcodes!: EntityTable<BarcodeRow, 'barcode'>
  sales!: EntityTable<SaleRow, 'id'>
  sale_items!: EntityTable<SaleItemRow, 'id'>
  sale_payments!: EntityTable<SalePaymentRow, 'id'>
  outbox!: EntityTable<OutboxRow, 'seq'>
  held!: EntityTable<HeldBill, 'id'>
  meta!: Table<Meta, string>

  constructor(name = 'corner-shop-pos') {
    super(name)
    this.version(1).stores({
      categories: 'id', products: 'id', variants: 'id, product_id', barcodes: 'barcode, variant_id',
      sales: 'id, &[device_id+bill_seq], sold_at', sale_items: 'id, sale_id', sale_payments: 'id, sale_id',
      outbox: '++seq', held: 'id, held_at', meta: 'key',
    })
  }
}

export const db = new PosDb()
export const newId = () => crypto.randomUUID()
