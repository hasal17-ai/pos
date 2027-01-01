import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { isSample } from '../data/samples'
import type { Catalogue, Product } from '../lib/catalogue'
import { db } from '../lib/db'
import { useLang } from '../lib/i18n'
import { amount, perText } from '../lib/money'
import { hideProducts } from '../lib/products'
import { beep, useScanner } from '../lib/scanner'
import type { Shop } from '../lib/shop'
import { CameraSheet } from '../sell/CameraSheet'
import { Icon, ProductArt } from '../ui/art'
import { CsvSheet } from './CsvSheet'
import { ProductSheet } from './ProductSheet'
import { ShelvesSheet } from './ShelvesSheet'

type Open = { kind: 'product'; product?: Product; code?: string } | { kind: 'csv' } | { kind: 'shelves' } | { kind: 'camera' }
interface Toast { text: string; bad?: boolean; undo?: () => void }
const PAGE = 80

/** The price list. Owner only once accounts exist; the practice shop has one person. */
export default function ProductsScreen({ shop, cat, newCode, reload, onBack }: { shop: Shop; cat: Catalogue; newCode?: string; reload: () => Promise<void>; onBack: () => void }) {
  const { t, lang } = useLang()
  const [open, setOpen] = useState<Open | null>(newCode ? { kind: 'product', code: newCode } : null)
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(PAGE)
  const [showHidden, setShowHidden] = useState(false)
  const [toast, setToast] = useState<Toast | null>(null)
  const search = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), toast.undo ? 7000 : 4000)
    return () => clearTimeout(timer)
  }, [toast])
  const find = (code: string) => {
    const v = cat.barcode(code)
    beep(!!v)
    setQuery('')
    setOpen({ kind: 'product', ...(v ? { product: cat.product(v.productId) } : { code }) })
  }
  useScanner(code => {
    // An open product takes the scan itself.
    if (!open || open.kind === 'camera') find(code)
    else if (open.kind !== 'product') beep(false)
  })
  useEffect(() => {
    const f = (e: KeyboardEvent) => { if (e.key === 'F2' && !document.querySelector('dialog[open]')) { e.preventDefault(); search.current?.focus(); search.current?.select() } }
    window.addEventListener('keydown', f)
    return () => window.removeEventListener('keydown', f)
  }, [])

  const hide = async (ids: string[], on: boolean, text: string) => {
    try {
      await hideProducts(db, ids, on)
      await reload()
      setOpen(null)
      setToast({ text, undo: on ? () => void hide(ids, false, t('undo')).then(() => setToast(null)) : undefined })
    } catch (e) { console.error(e); setToast({ text: t('notSaved'), bad: true }) }
  }

  const groups = useMemo(() => {
    const q = query.trim()
    if (q) { const v = cat.barcode(q); return [{ id: 'results', name: '', list: v ? [cat.product(v.productId)] : cat.search(q) }] }
    const known = new Set(cat.categories.map(c => c.id))
    const all = cat.categories.map(c => ({ id: c.id, name: shelfName(c, lang), list: cat.active.filter(p => p.row.category_id === c.id) }))
    return [...all, { id: 'none', name: '', list: cat.active.filter(p => !known.has(p.row.category_id)) }].filter(g => g.list.length)
  }, [cat, query, lang])
  const samples = cat.active.filter(p => isSample(p.row.id)).map(p => p.row.id)
  const found = groups.reduce((a, g) => a + g.list.length, 0)
  let room = limit
  const edit = (product: Product) => setOpen({ kind: 'product', product })

  return (
    <div className="flex flex-col h-[100dvh] pt-[env(safe-area-inset-top)]">
      <header className="flex items-center gap-2 px-3 sm:px-4 pt-3">
        <button className="btn px-3" onClick={onBack} aria-label={t('backToSell')} title={t('backToSell')}><Icon name="left" /></button>
        <h1 className="text-title flex-1 min-w-0 truncate">{t('products')}</h1>
        <button className="btn btn-main hidden sm:inline-flex min-h-tap" onClick={() => setOpen({ kind: 'product' })}><Icon name="plus" />{t('addProduct')}</button>
      </header>
      <div className="flex gap-2 px-3 sm:px-4 pt-3">
        <div className="flex-1 min-w-0 flex items-center gap-2 pl-3 rounded-control bg-counter focus-within:outline focus-within:outline-[3px] focus-within:outline-accent" style={{ border: '1.5px solid var(--edge)' }}>
          <Icon name="search" />
          <input ref={search} type="text" inputMode="search" autoComplete="off" spellCheck={false} value={query} placeholder={t('searchProducts')} aria-label={t('searchProducts')} onChange={e => { setQuery(e.target.value); setLimit(PAGE) }}
            onKeyDown={e => { if (e.key === 'Enter' && groups[0]?.list[0] && query.trim()) edit(groups[0].list[0]); else if (e.key === 'Escape') setQuery('') }}
            className="flex-1 min-w-0 min-h-[50px] bg-transparent outline-none placeholder:text-ink-soft placeholder:opacity-100" />
          {query && <button className="min-h-tap min-w-tap grid place-items-center" aria-label={t('clearSearch')} onClick={() => { setQuery(''); search.current?.focus() }}><Icon name="close" /></button>}
        </div>
        <button className="btn px-3" aria-label={t('camera')} title={t('camera')} onClick={() => setOpen({ kind: 'camera' })}><Icon name="camera" /></button>
      </div>
      <div className="flex flex-wrap gap-2 px-3 sm:px-4 pt-2 pb-1">
        <button className="btn" onClick={() => setOpen({ kind: 'shelves' })}><Icon name="shelves" />{t('shelves')}</button>
        <button className="btn" onClick={() => setOpen({ kind: 'csv' })}><Icon name="sheet" />{t('csv')}</button>
      </div>

      <main className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 sm:px-4 pb-6">
        {samples.length > 0 && !query && (
          <p className="mt-2 flex flex-wrap items-center gap-x-4 text-small text-ink-soft">{t('samplesNote', { n: samples.length })}
            <button className="min-h-tap font-semibold underline text-ink" onClick={() => void hide(samples, true, t('samplesGone'))}>{t('samplesHide')}</button></p>
        )}
        {!found && (query
          ? <div className="py-10 max-w-md"><h2 className="text-title break-words">{t('noResults', { q: query })}</h2><p className="text-ink-soft mt-1">{t('noResultsHint')}</p></div>
          : <div className="py-10 max-w-md"><h2 className="text-title">{t('noProducts')}</h2><p className="text-ink-soft mt-1">{t('noProductsHint')}</p></div>)}
        {groups.map(g => {
          const list = g.list.slice(0, Math.max(0, room))
          room -= list.length
          return list.length > 0 && (
            <section key={g.id} className="pt-4">
              {g.name && <h2 className="text-price mb-1">{g.name}</h2>}
              <div className="ledger">{list.map(p => <Entry key={p.row.id} product={p} name={cat.name(p, lang)} onClick={() => edit(p)} />)}</div>
            </section>
          )
        })}
        {found > limit && <button className="btn w-full mt-4" onClick={() => setLimit(l => l + PAGE * 3)}>{t('showMore')} ({found - limit})</button>}
        {cat.hidden.length > 0 && !query && (
          <section className="pt-6">
            <button className="btn" aria-expanded={showHidden} onClick={() => setShowHidden(s => !s)}>{t('offSale', { n: cat.hidden.length })}</button>
            {showHidden && <ul className="mt-2">{cat.hidden.map(p => (
              <li key={p.row.id} className="flex items-center justify-between gap-3 border-b border-line py-2"><span className="min-w-0 text-ink-soft">{cat.name(p, lang)}</span>
                <button className="btn" onClick={() => void hide([p.row.id], false, t('prodSaved', { name: cat.name(p, lang) }))}>{t('sellAgain')}</button></li>
            ))}</ul>}
          </section>
        )}
      </main>
      <div className="sm:hidden p-3 pb-[max(12px,env(safe-area-inset-bottom))] border-t border-line bg-counter"><button className="btn btn-main w-full" onClick={() => setOpen({ kind: 'product' })}><Icon name="plus" />{t('addProduct')}</button></div>

      {open?.kind === 'product' && <ProductSheet key={open.product?.row.id ?? 'new'} product={open.product} code={open.code} shop={shop} cat={cat} onClose={() => setOpen(null)}
        onSaved={async name => { await reload(); setOpen(null); setToast({ text: t('prodSaved', { name }) }) }} onHide={p => void hide([p.row.id], true, t('hiddenOne', { name: cat.name(p, lang) }))} />}
      {open?.kind === 'shelves' && <ShelvesSheet cat={cat} reload={reload} onClose={() => setOpen(null)} />}
      {open?.kind === 'csv' && <CsvSheet shop={shop} cat={cat} onClose={() => setOpen(null)} onSaved={async n => { await reload(); setOpen(null); setToast({ text: t('csvDone', { n }) }) }} />}
      {open?.kind === 'camera' && <CameraSheet note={null} onCode={find} onClose={() => setOpen(null)} />}
      {toast && createPortal(
        <div className={`toast ${toast.bad ? 'toast-bad' : ''}`} role={toast.bad ? 'alert' : 'status'}><span className="flex-1 py-2 pr-2">{toast.text}</span>{toast.undo && <button className="min-h-tap px-3 font-bold underline" onClick={toast.undo}>{t('undo')}</button>}</div>,
        (open && document.querySelector('dialog[open]')) || document.body)}
    </div>
  )
}

export const shelfName = (c: { name: string; name_si: string | null; name_ta: string | null }, lang: string) => (lang === 'si' && c.name_si) || (lang === 'ta' && c.name_ta) || c.name

function Entry({ product, name, onClick }: { product: Product; name: string; onClick: () => void }) {
  const one = product.variants.length === 1 ? product.variants[0]! : null
  return (
    <button onClick={onClick} data-product={product.row.id}>
      <span className="thumb"><ProductArt photo={product.row.photo_path} unit={product.row.unit} /></span>
      <span className="min-w-0"><span className="block font-semibold break-words">{name}{one?.label && <span className="font-normal"> {one.label}</span>}</span></span>
      <span className="text-right tabular-nums">
        {product.variants.map(v => <span key={v.id} className="block"><span className="text-small text-ink-soft">{one ? '' : `${v.label} `}</span><strong>{amount(v.priceCents)}</strong><span className="text-small text-ink-soft">{perText(v.unit, v.priceQtyMilli)}</span></span>)}
      </span>
    </button>
  )
}
