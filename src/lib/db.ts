import Dexie, { type EntityTable, type Table } from 'dexie'
import type { Cart } from './cart'
import type { Unit } from './money'
import type { Method } from './payment'
import type { StockReason } from './stock'

/* Rows use the server's column names, so syncing is a straight copy. */

interface Names { name: string; name_si: string | null; name_ta: string | null }
/** Nothing in the catalogue is deleted, only hidden: old bills still point at it. */
interface Kept { archived_at: string | null; updated_at: string }
export interface CategoryRow extends Names, Kept { id: string; sort: number }
export interface ProductRow extends Names, Kept { id: string; category_id: string; unit: Unit; photo_path: string | null; track_stock: boolean; on_grid: boolean; sort: number }
export interface VariantRow extends Kept { id: string; product_id: string; label: string; price_cents: number; price_qty_milli: number; low_stock_milli: number | null; sort: number }
export interface BarcodeRow extends Kept { barcode: string; variant_id: string }
/** What the shop paid, on the same quantity as the price. Owner only, so it is never part of the catalogue the counter loads. */
export interface CostRow { variant_id: string; cost_cents: number; updated_at: string }
export interface PhotoRow { id: string; blob: Blob }
export interface AuditRow { seq: number; action: 'price_change' | 'cost_change' | 'stock_edit'; entity: 'product_variants' | 'variant_costs' | 'stock_movements'; entity_id: string; before: unknown; after: unknown; actor_id: string; at: string }
/** Every change to stock, never edited afterwards. + in, - out. */
export interface StockMove { id: string; variant_id: string; reason: StockReason; qty_milli: number; note: string; sale_item_id: string | null; refund_id: string | null; created_by: string; occurred_at: string }
/** The running total. Until `counted_at` is set the number means nothing: nobody has said what was on the shelf. */
export interface StockLevel { variant_id: string; on_hand_milli: number; counted_at: string | null; updated_at: string }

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
  costs!: EntityTable<CostRow, 'variant_id'>
  photos!: EntityTable<PhotoRow, 'id'>
  audit!: EntityTable<AuditRow, 'seq'>
  stock_movements!: EntityTable<StockMove, 'id'>
  stock_levels!: EntityTable<StockLevel, 'variant_id'>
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
    this.version(2).stores({ sale_items: 'id, sale_id, variant_id', costs: 'variant_id', photos: 'id', audit: '++seq, entity_id' }).upgrade(async tx => {
      const updated_at = new Date().toISOString()
      for (const t of ['categories', 'products', 'variants', 'barcodes']) await tx.table(t).toCollection().modify({ archived_at: null, updated_at })
    })
    this.version(3).stores({ stock_movements: 'id, [variant_id+occurred_at]', stock_levels: 'variant_id' }).upgrade(async tx => {
      await tx.table('products').toCollection().modify({ track_stock: true })
      await tx.table('variants').toCollection().modify({ low_stock_milli: null })
    })
  }
}

export const db = new PosDb()
export const newId = () => crypto.randomUUID()
