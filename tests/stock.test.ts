import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { beforeEach, describe, expect, it } from 'vitest'
import { seedSamples } from '../src/data/samples'
import { addLine, computeBill, emptyCart } from '../src/lib/cart'
import { loadCatalogue, type Catalogue } from '../src/lib/catalogue'
import { exportStockCsv, parseCsv, planImport } from '../src/lib/csv'
import { PosDb } from '../src/lib/db'
import { inputOf, loadCosts, saveProducts } from '../src/lib/products'
import { completeSale } from '../src/lib/sales'
import { loadShop, type Shop } from '../src/lib/shop'
import { countStock, history, isLow, loadLevels, NotEnough, parseQty, receiveStock, stockText, stockValue, takeOut } from '../src/lib/stock'

let db: PosDb, shop: Shop, cat: Catalogue, n = 0
beforeEach(async () => {
  db = new PosDb(`stock-${n++}`)
  await seedSamples(db)
  shop = await loadShop(db)
  cat = await loadCatalogue(db)
})
const find = (q: string) => cat.search(q)[0]!.variants[0]!
const sell = (saleId: string, ...lines: [string, number][]) => {
  const bill = computeBill(lines.reduce((c, [q, qty], i) => addLine(c, find(q), qty, `l${i}`), emptyCart), 1000)
  return completeSale(db, shop, cat, { saleId, bill, rounding: 0, payments: [{ id: crypto.randomUUID(), method: 'card', amount: bill.total, tendered: null, reference: '' }] })
}
const on = async (q: string) => (await loadLevels(db)).get(find(q).id)
/** The running total must always equal the sum of its movements. */
const agrees = async () => {
  const sum = new Map<string, number>()
  for (const m of await db.stock_movements.toArray()) sum.set(m.variant_id, (sum.get(m.variant_id) ?? 0) + m.qty_milli)
  for (const l of await db.stock_levels.toArray()) expect(l.on_hand_milli).toBe(sum.get(l.variant_id) ?? 0)
}

describe('stock', () => {
  it('goes down with each sale, by weight too, and only once per bill', async () => {
    await countStock(db, shop, [{ variant_id: find('egg').id, qty_milli: 30000 }, { variant_id: find('dhal').id, qty_milli: 10000 }])
    await sell('a', ['egg', 6000], ['dhal', 375], ['dhal', 250])
    await sell('a', ['egg', 6000], ['dhal', 375], ['dhal', 250])
    expect([await on('egg'), await on('dhal')]).toEqual([24000, 9375])
    await agrees()
  })
  it('sells past zero rather than refuse a customer', async () => {
    await countStock(db, shop, [{ variant_id: find('bread').id, qty_milli: 1000 }])
    await sell('a', ['bread', 3000])
    expect(await on('bread')).toBe(-2000)
    expect([stockText(-2000, 'pcs'), stockText(0, 'kg'), stockText(0, 'pcs'), stockText(-375, 'kg')]).toEqual(['-2', '0 kg', '0', '-375 g'])
  })
  it('says nothing about a product nobody has counted, then starts from the count', async () => {
    await sell('a', ['egg', 6000])
    expect(await on('egg')).toBeUndefined()
    await countStock(db, shop, [{ variant_id: find('egg').id, qty_milli: 50000 }])
    expect(await on('egg')).toBe(50000)
    expect((await history(db, find('egg').id)).map(h => [h.reason, h.qty_milli])).toEqual([['opening', 56000], ['sale', -6000]])
    await agrees()
  })
  it('a count of zero still counts', async () => {
    await countStock(db, shop, [{ variant_id: find('egg').id, qty_milli: 0 }])
    expect(await on('egg')).toBe(0)
    expect(isLow(find('egg'), await loadLevels(db))).toBe(true)
    expect(await db.stock_movements.count()).toBe(0)
  })
  it('receives goods, updates the cost, and starts from nothing if never counted', async () => {
    const egg = find('egg').id
    await sell('a', ['egg', 6000])
    await receiveStock(db, shop, [{ variant_id: egg, qty_milli: 30000, cost_cents: 3300 }], 'Inv 12')
    await new Promise(r => setTimeout(r, 5)) // the history is ordered by time
    await receiveStock(db, shop, [{ variant_id: egg, qty_milli: 10000, cost_cents: null }])
    expect(await on('egg')).toBe(40000)
    expect((await loadCosts(db)).get(egg)).toBe(3300)
    expect((await history(db, egg)).map(h => h.reason)).toEqual(['received', 'received', 'opening', 'sale'])
    expect((await db.audit.toArray()).map(a => a.action)).toEqual(['stock_edit', 'stock_edit', 'cost_change', 'stock_edit'])
    await agrees()
  })
  it('takes out with a reason, but never more than there is', async () => {
    const egg = find('egg').id
    await countStock(db, shop, [{ variant_id: egg, qty_milli: 5000 }])
    await takeOut(db, shop, egg, 2000, 'damaged', 'dropped')
    await expect(takeOut(db, shop, egg, 4000, 'lost')).rejects.toThrow(NotEnough)
    expect(await on('egg')).toBe(3000)
    expect((await history(db, egg))[0]).toMatchObject({ reason: 'damaged', qty_milli: -2000, note: 'dropped' })
  })
  it('warns at the level set for that size', async () => {
    const dhal = inputOf(cat.search('dhal')[0]!, cat, new Map()), id = dhal.variants[0]!.id
    await saveProducts(db, shop, [{ ...dhal, variants: [{ ...dhal.variants[0]!, low_stock_milli: 5000 }] }], { counts: [{ variant_id: id, qty_milli: 5001 }] })
    cat = await loadCatalogue(db)
    expect(isLow(find('dhal'), await loadLevels(db))).toBe(false)
    await sell('a', ['dhal', 1])
    expect(isLow(find('dhal'), await loadLevels(db))).toBe(true)
  })
  it('leaves products alone that are not counted by choice, and asks for a new count after', async () => {
    const egg = inputOf(cat.search('egg')[0]!, cat, new Map())
    await countStock(db, shop, [{ variant_id: egg.variants[0]!.id, qty_milli: 9000 }])
    await saveProducts(db, shop, [{ ...egg, track_stock: false }])
    cat = await loadCatalogue(db)
    await sell('a', ['egg', 6000])
    expect(await db.stock_movements.where('[variant_id+occurred_at]').between([egg.variants[0]!.id, ''], [egg.variants[0]!.id, '\uffff']).count()).toBe(1)
    await saveProducts(db, shop, [egg])
    expect(await on('egg')).toBeUndefined()
  })
  it('a sale that cannot be saved takes no stock', async () => {
    await countStock(db, shop, [{ variant_id: find('egg').id, qty_milli: 9000 }])
    await db.meta.put({ key: 'bill_seq', value: 0 })
    await sell('a', ['egg', 1000])
    await db.meta.put({ key: 'bill_seq', value: 0 }) // the same bill number again: refused by the database
    await expect(sell('b', ['egg', 1000])).rejects.toThrow()
    expect(await on('egg')).toBe(8000)
    await agrees()
  })
  it('values stock at cost and says what it left out', async () => {
    await receiveStock(db, shop, [{ variant_id: find('sprats').id, qty_milli: 2500_000, cost_cents: 15000 }, { variant_id: find('egg').id, qty_milli: 3000, cost_cents: null }])
    expect(stockValue(cat, await loadLevels(db), await loadCosts(db))).toEqual({ cents: 375000, unpriced: 1 })
    expect(exportStockCsv(cat, await loadCosts(db), await loadLevels(db))).toContain('Dried sprats,,g,2500,,3750.00')
  })
})

