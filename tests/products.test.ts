import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { beforeEach, describe, expect, it } from 'vitest'
import { seedSamples } from '../src/data/samples'
import { addPiece, computeBill, emptyCart } from '../src/lib/cart'
import { loadCatalogue, type Catalogue } from '../src/lib/catalogue'
import { decodeCsv, exportCsv, parseCsv, parseUnit, planImport, templateCsv } from '../src/lib/csv'
import { PosDb } from '../src/lib/db'
import { BarcodeTaken, goodBarcode, hideProducts, inputOf, unitInUse, loadCosts, parseMoney, priceHistory, saveProducts, type ProductInput } from '../src/lib/products'
import { completeSale } from '../src/lib/sales'
import { loadShop, type Shop } from '../src/lib/shop'

let db: PosDb, shop: Shop, cat: Catalogue, n = 0
beforeEach(async () => {
  db = new PosDb(`products-${n++}`)
  await seedSamples(db)
  shop = await loadShop(db)
  cat = await loadCatalogue(db)
})
const reload = async () => (cat = await loadCatalogue(db))
const input = async (q: string): Promise<ProductInput> => inputOf(cat.search(q)[0]!, cat, await loadCosts(db))
const plan = async (csv: string) => planImport(parseCsv(csv), cat, await loadCosts(db))!

describe('saving products', () => {
  it('notes price and cost changes, and only real ones', async () => {
    const egg = await input('egg'), v = egg.variants[0]!
    await saveProducts(db, shop, [egg])
    expect(await db.audit.count()).toBe(0)
    await saveProducts(db, shop, [{ ...egg, variants: [{ ...v, price_cents: 4200, cost_cents: 3500 }] }])
    expect(await priceHistory(db, [v.id])).toMatchObject([{ from: 3800, to: 4200 }])
    expect((await db.audit.toArray()).map(a => a.action).sort()).toEqual(['cost_change', 'price_change'])
    expect((await reload()).variant(v.id).priceCents).toBe(4200)
  })
  it('refuses a barcode another product has, and saves nothing', async () => {
    const egg = await input('egg'), v = egg.variants[0]!
    await expect(saveProducts(db, shop, [{ ...egg, name: 'Changed', variants: [{ ...v, barcodes: ['2000000000022'] }] }])).rejects.toThrow(BarcodeTaken)
    expect((await db.products.get(egg.id))!.name).toBe('Egg')
  })
  it('can move a barcode between sizes of one product, and reuse one from a hidden product', async () => {
    const milk = await input('milk powder 400'), [a, b] = milk.variants
    await saveProducts(db, shop, [{ ...milk, variants: [{ ...a!, barcodes: [] }, { ...b!, barcodes: [...a!.barcodes, ...b!.barcodes] }] }])
    expect((await reload()).barcode('2000000000046')!.id).toBe(b!.id)
    await hideProducts(db, [(await input('tinned')).id], true)
    await reload()
    const egg = await input('egg')
    await saveProducts(db, shop, [{ ...egg, variants: [{ ...egg.variants[0]!, barcodes: ['2000000000022'] }] }])
    expect((await reload()).barcode('2000000000022')!.productId).toBe(egg.id)
  })
  it('hides without breaking old bills', async () => {
    const milk = await input('milk powder 400'), gone = milk.variants[1]!
    const bill = computeBill(addPiece(emptyCart, { id: gone.id, priceCents: 265000, priceQtyMilli: 1000 }, 'l'), 1000)
    await completeSale(db, shop, cat, { saleId: 's', bill, rounding: 0, payments: [{ id: 'p', method: 'card', amount: 265000, tendered: null, reference: '' }] })
    expect(await unitInUse(db, [gone.id])).toBe(true)
    await saveProducts(db, shop, [{ ...milk, variants: [milk.variants[0]!] }])
    await reload()
    expect(cat.search('milk powder 400')[0]!.variants).toHaveLength(1)
    expect(cat.barcode('2000000000053')).toBeUndefined()
    expect(cat.fullName(cat.variant(gone.id), 'en')).toBe('Milk powder 1 kg')
    await hideProducts(db, [milk.id], true)
    await reload()
    expect([cat.search('milk powder 400').length, cat.hidden.length, cat.has(gone.id)]).toEqual([0, 1, true])
    await hideProducts(db, [milk.id], false)
    expect((await reload()).search('milk powder 400')).toHaveLength(1)
  })
  it('upgrades a device that has the first version', async () => {
    const old = new Dexie('old-till')
    old.version(1).stores({ categories: 'id', products: 'id', variants: 'id, product_id', barcodes: 'barcode, variant_id', sales: 'id, &[device_id+bill_seq], sold_at', sale_items: 'id, sale_id', sale_payments: 'id, sale_id', outbox: '++seq', held: 'id, held_at', meta: 'key' })
    await old.table('categories').add({ id: 'c', name: 'Dry', sort: 0 })
    await old.table('products').add({ id: 'p', category_id: 'c', unit: 'kg', name: 'Rice', photo_path: null, on_grid: true, sort: 1 })
    await old.table('variants').add({ id: 'v', product_id: 'p', label: '', price_cents: 1, price_qty_milli: 1000, sort: 0 })
    await old.table('sale_items').add({ id: 'i', sale_id: 's', variant_id: 'v' })
    old.close()
    const now = new PosDb('old-till')
    expect((await loadCatalogue(now)).shelves[0]!.products[0]!.row).toMatchObject({ name: 'Rice', archived_at: null })
    expect(await unitInUse(now, ['v'])).toBe(true)
  })
})

