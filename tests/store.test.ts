import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { addLine, addPiece, computeBill, emptyCart } from '../src/lib/cart'
import { loadCatalogue, type Catalogue } from '../src/lib/catalogue'
import { PosDb } from '../src/lib/db'
import { strings } from '../src/lib/i18n'
import { take } from '../src/lib/payment'
import { completeSale } from '../src/lib/sales'
import { loadShop, type Shop } from '../src/lib/shop'
import { seedSamples } from '../src/data/samples'

let db: PosDb, shop: Shop, cat: Catalogue, n = 0
beforeEach(async () => {
  db = new PosDb(`test-${n++}`)
  await seedSamples(db)
  shop = await loadShop(db)
  cat = await loadCatalogue(db)
})
const find = (q: string) => cat.search(q)[0]!.variants[0]!
const sell = (saleId: string) => {
  const bill = computeBill(addLine(addPiece(emptyCart, find('egg'), 'a'), find('dhal'), 375, 'b'), 1000)
  const paid = take(bill.total, [], 'cash', 50000, 100, crypto.randomUUID())!
  return completeSale(db, shop, cat, { saleId, bill, payments: paid.payments, rounding: paid.rounding })
}

describe('catalogue', () => {
  it('has 20 products and seeds only once', async () => {
    await seedSamples(db)
    expect(await db.products.count()).toBe(20)
  })
  it('has valid EAN-13 check digits', async () => {
    for (const { barcode } of await db.barcodes.toArray()) {
      const d = [...barcode].map(Number), sum = d.slice(0, 12).reduce((a, x, i) => a + x * (i % 2 ? 3 : 1), 0)
      expect((10 - (sum % 10)) % 10, barcode).toBe(d[12])
    }
  })
  it('finds products in any language, and by barcode', () => {
    expect(cat.search('dhal')[0]!.row.name).toBe('Red dhal')
    expect(cat.search('පරිප්පු')[0]!.row.name).toBe('Red dhal')
    expect(cat.search('பருப்பு')[0]!.row.name).toBe('Red dhal')
    expect(cat.search('milk 400')[0]!.row.name).toBe('Milk powder')
    expect(cat.search('zzz')).toEqual([])
    expect(cat.fullName(cat.barcode('2000000000053')!, 'en')).toBe('Milk powder 1 kg')
    expect(cat.barcode('999')).toBeUndefined()
  })
})

describe('saving a sale', () => {
  it('numbers bills in order and queues each one', async () => {
    expect((await sell('s1')).bill_no).toBe('A-000001')
    expect((await sell('s2')).bill_no).toBe('A-000002')
    expect((await db.outbox.toArray()).map(o => o.ref_id)).toEqual(['s1', 's2'])
  })
  it('saves the same sale once, even when asked twice at the same time', async () => {
    await Promise.all([sell('s1'), sell('s1')])
    expect(await db.sales.count()).toBe(1)
    expect(await db.sale_items.count()).toBe(2)
    expect(await db.outbox.count()).toBe(1)
  })
  it('leaves nothing behind when saving fails half way', async () => {
    db.outbox.hook('creating', () => { throw new Error('disk full') })
    await expect(sell('s1')).rejects.toThrow()
    expect([await db.sales.count(), await db.sale_items.count(), await db.sale_payments.count()]).toEqual([0, 0, 0])
    expect(await db.meta.get('bill_seq')).toBeUndefined()
  })
  it('refuses payments that do not match the bill', async () => {
    const bill = computeBill(addPiece(emptyCart, find('egg'), 'a'), 1000)
    await expect(completeSale(db, shop, cat, { saleId: 'x', bill, payments: [], rounding: 0 })).rejects.toThrow()
  })
})

describe('translations', () => {
  it('keep every placeholder in every language', () => {
    const marks = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort()
    for (const key of Object.keys(strings.en) as (keyof typeof strings.en)[])
      for (const lang of ['si', 'ta'] as const) {
        expect(strings[lang][key], `${lang}.${key}`).toBeTruthy()
        expect(marks(strings[lang][key]), `${lang}.${key}`).toEqual(marks(strings.en[key]))
      }
  })
})
