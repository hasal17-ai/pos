import { roundTo } from './money'

export type Method = 'cash' | 'card' | 'qr'
export interface Payment { id: string; method: Method; amount: number; tendered: number | null; reference: string }

export interface Due {
  /** What is left, exactly. Card and QR pay this. */
  exact: number
  /** What is left if the customer settles it in cash. */
  cash: number
}

export function due(total: number, paid: Payment[], cashStep: number): Due {
  const exact = total - paid.reduce((a, p) => a + p.amount, 0)
  return { exact, cash: roundTo(exact, cashStep) }
}

export type Taken = { payments: Payment[]; rounding: number; change: number; done: boolean }

/** Adds a payment. Less than what is due splits the bill; only cash can be more, and that gives change. */
export function take(total: number, paid: Payment[], method: Method, given: number, cashStep: number, id: string, reference = ''): Taken | null {
  const d = due(total, paid, cashStep)
  if (!Number.isSafeInteger(given) || given < 0) return null
  if (method === 'cash') {
    if (given >= d.cash) {
      const rounding = d.cash - d.exact
      const payments = d.cash > 0 ? [...paid, { id, method, amount: d.cash, tendered: given, reference: '' }] : paid
      return { payments, rounding, change: given - d.cash, done: true }
    }
    return given > 0 ? { payments: [...paid, { id, method, amount: given, tendered: given, reference: '' }], rounding: 0, change: 0, done: false } : null
  }
  if (given <= 0 || given > d.exact) return null
  return { payments: [...paid, { id, method, amount: given, tendered: null, reference }], rounding: 0, change: 0, done: given === d.exact }
}