describe('typed values', () => {
  it('reads money and barcodes', () => {
    expect(['1,250.50', 'Rs. 95', '95.5', ''].map(parseMoney)).toEqual([125050, 9500, 9550, null])
    expect(['-5', '1.234', 'abc', '12 rupees'].map(parseMoney)).toEqual([null, null, null, null])
    expect(['4792024000012', 'AB-12'].every(goodBarcode)).toBe(true)
    expect(['4.79202E+12', '12', 'a b', 'සිං'].some(goodBarcode)).toBe(false)
  })
  it('reads units', () => {
    expect(['kg', '100g', 'g', '500 ml', 'PCS', 'Litre'].map(parseUnit)).toEqual([
      { unit: 'kg', qty: 1000 }, { unit: 'g', qty: 100000 }, { unit: 'g', qty: 100000 }, { unit: 'ml', qty: 500000 }, { unit: 'pcs', qty: 1000 }, { unit: 'l', qty: 1000 }])
    expect(parseUnit('bucket')).toBeNull()
  })
})

describe('CSV', () => {
  it('reads quotes, line breaks, semicolons and tabs', () => {
    expect(parseCsv('\ufeffa,b\r\n"x, ""y""\nz",2\r\n')).toEqual([['a', 'b'], ['x, "y"\nz', '2']])
    expect(parseCsv('a;b\n1,5;2')).toEqual([['a', 'b'], ['1,5', '2']])
    expect(parseCsv('a\tb\n1\t')).toEqual([['a', 'b'], ['1', '']])
  })
  it('reads what Excel writes', () => {
    const utf16 = new Uint8Array([0xff, 0xfe, ...new Uint8Array(new Uint16Array([...'පාන්'].map(c => c.charCodeAt(0))).buffer)])
    expect(decodeCsv(utf16.buffer)).toBe('පාන්')
    expect(decodeCsv(new Uint8Array([0x43, 0x61, 0x66, 0xe9]).buffer)).toBe('Café')
  })
  it('exports and imports back with nothing changed', async () => {
    const p = await plan(exportCsv(cat, await loadCosts(db)))
    expect(p).toMatchObject({ added: 0, changed: 0, same: 20, problems: [], inputs: [], categories: [] })
  })
  it('adds products, sizes and shelves', async () => {
    const p = await plan('Name,Category,Unit,Size,Selling price,Cost,Barcode\nShampoo,Beauty,pcs,Small,120,90,4790000000011\nShampoo,Beauty,pcs,Large,"1,450.50",1200,4790000000028|4790000000035\nSalt,,100g,,20,,\nMilk powder,,,2 kg,5200,,')
    expect(p).toMatchObject({ added: 2, changed: 1, problems: [] })
    expect(p.categories.map(c => c.name)).toEqual(['Beauty', 'Other'])
    await saveProducts(db, shop, p.inputs, p)
    await reload()
    expect(cat.search('shampoo')[0]!.variants.map(v => [v.label, v.priceCents])).toEqual([['Small', 12000], ['Large', 145050]])
    expect(cat.fullName(cat.barcode('4790000000035')!, 'en')).toBe('Shampoo Large')
    expect(cat.search('salt')[0]!.variants[0]).toMatchObject({ unit: 'g', priceQtyMilli: 100000 })
    expect(cat.search('milk powder 400')[0]!.variants).toHaveLength(3)
  })
  it('updates prices by barcode alone and keeps the rest', async () => {
    const p = await plan('barcode,price\n2000000000022,595\n02000000000039,340')
    expect(p).toMatchObject({ added: 0, changed: 1, same: 1, problems: [], prices: [{ name: 'Tinned fish 425 g', from: 56000, to: 59500 }] })
    await saveProducts(db, shop, p.inputs, p)
    expect((await reload()).search('tinned')[0]!.row.name_si).toBe('ටින් මාළු')
  })
  it('explains every row it cannot use, and uses the others', async () => {
    const p = await plan(['name,unit,size,price,cost,barcode', ',,,50,,', 'A,pcs,,free,,', 'B,pcs,,10,x,', 'C,bucket,,10,,', 'D,pcs,,10,,4.79202E+12', 'E,pcs,,10,,111111', 'F,pcs,,10,,111111', 'Egg,kg,,50,,', 'Milk powder,,,90,,', '????,pcs,,10,,', 'E,pcs,,11,,', 'Good,pcs,,10,,'].join('\n'))
    expect(p.problems.map(x => [x.row, x.what])).toEqual([[2, 'csvName'], [3, 'csvPrice'], [4, 'csvCost'], [5, 'csvUnit'], [6, 'csvBarcode'], [8, 'csvBarcodeTwice'], [9, 'csvUnitChange'], [10, 'csvSize'], [11, 'csvLost'], [12, 'csvTwice']])
    expect(p.inputs.map(i => i.name)).toEqual(['E', 'Good'])
  })
  it('refuses a file without the right headings', () => expect(planImport(parseCsv('foo,bar\n1,2'), cat, new Map())).toBeNull())
  it('has a template that imports cleanly', async () => expect((await plan(templateCsv)).problems).toEqual([]))
  it('does not let a name run as a formula', async () => {
    const egg = await input('egg')
    await saveProducts(db, shop, [{ ...egg, name: '=HYPERLINK("x")' }])
    await reload()
    const csv = exportCsv(cat, new Map())
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`)
    expect(await plan(csv)).toMatchObject({ changed: 0, added: 0, same: 20 })
  })
  it('handles 3,000 rows', async () => {
    const p = await plan('name,price,barcode\n' + Array.from({ length: 3000 }, (_, i) => `Item ${i},${i + 1},${5000000 + i}`).join('\n'))
    await saveProducts(db, shop, p.inputs, p)
    expect((await reload()).active).toHaveLength(3020)
  })
})
