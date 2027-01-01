import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useRef, useState } from 'react'
import type { Catalogue, Variant } from '../lib/catalogue'
import { exportStockCsv } from '../lib/csv'
import { db } from '../lib/db'
import { useLang } from '../lib/i18n'
import { rs } from '../lib/money'
import { loadCosts } from '../lib/products'
import { beep, useScanner } from '../lib/scanner'
import type { Shop } from '../lib/shop'
import { isLow, stockText, stockValue, useStock } from '../lib/stock'
import { download } from '../products/CsvSheet'
import { ProductSheet } from '../products/ProductSheet'
import { shelfName } from '../products/ProductsScreen'
import { CameraSheet } from '../sell/CameraSheet'
import { Icon, ProductArt } from '../ui/art'
import { Segments } from '../ui/Keypad'
import { SearchBar } from '../ui/SearchBar'
import { ToastBar, type Toast } from '../ui/Toast'
import { CountSheet } from './CountSheet'
import { ReceiveSheet } from './ReceiveSheet'
import { StockSheet } from './StockSheet'

type Open = { kind: 'item'; id: string } | { kind: 'receive'; id?: string } | { kind: 'count' } | { kind: 'camera' } | { kind: 'edit'; id: string }
type View = 'low' | 'all' | 'new'
const PAGE = 80