it('a shop from before stock existed opens with everything kept and nothing counted', async () => {
  const name = `old-${n++}`, old = new Dexie(name)
  old.version(2).stores(Object.fromEntries(db.tables.filter(t => !t.name.startsWith('stock_')).map(t => [t.name, [t.schema.primKey.src, ...t.schema.indexes.map(i => i.src)].join(',')])))
  await sell('a', ['egg', 6000])
  for (const t of old.tables) await t.bulkAdd((await db.table(t.name).toArray()).map(({ track_stock: _, low_stock_milli: __, ...r }) => r))
  const bills = await db.sales.toArray()
  old.close()
  db = new PosDb(name)
  cat = await loadCatalogue(db)
  expect(await db.sales.toArray()).toEqual(bills)
  expect(find('egg')).toMatchObject({ tracked: true, lowMilli: null })
  expect((await loadLevels(db)).size).toBe(0)
  await sell('b', ['egg', 1000])
  expect(await db.stock_movements.count()).toBe(1)
})

describe('quantities', () => {
  it('follow the unit', () => {
    expect([parseQty('12.5', 'kg'), parseQty('24', 'pcs'), parseQty('1,000', 'g'), parseQty('24.0', 'pcs')]).toEqual([12500, 24000, 1000000, 24000])
    expect([parseQty('1.5', 'pcs'), parseQty('-1', 'kg'), parseQty('', 'kg'), parseQty('x', 'pcs'), parseQty('99999999', 'kg')]).toEqual([null, null, null, null, null])
  })
  it('come in with a CSV once, and never overwrite a running count', async () => {
    const load = async (csv: string) => planImport(parseCsv(csv), cat, await loadCosts(db), await loadLevels(db))!
    const p = await load('name,unit,price,stock,low stock\nJam,pcs,500,12,3\nRed dhal,kg,295,7.5,2\nEgg,pcs,38,1.5,')
    expect(p.problems).toEqual([{ row: 4, what: 'csvStock', value: '1.5' }])
    await saveProducts(db, shop, p.inputs, p)
    cat = await loadCatalogue(db)
    expect([await on('jam'), await on('dhal'), find('dhal').lowMilli]).toEqual([12000, 7500, 2000])
    await sell('a', ['jam', 2000])
    const again = await load('name,unit,price,stock,low stock\nJam,pcs,500,12,3\nRed dhal,kg,295,7.5,2')
    expect(again).toMatchObject({ counts: [], stockKept: 1, same: 2 })
  })
})
