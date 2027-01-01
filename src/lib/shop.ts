import type { PosDb } from './db'
import type { Lang } from './i18n'

/** What the customer sees on the bill. */
export interface ReceiptDetails { name: string; address: string; phone: string; footer: string; receiptLang: Lang | 'same' }

export interface Shop extends ReceiptDetails {
  id: string; deviceId: string; deviceCode: string; sessionId: string; cashierId: string
  cashRoundingCents: number; maxDiscountBp: number
  /** True until a real shop is set up. Its receipts say so. */
  practice: boolean
}

/**
 * The practice shop: made on first run so the counter works before any account exists.
 * Its bills and sample products are never uploaded. Setting up the real shop brings real ids,
 * staff and an opened drawer, and must carry over the products the owner has added.
 */
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const practice: Shop = {
  id: id(1), deviceId: id(2), deviceCode: 'A', sessionId: id(3), cashierId: id(4),
  name: '', address: '', phone: '', footer: '', receiptLang: 'same',
  cashRoundingCents: 100, maxDiscountBp: 1000, practice: true,
}

export async function loadShop(db: PosDb): Promise<Shop> {
  const saved = (await db.meta.get('shop'))?.value as Partial<Shop> | undefined
  const shop = { ...practice, ...saved }
  if (shop.practice && shop.name === 'Practice shop') shop.name = '' // the first version stored this as a real name
  await db.meta.put({ key: 'shop', value: shop })
  return shop
}

export const saveShop = (db: PosDb, shop: Shop) => db.meta.put({ key: 'shop', value: shop })
