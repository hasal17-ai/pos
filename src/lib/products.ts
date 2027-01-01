import type { Catalogue, Product } from './catalogue'
import { newId, type AuditRow, type BarcodeRow, type CategoryRow, type CostRow, type PhotoRow, type PosDb, type ProductRow, type VariantRow } from './db'
import { parseFixed, type Unit } from './money'
import type { Cart } from './cart'
import type { Shop } from './shop'
import { countStock, stockTables, type Count } from './stock'

/** A whole product as the owner wants it. Saving replaces what was there; anything left out is hidden, not deleted. */
export interface VariantInput { id: string; label: string; price_cents: number; price_qty_milli: number; low_stock_milli: number | null; cost_cents: number | null; barcodes: string[] }
export interface ProductInput {
  id: string; category_id: string; name: string; name_si: string | null; name_ta: string | null
  unit: Unit; photo_path: string | null; track_stock: boolean; on_grid: boolean; variants: VariantInput[]
}

export const MAX_PRICE = 999_999_999
/** The quantity a price normally covers: one piece, kilo or litre, but 100 grams. */
export const usualPriceQty = (unit: Unit) => (unit === 'g' || unit === 'ml' ? 100_000 : 1000)
/** Money as people type it: "Rs. 1,250.50", "1250". Null if it is not an amount. */
export const parseMoney = (s: string) => parseFixed(s.replace(/^\s*rs\.?/i, '').replace(/[,\s]/g, ''), 2)
/** Printable characters only, and not a number a spreadsheet has shortened to 4.79E+12. */
export const goodBarcode = (s: string) => /^[\x21-\x7e]{3,64}$/.test(s) && !/^\d+(\.\d+)?e\+?\d+$/i.test(s)

export class BarcodeTaken extends Error { constructor(public code: string) { super(`Barcode ${code} is in use`) } }

export function inputOf(p: Product, cat: Catalogue, costs: Map<string, number>): ProductInput {
  const { id, category_id, name, name_si, name_ta, unit, photo_path, track_stock, on_grid } = p.row
  return {
    id, category_id, name, name_si, name_ta, unit, photo_path, track_stock, on_grid,
    variants: p.variants.map(v => ({ id: v.id, label: v.label, price_cents: v.priceCents, price_qty_milli: v.priceQtyMilli, low_stock_milli: v.lowMilli, cost_cents: costs.get(v.id) ?? null, barcodes: cat.barcodesOf(v.id) })),
  }
}

export const loadCosts = async (db: PosDb) => new Map((await db.costs.toArray()).map(c => [c.variant_id, c.cost_cents]))

