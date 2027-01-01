import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo } from 'react'
import type { Catalogue, Variant } from './catalogue'
import { db as till, newId, type AuditRow, type PosDb, type StockLevel, type StockMove } from './db'
import { lineGross, parseFixed, qtyText, type Unit } from './money'
import type { Shop } from './shop'

export type StockReason = 'opening' | 'received' | 'sale' | 'void' | 'refund' | 'damaged' | 'expired' | 'own_use' | 'lost' | 'count'
/** Why goods leave without being sold. */
export const lossReasons = ['damaged', 'expired', 'own_use', 'lost'] as const
export type LossReason = (typeof lossReasons)[number]
export interface Count { variant_id: string; qty_milli: number }
/** On hand by size, only for sizes somebody has counted. */
export type Levels = Map<string, number>

export const MAX_STOCK_MILLI = 9_999_999_000
/** Whole numbers for pieces, grams and millilitres; up to three decimals for kilos and litres. */
export function parseQty(s: string, unit: Unit): number | null {
  const places = unit === 'kg' || unit === 'l' ? 3 : 0, n = parseFixed(s.replace(/[,\s]/g, '').replace(places ? /$^/ : /\.0*$/, ''), places)
  return n === null || n * 10 ** (3 - places) > MAX_STOCK_MILLI ? null : n * 10 ** (3 - places)
}
/** 5000 on pcs -> "5"; -375 on kg -> "-375 g" */
export const stockText = (milli: number, unit: Unit) => (milli === 0 ? (unit === 'pcs' ? '0' : `0 ${unit}`) : (milli < 0 ? '-' : '') + qtyText(Math.abs(milli), unit))
export const isLow = (v: Variant, levels: Levels) => { const n = levels.get(v.id); return v.tracked && n !== undefined && n <= (v.lowMilli ?? 0) }

export const stockTables = (db: PosDb) => [db.stock_movements, db.stock_levels, db.costs, db.audit]
export class NotEnough extends Error {}

type Move = Pick<StockMove, 'variant_id' | 'reason' | 'qty_milli'> & { note?: string; sale_item_id?: string }

/** Writes movements and the running total together. Runs inside the caller's transaction. */
export async function moveStock(db: PosDb, shop: Shop, moves: Move[], at: string): Promise<void> {
  const real = moves.filter(m => m.qty_milli !== 0)
  if (!real.length) return
  const ids = [...new Set(real.map(m => m.variant_id))], start = Date.parse(at)
  const levels = new Map((await db.stock_levels.bulkGet(ids)).map((l, i) => [ids[i]!, l ?? { variant_id: ids[i]!, on_hand_milli: 0, counted_at: null, updated_at: at }]))
  const rows = real.map((m, i): StockMove => {
    const l = levels.get(m.variant_id)!
    levels.set(m.variant_id, { ...l, on_hand_milli: l.on_hand_milli + m.qty_milli, updated_at: at })
    return { id: newId(), note: '', sale_item_id: null, refund_id: null, ...m, created_by: shop.cashierId, occurred_at: new Date(start + i).toISOString() } // one after another, so the history keeps its order
  })
  await db.stock_movements.bulkAdd(rows)
  await db.stock_levels.bulkPut([...levels.values()])
  const edits = rows.filter(r => r.reason !== 'sale' && r.reason !== 'void' && r.reason !== 'refund')
  if (edits.length) await db.audit.bulkAdd(edits.map(r => ({ action: 'stock_edit', entity: 'stock_movements', entity_id: r.id, before: null, after: r, actor_id: shop.cashierId, at })) as AuditRow[])
}

const markCounted = async (db: PosDb, ids: string[], at: string) => {
  const rows = await db.stock_levels.bulkGet(ids)
  await db.stock_levels.bulkPut(ids.map((variant_id, i): StockLevel => ({ on_hand_milli: 0, ...rows[i], variant_id, counted_at: at, updated_at: at })))
}

