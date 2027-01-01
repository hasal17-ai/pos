import { memo } from 'react'
import type { Catalogue, Product } from '../lib/catalogue'
import { useLang } from '../lib/i18n'
import { amount, perText } from '../lib/money'
import { ProductArt } from '../ui/art'

const Item = memo(function Item({ product, name, count, onPick }: { product: Product; name: string; count: number; onPick: (p: Product) => void }) {
  const v = product.variants[0]!
  const many = product.variants.length > 1
  const price = `${amount(v.priceCents)}${perText(v.unit, v.priceQtyMilli)}`
  return (
    <button className="item" onClick={() => onPick(product)} aria-label={`${name}, Rs. ${price}`} data-product={product.row.id}>
      <span className="item-name">{name}{!many && v.label && <> <span className="font-normal whitespace-nowrap">{v.label}</span></>}</span>
      <ProductArt photo={product.row.photo_path} unit={product.row.unit} />
      <span className="item-tag tabular-nums">{amount(v.priceCents)}{many ? '+' : perText(v.unit, v.priceQtyMilli) && <small> {perText(v.unit, v.priceQtyMilli)}</small>}</span>
      {count > 0 && <span className="item-count tabular-nums" aria-hidden="true">{count}</span>}
    </button>
  )
})

export function ShelfRow({ products, cat, counts, onPick }: { products: Product[]; cat: Catalogue; counts: Map<string, number>; onPick: (p: Product) => void }) {
  const { lang } = useLang()
  return <div className="shelf">{products.map(p => <Item key={p.row.id} product={p} name={cat.name(p, lang)} count={counts.get(p.row.id) ?? 0} onPick={onPick} />)}</div>
}
