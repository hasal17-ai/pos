/** Money is integer cents; quantity is integer thousandths of a unit. No floats reach either. */

export type Unit = 'pcs' | 'kg' | 'g' | 'l' | 'ml'

/** numerator / denominator, half rounded up. BigInt, so large bills stay exact. Matches Postgres round(). */
function divRound(n: bigint, d: bigint): number {
  return Number((2n * n + d) / (2n * d))
}

/** Price of a quantity, where the price covers `priceQtyMilli` (1000 = per unit, 100000 on g = per 100 g). */
export function lineGross(priceCents: number, qtyMilli: number, priceQtyMilli: number): number {
  return divRound(BigInt(priceCents) * BigInt(qtyMilli), BigInt(priceQtyMilli))
}

/** Quantity that an amount of money buys: "Rs. 100 of dhal". */
export function qtyForAmount(amountCents: number, priceCents: number, priceQtyMilli: number): number {
  return priceCents > 0 ? divRound(BigInt(amountCents) * BigInt(priceQtyMilli), BigInt(priceCents)) : 0
}

export function percentOf(cents: number, bp: number): number {
  return divRound(BigInt(cents) * BigInt(bp), 10000n)
}

export function roundTo(cents: number, step: number): number {
  return divRound(BigInt(cents), BigInt(step)) * step
}

/** Shares `total` across `weights` so the parts always add up to it exactly (largest remainder). */
export function allocate(total: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + BigInt(b), 0n)
  if (sum === 0n) return weights.map(() => 0)
  const parts = weights.map((w, i) => {
    const n = BigInt(total) * BigInt(w)
    return { i, share: Number(n / sum), rest: n % sum }
  })
  let left = total - parts.reduce((a, p) => a + p.share, 0)
  for (const p of [...parts].sort((a, b) => (a.rest === b.rest ? a.i - b.i : a.rest > b.rest ? -1 : 1))) {
    if (left-- <= 0) break
    p.share++
  }
  return parts.map(p => p.share)
}

/** 125000 -> "1,250.00" */
export function amount(cents: number): string {
  const a = Math.abs(cents)
  const whole = String(Math.floor(a / 100)).replace(/\B(?=(\d{3})+$)/g, ',')
  return `${cents < 0 ? '-' : ''}${whole}.${String(a % 100).padStart(2, '0')}`
}

/** 125000 -> "Rs. 1,250.00" */
export const rs = (cents: number) => `Rs. ${amount(cents)}`

/** Whole rupees lose the ".00" on note buttons: "Rs. 500" */
export const rsShort = (cents: number) => (cents % 100 ? rs(cents) : rs(cents).slice(0, -3))

/** Typed text to an integer with `places` decimals. Null if it is not a plain positive number. */
export function parseFixed(text: string, places: number): number | null {
  const m = /^(\d*)(?:\.(\d*))?$/.exec(text.trim())
  if (!m || (!m[1] && !m[2]) || (m[2]?.length ?? 0) > places) return null
  const n = Number((m[1] || '0') + (m[2] ?? '').padEnd(places, '0'))
  return Number.isSafeInteger(n) ? n : null
}

const trim = (milli: number) => {
  const s = `${Math.floor(milli / 1000)}.${String(milli % 1000).padStart(3, '0')}`
  return s.replace(/\.?0+$/, '')
}

const small: Partial<Record<Unit, string>> = { kg: 'g', l: 'ml' }

/** 375 milli-kg -> "375 g"; 1250 -> "1.25 kg"; 2 pcs -> "2" */
export function qtyText(milli: number, unit: Unit): string {
  if (unit === 'pcs') return trim(milli)
  const s = small[unit]
  return s && milli < 1000 ? `${milli} ${s}` : `${trim(milli)} ${unit}`
}

/** "/kg", "/100 g", or nothing for pieces */
export function perText(unit: Unit, priceQtyMilli: number): string {
  if (unit === 'pcs' && priceQtyMilli === 1000) return ''
  return priceQtyMilli === 1000 ? `/${unit}` : `/${trim(priceQtyMilli)} ${unit}`
}

/** Likely amounts a customer hands over, above the amount due. */
export function cashGuesses(due: number): number[] {
  const steps = [5000, 10000, 50000, 100000, 500000]
  const set = new Set(steps.map(s => Math.ceil(due / s) * s).filter(n => n > due))
  return [...set].sort((a, b) => a - b).slice(0, 5)
}
