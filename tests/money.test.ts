import { describe, expect, it } from 'vitest'
import { allocate, amount, cashGuesses, lineGross, parseFixed, perText, qtyForAmount, qtyText, rs, rsShort } from '../src/lib/money'
import { addLine, addPiece, computeBill, emptyCart, removeLine, setLine, type Cart } from '../src/lib/cart'
import { due, take, type Payment } from '../src/lib/payment'

const dhal = { id: 'dhal', priceCents: 29500, priceQtyMilli: 1000 }
const sprats = { id: 'sprats', priceCents: 18000, priceQtyMilli: 100000 }
const egg = { id: 'egg', priceCents: 3800, priceQtyMilli: 1000 }

describe('money', () => {
  it('prices decimal weights exactly, half a cent up', () => {
    expect(lineGross(29500, 375, 1000)).toBe(11063) // 110.625
    expect(lineGross(29500, 333, 1000)).toBe(9824) // 98.235
    expect(lineGross(18000, 250000, 100000)).toBe(45000) // 250 g at Rs. 180 per 100 g
    expect(lineGross(1, 1, 1000)).toBe(0)
  })
  it('turns an amount into a weight', () => {
    expect(qtyForAmount(10000, 29500, 1000)).toBe(339)
    expect(qtyForAmount(10000, 18000, 100000)).toBe(55556)
  })
  it('formats as Rs. 1,250.00', () => {
    expect(rs(125000)).toBe('Rs. 1,250.00')
    expect(rs(5)).toBe('Rs. 0.05')
    expect(amount(123456789012)).toBe('1,234,567,890.12')
    expect(rsShort(50000)).toBe('Rs. 500')
    expect(rsShort(50050)).toBe('Rs. 500.50')
  })
  it('reads typed numbers without floats', () => {
    expect(parseFixed('1.1', 2)).toBe(110)
    expect(parseFixed('.5', 3)).toBe(500)
    expect(parseFixed('0.29', 2)).toBe(29)
    expect(parseFixed('1.234', 2)).toBeNull()
    expect(parseFixed('', 2)).toBeNull()
    expect(parseFixed('.', 2)).toBeNull()
    expect(parseFixed('-5', 2)).toBeNull()
  })
  it('shows quantities the way a shop says them', () => {
    expect(qtyText(375, 'kg')).toBe('375 g')
    expect(qtyText(1250, 'kg')).toBe('1.25 kg')
    expect(qtyText(10000, 'pcs')).toBe('10')
    expect(qtyText(250000, 'g')).toBe('250 g')
    expect(perText('g', 100000)).toBe('/100 g')
  })
  it('suggests notes a customer might hand over', () => {
    expect(cashGuesses(75500)).toEqual([80000, 100000, 500000])
    expect(cashGuesses(127300)).toEqual([130000, 150000, 200000, 500000])
    expect(cashGuesses(50000)).toEqual([100000, 500000])
  })
  it('shares out money without losing a cent', () => {
    expect(allocate(100, [1, 1, 1])).toEqual([34, 33, 33])
    for (let i = 0; i < 300; i++) {
      const w = Array.from({ length: 1 + (i % 9) }, () => Math.floor(Math.random() * 1e7))
      const sum = w.reduce((a, b) => a + b, 0), t = Math.floor(Math.random() * sum)
      const parts = allocate(t, w)
      expect(parts.reduce((a, b) => a + b, 0)).toBe(sum ? t : 0)
      parts.forEach((p, j) => expect(p).toBeLessThanOrEqual(w[j]!))
    }
  })
})

describe('bill', () => {
  const two: Cart = addLine(addPiece(addPiece(emptyCart, egg, 'a'), egg, 'b'), dhal, 375, 'c')
  it('merges pieces but keeps each weighing', () => {
    expect(two.lines).toHaveLength(2)
    expect(two.lines[0]!.qtyMilli).toBe(2000)
    expect(addLine(two, dhal, 375, 'd').lines).toHaveLength(3)
  })
  it('adds up with line and bill discounts', () => {
    const c = { ...setLine(two, 'a', { discount: { kind: 'percent', bp: 500 } as const }), discount: { kind: 'amount', cents: 1000 } as const }
    const b = computeBill(c, 1000)
    expect(b.gross).toBe(18663)
    expect(b.lineDiscounts).toBe(380)
    expect(b.billDiscount).toBe(1000)
    expect(b.total).toBe(17283)
    expect(b.lines.reduce((a, l) => a + l.net, 0)).toBe(b.total)
  })
  it('never lets stacked discounts pass the limit', () => {
    const c = { ...setLine(two, 'a', { discount: { kind: 'percent', bp: 9000 } as const }), discount: { kind: 'percent', bp: 9000 } as const }
    const b = computeBill(c, 1000)
    expect(b.lineDiscounts + b.billDiscount).toBeLessThanOrEqual(1866)
  })
  it('forgets the bill discount once the bill is empty', () => {
    const c: Cart = { lines: [addPiece(emptyCart, egg, 'a').lines[0]!], discount: { kind: 'percent', bp: 500 } }
    expect(removeLine(c, 'a')).toEqual(emptyCart)
  })
  it('prices goods sold per 100 g', () => {
    expect(computeBill(addLine(emptyCart, sprats, 50000, 'a'), 1000).total).toBe(9000)
  })
})

describe('payment', () => {
  const T = 11063
  it('rounds only what is settled in cash', () => {
    expect(due(T, [], 100)).toEqual({ exact: 11063, cash: 11100 })
    expect(take(T, [], 'cash', 50000, 100, 'x')).toMatchObject({ done: true, rounding: 37, change: 38900 })
    expect(take(T, [], 'card', T, 100, 'x')).toMatchObject({ done: true, rounding: 0, change: 0 })
  })
  it('splits cash then card, with no rounding', () => {
    const a = take(T, [], 'cash', 5000, 100, 'x')!
    expect(a.done).toBe(false)
    const b = take(T, a.payments, 'card', 6063, 100, 'y')!
    expect(b).toMatchObject({ done: true, rounding: 0 })
    expect(b.payments.reduce((s, p) => s + p.amount, 0)).toBe(T)
  })
  it('splits card then cash, rounding the cash part', () => {
    const a = take(T, [], 'qr', 6000, 100, 'x')!
    const b = take(T, a.payments, 'cash', 10000, 100, 'y')!
    expect(b).toMatchObject({ done: true, rounding: 37, change: 4900 })
    expect(b.payments.reduce((s, p) => s + p.amount, 0)).toBe(T + b.rounding)
  })
  it('refuses too much on a card, and nothing at all', () => {
    expect(take(T, [], 'card', T + 1, 100, 'x')).toBeNull()
    expect(take(T, [], 'card', 0, 100, 'x')).toBeNull()
    expect(take(T, [], 'cash', 0, 100, 'x')).toBeNull()
  })
  it('always balances: payments = total + rounding', () => {
    for (let i = 0; i < 500; i++) {
      const total = 50 + Math.floor(Math.random() * 1e6)
      let paid: Payment[] = [], r = null as ReturnType<typeof take>
      const part = Math.floor(Math.random() * total)
      if (part > 0) paid = take(total, [], i % 2 ? 'card' : 'qr', part, 100, 'p')!.payments
      r = take(total, paid, 'cash', due(total, paid, 100).cash + 500, 100, 'q')!
      expect(r.done).toBe(true)
      expect(r.payments.reduce((s, p) => s + p.amount, 0)).toBe(total + r.rounding)
    }
  })
})