/** What is on the shelves. Owner only once accounts exist. */
export default function StockScreen({ shop, cat, reload, onBack }: { shop: Shop; cat: Catalogue; reload: () => Promise<void>; onBack: () => void }) {
  const { t, lang } = useLang()
  const { levels, low } = useStock(cat)
  const costs = useLiveQuery(() => loadCosts(db), [])
  const [view, setView] = useState<View | null>(null)
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(PAGE)
  const [open, setOpen] = useState<Open | null>(null)
  const [toast, setToast] = useState<Toast | null>(null)
  const search = useRef<HTMLInputElement>(null)

  const all = useMemo(() => cat.active.flatMap(p => p.variants).filter(v => v.tracked), [cat])
  const fresh = all.filter(v => !levels.has(v.id))
  const shown: View = view ?? (low.length ? 'low' : 'all')
  const find = (code: string) => {
    const v = cat.barcode(code)
    beep(!!v)
    if (v) { setQuery(''); setOpen({ kind: 'item', id: v.id }) }
    else { setOpen(null); setToast({ text: t('scanUnknown', { code }), bad: true }) }
  }
  useScanner(code => { if (!open || open.kind === 'camera' || open.kind === 'item') find(code); else beep(false) })

  const groups = useMemo(() => {
    const q = query.trim(), code = q && cat.barcode(q)
    if (q) return [{ id: 'results', name: '', list: code ? [code] : cat.search(q).flatMap(p => p.variants) }]
    if (shown === 'low') return [{ id: 'low', name: '', list: low }]
    const pool = new Set((shown === 'new' ? fresh : all).map(v => v.id))
    const byShelf = new Map<string, Variant[]>()
    for (const p of cat.active) byShelf.set(p.row.category_id, [...(byShelf.get(p.row.category_id) ?? []), ...p.variants.filter(v => pool.has(v.id))])
    return cat.categories.map(c => ({ id: c.id, name: shelfName(c, lang), list: byShelf.get(c.id) ?? [] })).filter(g => g.list.length)
  }, [cat, query, shown, low, all, levels, lang]) // eslint-disable-line react-hooks/exhaustive-deps
  const found = groups.reduce((a, g) => a + g.list.length, 0)
  const worth = costs && stockValue(cat, levels, costs)
  const close = () => setOpen(null)
  const saved = () => { setOpen(null); setToast({ text: t('received') }) }
  const item = open && 'id' in open && open.id && cat.has(open.id) ? cat.variant(open.id) : undefined
  let room = limit

  return (
    <div className="flex flex-col h-[100dvh] pt-[env(safe-area-inset-top)]">
      <header className="flex items-center gap-2 px-3 sm:px-4 pt-3">
        <button className="btn px-3" onClick={onBack} aria-label={t('backToSell')} title={t('backToSell')}><Icon name="left" /></button>
        <h1 className="text-title flex-1 min-w-0 truncate">{t('stock')}</h1>
        <div className="hidden sm:flex gap-2">
          <button className="btn" onClick={() => setOpen({ kind: 'count' })}><Icon name="check" />{t('count')}</button>
          <button className="btn btn-main min-h-tap" onClick={() => setOpen({ kind: 'receive' })}><Icon name="plus" />{t('receive')}</button>
        </div>
      </header>
      <SearchBar inputRef={search} value={query} label={t('searchProducts')} onChange={q => { setQuery(q); setLimit(PAGE) }} onEnter={() => { const v = groups[0]?.list[0]; if (v && query.trim()) setOpen({ kind: 'item', id: v.id }) }} onCamera={() => setOpen({ kind: 'camera' })} />
      {!query && <div className="px-3 sm:px-4 pt-2 max-w-xl"><Segments<View> value={shown} label={t('stock')} onChange={v => { setView(v); setLimit(PAGE) }} options={[{ value: 'low', label: t('stockLow', { n: low.length }) }, { value: 'all', label: t('stockAll') }, { value: 'new', label: t('stockNew', { n: fresh.length }) }]} /></div>}

      <main className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 sm:px-4 pb-6">
        {!query && shown !== 'low' && all.length > 0 && !levels.size && <p className="mt-3 max-w-xl">{t('startCount')}</p>}
        {!found && (
          <div className="py-10 max-w-md">
            <h2 className="text-title break-words">{query ? t('noResults', { q: query }) : t(shown === 'low' ? 'nothingLow' : shown === 'new' && all.length ? 'allCounted' : 'noProducts')}</h2>
            {(query || shown === 'low') && <p className="text-ink-soft mt-1">{t(query ? 'noResultsHint' : 'nothingLowHint')}</p>}
          </div>
        )}
        {groups.map(g => {
          const list = g.list.slice(0, Math.max(0, room))
          room -= list.length
          return list.length > 0 && (
            <section key={g.id} className="pt-4">
              {g.name && <h2 className="text-price mb-1">{g.name}</h2>}
              <div className="ledger">{list.map(v => {
                const n = levels.get(v.id), bad = isLow(v, levels)
                return (
                  <button key={v.id} onClick={() => setOpen({ kind: 'item', id: v.id })}>
                    <span className="thumb"><ProductArt photo={cat.product(v.productId).row.photo_path} unit={v.unit} /></span>
                    <span className="min-w-0 font-semibold break-words">{cat.fullName(v, lang)}</span>
                    <span className="text-right tabular-nums">
                      {!v.tracked || n === undefined ? <span className="text-small text-ink-soft">{t('notCounted')}</span> : <strong className={bad ? 'mark' : ''}>{n === 0 ? t('stockNone') : stockText(n, v.unit)}</strong>}
                      {n !== undefined && v.lowMilli !== null && <span className="block text-small text-ink-soft">{t('warnAt', { qty: stockText(v.lowMilli, v.unit) })}</span>}
                    </span>
                  </button>
                )
              })}</div>
            </section>
          )
        })}
        {found > limit && <button className="btn w-full mt-4" onClick={() => setLimit(l => l + PAGE * 3)}>{t('showMore')} ({found - limit})</button>}
        {!query && levels.size > 0 && (
          <footer className="pt-6 flex flex-wrap items-center gap-x-6 gap-y-2">
            {worth && worth.cents > 0 && <p className="tabular-nums">{t('stockWorth', { amt: rs(worth.cents) })}{worth.unpriced > 0 && <span className="text-ink-soft">, {t('stockUnpriced', { n: worth.unpriced })}</span>}</p>}
            <button className="btn" onClick={async () => download(`stock-${new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo' }).format(new Date())}.csv`, exportStockCsv(cat, await loadCosts(db), levels))}><Icon name="sheet" />{t('stockFile')}</button>
          </footer>
        )}
      </main>
      <div className="sm:hidden grid grid-cols-2 gap-2 p-3 pb-[max(12px,env(safe-area-inset-bottom))] border-t border-line bg-counter">
        <button className="btn min-h-key" onClick={() => setOpen({ kind: 'count' })}><Icon name="check" />{t('count')}</button>
        <button className="btn btn-main px-2" onClick={() => setOpen({ kind: 'receive' })}><Icon name="plus" />{t('receive')}</button>
      </div>

      {open?.kind === 'item' && item && <StockSheet key={item.id} variant={item} shop={shop} cat={cat} level={levels.get(item.id)} onClose={close} onSaved={saved} onReceive={() => setOpen({ kind: 'receive', id: item.id })} onEdit={() => setOpen({ kind: 'edit', id: item.id })} />}
      {open?.kind === 'receive' && <ReceiveSheet shop={shop} cat={cat} first={item} onClose={close} onSaved={saved} />}
      {open?.kind === 'count' && <CountSheet shop={shop} cat={cat} levels={levels} onClose={close} onSaved={saved} />}
      {open?.kind === 'camera' && <CameraSheet note={null} onCode={find} onClose={close} />}
      {open?.kind === 'edit' && item && <ProductSheet product={cat.product(item.productId)} shop={shop} cat={cat} onClose={close} onSaved={async name => { await reload(); setOpen(null); setToast({ text: t('prodSaved', { name }) }) }} />}
      <ToastBar toast={toast} inSheet={!!open} done={() => setToast(null)} />
    </div>
  )
}