/** Saves one product or a whole import, all or nothing, and notes every price and cost change. */
export async function saveProducts(db: PosDb, shop: Shop, inputs: ProductInput[], more: { categories?: CategoryRow[]; photo?: PhotoRow; counts?: Count[] } = {}): Promise<void> {
  const now = new Date().toISOString()
  await db.transaction('rw', [db.categories, db.products, db.variants, db.barcodes, db.costs, db.photos, ...stockTables(db)], async () => {
    const [ps, vs, bs, cs] = await Promise.all([db.products.toArray(), db.variants.toArray(), db.barcodes.toArray(), db.costs.toArray()])
    const products = new Map(ps.map(p => [p.id, p])), variants = new Map(vs.map(v => [v.id, v])), barcodes = new Map(bs.map(b => [b.barcode, b])), costs = new Map(cs.map(c => [c.variant_id, c]))
    const ofProduct = new Map<string, VariantRow[]>(), ofVariant = new Map<string, BarcodeRow[]>()
    for (const v of vs) ofProduct.set(v.product_id, [...(ofProduct.get(v.product_id) ?? []), v])
    for (const b of bs) ofVariant.set(b.variant_id, [...(ofVariant.get(b.variant_id) ?? []), b])
    const putP: ProductRow[] = [], putV = new Map<string, VariantRow>(), putB = new Map<string, BarcodeRow>(), putC: CostRow[] = [], dropC: string[] = [], dropPhoto: string[] = [], audit: Omit<AuditRow, 'seq'>[] = []
    const note = (action: AuditRow['action'], entity: AuditRow['entity'], entity_id: string, before: unknown, after: unknown) => audit.push({ action, entity, entity_id, before, after, actor_id: shop.cashierId, at: now })
    let sort = ps.reduce((a, p) => Math.max(a, p.sort), 0)

    for (const i of inputs) {
      const old = products.get(i.id), { variants: list, ...fields } = i
      putP.push({ ...fields, sort: old?.sort ?? ++sort, archived_at: old?.archived_at ?? null, updated_at: now })
      if (old?.photo_path?.startsWith('local:') && old.photo_path !== i.photo_path) dropPhoto.push(old.photo_path.slice(6))
      const keep = new Set(list.map(v => v.id))
      for (const v of ofProduct.get(i.id) ?? []) if (!keep.has(v.id) && !v.archived_at) putV.set(v.id, { ...v, archived_at: now, updated_at: now })
      for (const [n, v] of list.entries()) {
        const was = variants.get(v.id)
        putV.set(v.id, { id: v.id, product_id: i.id, label: v.label, price_cents: v.price_cents, price_qty_milli: v.price_qty_milli, low_stock_milli: v.low_stock_milli, sort: n, archived_at: null, updated_at: now })
        if (was && (was.price_cents !== v.price_cents || was.price_qty_milli !== v.price_qty_milli))
          note('price_change', 'product_variants', v.id, { price_cents: was.price_cents, price_qty_milli: was.price_qty_milli }, { price_cents: v.price_cents, price_qty_milli: v.price_qty_milli })
        const cost = costs.get(v.id)?.cost_cents ?? null
        if (cost !== v.cost_cents) {
          if (v.cost_cents === null) dropC.push(v.id)
          else putC.push({ variant_id: v.id, cost_cents: v.cost_cents, updated_at: now })
          if (was) note('cost_change', 'variant_costs', v.id, { cost_cents: cost }, { cost_cents: v.cost_cents })
        }
      }
      // Let go of barcodes first, so one can move from one size to another in the same save.
      for (const v of ofProduct.get(i.id) ?? []) {
        const wanted = new Set(list.find(x => x.id === v.id)?.barcodes)
        for (const b of ofVariant.get(v.id) ?? []) if (!b.archived_at && !wanted.has(b.barcode)) putB.set(b.barcode, { ...b, archived_at: now, updated_at: now })
      }
    }
    for (const v of inputs.flatMap(i => i.variants)) for (const code of v.barcodes) {
      const b = putB.get(code) ?? barcodes.get(code)
      if (b && !b.archived_at && b.variant_id !== v.id) {
        const owner = putV.get(b.variant_id) ?? variants.get(b.variant_id)
        if (owner && !owner.archived_at && !products.get(owner.product_id)?.archived_at) throw new BarcodeTaken(code)
      }
      if (!b || b.archived_at || b.variant_id !== v.id) putB.set(code, { barcode: code, variant_id: v.id, archived_at: null, updated_at: now })
    }
    await Promise.all([
      db.categories.bulkPut(more.categories ?? []), db.products.bulkPut(putP), db.variants.bulkPut([...putV.values()]), db.barcodes.bulkPut([...putB.values()]),
      db.costs.bulkPut(putC), db.costs.bulkDelete(dropC), db.photos.bulkDelete(dropPhoto), db.audit.bulkAdd(audit as AuditRow[]),
    ])
    if (more.photo) await db.photos.put(more.photo)
    // Sales were not followed while counting was off, so the old number cannot be trusted.
    const again = inputs.filter(i => i.track_stock && products.get(i.id)?.track_stock === false).flatMap(i => i.variants.map(v => v.id))
    if (again.length) await db.stock_levels.where('variant_id').anyOf(again).modify({ counted_at: null })
    if (more.counts?.length) await countStock(db, shop, more.counts)
  })
}

export const hideProducts = (db: PosDb, ids: string[], hide: boolean) => {
  const now = new Date().toISOString()
  return db.products.where('id').anyOf(ids).modify({ archived_at: hide ? now : null, updated_at: now })
}

export const newCategory = (name: string, sort: number, name_si: string | null = null, name_ta: string | null = null): CategoryRow =>
  ({ id: newId(), name, name_si, name_ta, sort, archived_at: null, updated_at: new Date().toISOString() })

/** A kilo cannot become a piece once it is on a bill or in stock: those numbers would stop making sense. */
export async function unitInUse(db: PosDb, variantIds: string[]): Promise<boolean> {
  if (!variantIds.length) return false
  if (await db.sale_items.where('variant_id').anyOf(variantIds).count()) return true
  if ((await db.stock_levels.bulkGet(variantIds)).some(l => l?.counted_at)) return true
  const carts = [(await db.meta.get('cart'))?.value as Cart | undefined, ...(await db.held.toArray()).map(h => h.cart)]
  return carts.some(c => c?.lines.some(l => variantIds.includes(l.variantId)))
}

export interface PriceChange { variantId: string; from: number; to: number; at: string }
export async function priceHistory(db: PosDb, variantIds: string[]): Promise<PriceChange[]> {
  const rows = await db.audit.where('entity_id').anyOf(variantIds).toArray()
  return rows.filter(r => r.action === 'price_change').sort((a, b) => b.seq - a.seq).slice(0, 5)
    .map(r => ({ variantId: r.entity_id, from: (r.before as { price_cents: number }).price_cents, to: (r.after as { price_cents: number }).price_cents, at: r.at }))
}
