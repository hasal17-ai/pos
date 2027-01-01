import type { BarcodeRow, CategoryRow, PosDb, ProductRow, VariantRow } from './db'
import type { Unit } from './money'
import type { Lang } from './i18n'

export interface Variant { id: string; productId: string; label: string; priceCents: number; priceQtyMilli: number; unit: Unit; lowMilli: number | null; tracked: boolean }
export interface Product { row: ProductRow; variants: Variant[] }
export interface Shelf { row: CategoryRow; products: Product[] }

/** The whole catalogue in memory: a corner shop's few thousand items filter instantly, online or off. */
export class Catalogue {
  private byVariant = new Map<string, Variant>()
  private byProduct = new Map<string, Product>()
  private byBarcode = new Map<string, string>()
  private index: { product: Product; text: string }[] = []
  private codes = new Map<string, string[]>()
  shelves: Shelf[] = []
  categories: CategoryRow[]
  /** On sale, and put away. Hidden products stay known so that old and held bills still read correctly. */
  active: Product[]
  hidden: Product[]

  constructor(cats: CategoryRow[], products: ProductRow[], variants: VariantRow[], barcodes: BarcodeRow[]) {
    const bySort = (a: { sort: number }, b: { sort: number }) => a.sort - b.sort
    for (const row of [...products].sort(bySort)) this.byProduct.set(row.id, { row, variants: [] })
    for (const v of [...variants].sort(bySort)) {
      const p = this.byProduct.get(v.product_id)
      if (!p) continue
      const out: Variant = { id: v.id, productId: v.product_id, label: v.label, priceCents: v.price_cents, priceQtyMilli: v.price_qty_milli, unit: p.row.unit, lowMilli: v.low_stock_milli, tracked: p.row.track_stock }
      if (!v.archived_at) p.variants.push(out)
      this.byVariant.set(v.id, out)
    }
    const all = [...this.byProduct.values()].filter(p => p.variants.length && !p.row.archived_at)
    this.active = all
    this.hidden = [...this.byProduct.values()].filter(p => p.row.archived_at)
    const onSale = new Set(all.flatMap(p => p.variants.map(v => v.id)))
    for (const b of barcodes) {
      if (b.archived_at) continue
      this.codes.set(b.variant_id, [...(this.codes.get(b.variant_id) ?? []), b.barcode])
      if (onSale.has(b.variant_id)) this.byBarcode.set(b.barcode, b.variant_id)
    }
    this.categories = cats.filter(c => !c.archived_at).sort(bySort)
    this.shelves = this.categories.map(row => ({ row, products: all.filter(p => p.row.category_id === row.id && p.row.on_grid) })).filter(s => s.products.length)
    this.index = all.map(product => ({ product, text: [product.row.name, product.row.name_si, product.row.name_ta, ...product.variants.map(v => v.label)].join(' ').toLowerCase() }))
  }

  variant(id: string): Variant {
    const v = this.byVariant.get(id)
    if (!v) throw new Error(`Unknown variant ${id}`)
    return v
  }
  has(id: string) { return this.byVariant.has(id) }
  product(id: string): Product { return this.byProduct.get(id)! }
  name(p: Product, lang: Lang) { return (lang === 'si' && p.row.name_si) || (lang === 'ta' && p.row.name_ta) || p.row.name }
  fullName(v: Variant, lang: Lang) { return [this.name(this.product(v.productId), lang), v.label].filter(Boolean).join(' ') }

  barcodesOf(variantId: string): string[] { return this.codes.get(variantId) ?? [] }

  barcode(code: string): Variant | undefined {
    // Some scanners drop or add the leading zero between UPC-A and EAN-13.
    const id = this.byBarcode.get(code) ?? this.byBarcode.get(`0${code}`) ?? (code.startsWith('0') ? this.byBarcode.get(code.slice(1)) : undefined)
    return id ? this.byVariant.get(id) : undefined
  }

  /** Every word must match, in any language. Names that start with the text come first. */
  search(text: string): Product[] {
    const words = text.trim().toLowerCase().split(/\s+/).filter(Boolean)
    if (!words.length) return []
    const starts = (t: string) => (t.split(' ').some(w => w.startsWith(words[0]!)) ? 0 : 1)
    return this.index.filter(i => words.every(w => i.text.includes(w))).sort((a, b) => starts(a.text) - starts(b.text)).map(i => i.product)
  }
}

export async function loadCatalogue(db: PosDb): Promise<Catalogue> {
  const [c, p, v, b] = await Promise.all([db.categories.toArray(), db.products.toArray(), db.variants.toArray(), db.barcodes.toArray()])
  return new Catalogue(c, p, v, b)
}
