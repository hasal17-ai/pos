import 'fake-indexeddb/auto'
import { beforeAll, describe, expect, it } from 'vitest'
import { seedSamples } from '../src/data/samples'
import { loadCatalogue, type Catalogue } from '../src/lib/catalogue'
import { PosDb } from '../src/lib/db'
import { wrap } from '../src/lib/drawReceipt'
import { dotsFor, encodeReceipt } from '../src/lib/escpos'
import { receiptRows, receiptText, sampleSale, whatsappLink, whatsappNumber, when } from '../src/lib/receipt'
import { loadShop, type Shop } from '../src/lib/shop'

let cat: Catalogue, shop: Shop
beforeAll(async () => {
  const db = new PosDb('receipt-test')
  await seedSamples(db)
  cat = await loadCatalogue(db)
  shop = { ...(await loadShop(db)), name: 'Nimal Stores', address: '12 Main Street\nKandy', phone: '081 222 3333' }
})

describe('receipt', () => {
  it('lists every row and adds up', () => {
    const rows = receiptRows(sampleSale(cat), shop, cat, 'en')
    const pairs = rows.flatMap(r => (r.kind === 'pair' ? [`${r.left}|${r.right}`] : []))
    expect(pairs).toEqual(expect.arrayContaining(['375 g × 295.00/kg|110.63', 'Discount|-19.00', 'Subtotal|1,091.63', 'Rounding|0.37', 'Total|Rs. 1,092.00', 'Cash|2,000.00', 'Change|908.00']))
    expect(rows.flatMap(r => (r.kind === 'text' ? [r.text] : []))).toEqual(expect.arrayContaining(['Nimal Stores', 'Kandy', 'Practice bill, not a real sale']))
  })
  it('prints product names in the receipt language', () => {
    expect(receiptText(sampleSale(cat), shop, cat, 'si')).toContain('රතු පරිප්පු')
    expect(receiptText(sampleSale(cat), shop, cat, 'ta')).toContain('மைசூர் பருப்பு')
  })
  it('uses Sri Lankan time whatever the device says', () => {
    expect(when('2027-01-01T20:00:00Z')).toBe('02/01/2027 01:30')
  })
  it('wraps long names without splitting a letter', () => {
    const letters = (s: string) => [...new Intl.Segmenter().segment(s)].length
    expect(wrap('Coconut milk powder', 12, letters)).toEqual(['Coconut milk', 'powder'])
    for (const line of wrap('உருளைக்கிழங்குபொட்டலம்', 5, letters)) expect(line).not.toMatch(/^\p{M}/u)
    expect(wrap('', 5, letters)).toEqual([''])
  })
})

describe('WhatsApp', () => {
  it('understands the ways people write a number', () => {
    for (const n of ['0771234567', '077 123 4567', '+94 77 123 4567', '94771234567', '771234567', '0094 77-123-4567']) expect(whatsappNumber(n), n).toBe('94771234567')
    expect(whatsappNumber('+44 7700 900123')).toBe('447700900123')
    for (const n of ['', '077', '07712345678', 'abc', '077123456x']) expect(whatsappNumber(n), n).toBeNull()
  })
  it('keeps the whole bill in the link', () => {
    const text = receiptText(sampleSale(cat), shop, cat, 'ta')
    const url = new URL(whatsappLink('94771234567', text))
    expect(url.origin + url.pathname).toBe('https://wa.me/94771234567')
    expect(url.searchParams.get('text')).toBe(text)
  })
})

describe('printer commands', () => {
  const image = (w: number, h: number, black: (x: number, y: number) => boolean) => {
    const data = new Uint8ClampedArray(w * h * 4).fill(255)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (black(x, y)) data.fill(0, (y * w + x) * 4, (y * w + x) * 4 + 3)
    return { width: w, height: h, data }
  }
  it('sends black dots as bits and white space as paper feed', () => {
    const out = encodeReceipt(image(16, 300, (x, y) => y === 299 && x === 0), { cut: false, drawer: false })
    expect([...out]).toEqual([0x1b, 0x40, 0x1b, 0x4a, 255, 0x1b, 0x4a, 44, 0x1d, 0x76, 0x30, 0, 2, 0, 1, 0, 0x80, 0, 0x1b, 0x64, 4])
  })
  it('cuts and opens the drawer only when asked', () => {
    const hex = (o: { cut: boolean; drawer: boolean }) => Buffer.from(encodeReceipt(image(8, 1, () => true), o)).toString('hex')
    expect(hex({ cut: true, drawer: true })).toMatch(/^1b401b700019fa.*1d564200$/)
    expect(hex({ cut: false, drawer: false })).not.toMatch(/1b70|1d56/)
  })
  it('knows the printable width of each paper', () => expect([dotsFor(58), dotsFor(80)]).toEqual([384, 576]))
})
