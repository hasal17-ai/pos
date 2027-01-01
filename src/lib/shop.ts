import type { PosDb } from './db'

export interface Shop {
  id: string; name: string; deviceId: string; deviceCode: string; sessionId: string; cashierId: string
  cashRoundingCents: number; maxDiscountBp: number
}

/**
 * The practice shop: made on first run so the counter works before any account exists.
 * Its products and bills are samples and are never uploaded. Setting up the real shop
 * replaces it with real ids, staff and an opened drawer.
 */
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const practice: Shop = {
  id: id(1), name: 'Practice shop', deviceId: id(2), deviceCode: 'A', sessionId: id(3), cashierId: id(4),
  cashRoundingCents: 100, maxDiscountBp: 1000,
}

export async function loadShop(db: PosDb): Promise<Shop> {
  const row = await db.meta.get('shop')
  if (row) return row.value as Shop
  await db.meta.put({ key: 'shop', value: practice })
  return practice
}
