import type { PosDb } from '../lib/db'
import type { Unit } from '../lib/money'

/* 20 sample products. Prices are realistic guesses, not today's market.
   Barcodes start with 20, the range kept for in-store use, so they cannot match a real packet. */

type V = [label: string, rupees: number, barcode?: string]
type P = [key: string, unit: Unit, en: string, si: string, ta: string, variants: V[], per?: number]

const shelves: [en: string, si: string, ta: string, P[]][] = [
  ['Rice and dry goods', 'සහල් සහ වියළි බඩු', 'அரிசி, உலர் பொருட்கள்', [
    ['rice', 'kg', 'Samba rice', 'සම්බා සහල්', 'சம்பா அரிசி', [['', 230]]],
    ['redrice', 'kg', 'Red rice', 'රතු කැකුළු', 'சிவப்பு அரிசி', [['', 220]]],
    ['dhal', 'kg', 'Red dhal', 'රතු පරිප්පු', 'மைசூர் பருப்பு', [['', 295]]],
    ['sugar', 'kg', 'White sugar', 'සුදු සීනි', 'வெள்ளை சீனி', [['', 240]]],
    ['sprats', 'g', 'Dried sprats', 'හාල්මැස්සෝ', 'நெத்தலி கருவாடு', [['', 180]], 100],
    ['chilli', 'g', 'Chilli powder', 'මිරිස් කුඩු', 'மிளகாய்த் தூள்', [['', 120]], 100],
  ]],
  ['Fresh', 'නැවුම්', 'புதியவை', [
    ['bread', 'pcs', 'Bread', 'පාන්', 'பாண்', [['', 130]]],
    ['egg', 'pcs', 'Egg', 'බිත්තර', 'முட்டை', [['', 38]]],
    ['coconut', 'pcs', 'Coconut', 'පොල්', 'தேங்காய்', [['', 150]]],
    ['onion', 'kg', 'Big onions', 'ලොකු ලූනු', 'பெரிய வெங்காயம்', [['', 280]]],
    ['potato', 'kg', 'Potatoes', 'අල', 'உருளைக் கிழங்கு', [['', 320]]],
  ]],
  ['Kitchen', 'කුස්සිය', 'சமையலறை', [
    ['oil', 'l', 'Coconut oil', 'පොල්තෙල්', 'தேங்காய் எண்ணெய்', [['', 880]]],
    ['cocomilk', 'pcs', 'Coconut milk powder', 'පොල්කිරි පිටි', 'தேங்காய்ப் பால் தூள்', [['300 g', 620, '2000000000015']]],
    ['fish', 'pcs', 'Tinned fish', 'ටින් මාළු', 'டின் மீன்', [['425 g', 560, '2000000000022']]],
    ['noodles', 'pcs', 'Noodles', 'නූඩ්ල්ස්', 'நூடுல்ஸ்', [['400 g', 340, '2000000000039']]],
  ]],
  ['Tea time', 'තේ වේලාව', 'தேநீர் நேரம்', [
    ['milk', 'pcs', 'Milk powder', 'කිරිපිටි', 'பால்மா', [['400 g', 1100, '2000000000046'], ['1 kg', 2650, '2000000000053']]],
    ['tea', 'pcs', 'Ceylon tea', 'තේ කොළ', 'தேயிலை', [['200 g', 480, '2000000000060']]],
    ['crackers', 'pcs', 'Cream crackers', 'ක්‍රීම් ක්‍රැකර්', 'கிரீம் கிராக்கர்', [['190 g', 240, '2000000000077']]],
  ]],
  ['Household', 'ගෙදර දොර', 'வீட்டுப் பொருட்கள்', [
    ['soap', 'pcs', 'Washing soap', 'රෙදි සෝදන සබන්', 'சலவை சோப்பு', [['110 g', 95, '2000000000084']]],
    ['matches', 'pcs', 'Matches', 'ගිනි පෙට්ටිය', 'தீப்பெட்டி', [['', 15, '2000000000091']]],
  ]],
]

const id = (kind: string, n: number) => `00000000-0000-4000-${kind}-${String(n).padStart(12, '0')}`

export const isSample = (productId: string) => productId.startsWith('00000000-0000-4000-b000-')

export async function seedSamples(db: PosDb) {
  await db.transaction('rw', [db.categories, db.products, db.variants, db.barcodes], async () => {
    if (await db.products.count()) return
    let p = 0, v = 0
    const kept = { archived_at: null, updated_at: new Date().toISOString() }
    for (const [s, [name, name_si, name_ta, list]] of shelves.entries()) {
      const category_id = id('a000', s + 1)
      await db.categories.add({ id: category_id, name, name_si, name_ta, sort: s, ...kept })
      for (const [key, unit, en, si, ta, variants, per = 1] of list) {
        const product_id = id('b000', ++p)
        await db.products.add({ id: product_id, category_id, unit, name: en, name_si: si, name_ta: ta, photo_path: `sample:${key}`, track_stock: true, on_grid: true, sort: p, ...kept })
        for (const [i, [label, rupees, barcode]] of variants.entries()) {
          const variant_id = id('9000', ++v)
          await db.variants.add({ id: variant_id, product_id, label, price_cents: rupees * 100, price_qty_milli: per * 1000, low_stock_milli: null, sort: i, ...kept })
          if (barcode) await db.barcodes.add({ barcode, variant_id, ...kept })
        }
      }
    }
  })
}