/** "There are 12 on the shelf." The difference is worked out against the stock at this moment, so a sale made while counting is not lost. */
export async function countStock(db: PosDb, shop: Shop, counts: Count[], note = ''): Promise<void> {
  const at = new Date().toISOString()
  await db.transaction('rw', stockTables(db), async () => {
    const now = await db.stock_levels.bulkGet(counts.map(c => c.variant_id))
    await moveStock(db, shop, counts.map((c, i) => ({ variant_id: c.variant_id, reason: now[i]?.counted_at ? 'count' : 'opening', qty_milli: c.qty_milli - (now[i]?.on_hand_milli ?? 0), note })), at)
    await markCounted(db, counts.map(c => c.variant_id), at)
  })
}

export interface Delivery { variant_id: string; qty_milli: number; cost_cents: number | null }
/** Goods arriving. A size never counted before starts from nothing. A new cost replaces the old one. */
export async function receiveStock(db: PosDb, shop: Shop, lines: Delivery[], note = ''): Promise<void> {
  const at = new Date().toISOString()
  await db.transaction('rw', stockTables(db), async () => {
    const ids = lines.map(l => l.variant_id), [now, costs] = await Promise.all([db.stock_levels.bulkGet(ids), db.costs.bulkGet(ids)])
    await moveStock(db, shop, lines.flatMap((l, i): Move[] => [
      ...(now[i] && !now[i]!.counted_at ? [{ variant_id: l.variant_id, reason: 'opening' as const, qty_milli: -now[i]!.on_hand_milli }] : []),
      { variant_id: l.variant_id, reason: 'received', qty_milli: l.qty_milli, note },
    ]), at)
    await markCounted(db, ids.filter((_, i) => !now[i]?.counted_at), at)
    const dearer = lines.filter((l, i) => l.cost_cents !== null && l.cost_cents !== costs[i]?.cost_cents)
    await db.costs.bulkPut(dearer.map(l => ({ variant_id: l.variant_id, cost_cents: l.cost_cents!, updated_at: at })))
    await db.audit.bulkAdd(dearer.map(l => ({ action: 'cost_change', entity: 'variant_costs', entity_id: l.variant_id, before: { cost_cents: costs[ids.indexOf(l.variant_id)]?.cost_cents ?? null }, after: { cost_cents: l.cost_cents }, actor_id: shop.cashierId, at })) as AuditRow[])
  })
}

export async function takeOut(db: PosDb, shop: Shop, variant_id: string, qty_milli: number, reason: LossReason, note = ''): Promise<void> {
  await db.transaction('rw', stockTables(db), async () => {
    const l = await db.stock_levels.get(variant_id)
    if (!l?.counted_at || l.on_hand_milli < qty_milli) throw new NotEnough()
    await moveStock(db, shop, [{ variant_id, reason, qty_milli: -qty_milli, note }], new Date().toISOString())
  })
}

export const loadLevels = async (db: PosDb): Promise<Levels> => new Map((await db.stock_levels.toArray()).filter(l => l.counted_at).map(l => [l.variant_id, l.on_hand_milli]))
export const history = (db: PosDb, variantId: string) => db.stock_movements.where('[variant_id+occurred_at]').between([variantId, ''], [variantId, '\uffff']).reverse().limit(20).toArray()

const none: Levels = new Map()
/** Live stock. `low` has empty shelves first. */
export function useStock(cat: Catalogue): { levels: Levels; low: Variant[] } {
  const levels = useLiveQuery(() => loadLevels(till), [], none)
  const low = useMemo(() => cat.active.flatMap(p => p.variants).filter(v => isLow(v, levels)).sort((a, b) => Number(levels.get(a.id)! > 0) - Number(levels.get(b.id)! > 0)), [cat, levels])
  return { levels, low }
}

/** What the counted stock cost. Sizes without a cost are left out and counted, so the total is never quietly wrong. */
export function stockValue(cat: Catalogue, levels: Levels, costs: Map<string, number>): { cents: number; unpriced: number } {
  let cents = 0, unpriced = 0
  for (const v of cat.active.flatMap(p => p.variants)) {
    const n = levels.get(v.id)
    if (!v.tracked || n === undefined || n <= 0) continue
    const cost = costs.get(v.id)
    if (cost === undefined) unpriced++
    else cents += lineGross(cost, n, v.priceQtyMilli)
  }
  return { cents, unpriced }
}
