import { useState } from 'react'
import { flushSync } from 'react-dom'
import type { Catalogue } from '../lib/catalogue'
import { db } from '../lib/db'
import { useLang } from '../lib/i18n'
import { beep, useScanner } from '../lib/scanner'
import type { Shop } from '../lib/shop'
import { countStock, parseQty, stockText, type Levels } from '../lib/stock'
import { shelfName } from '../products/ProductsScreen'
import { Sheet } from '../ui/Sheet'
import { signed } from './StockSheet'

const PAGE = 100

/** Walk along the shelves with the tablet. Numbers typed stay while you move from shelf to shelf. */
export function CountSheet({ shop, cat, levels, onClose, onSaved }: { shop: Shop; cat: Catalogue; levels: Levels; onClose: () => void; onSaved: () => void }) {
  const { t, lang } = useLang()
  const shelves = cat.categories.map(c => ({ id: c.id, name: shelfName(c, lang), list: cat.active.filter(p => p.row.category_id === c.id).flatMap(p => p.variants).filter(v => v.tracked) })).filter(s => s.list.length)
  const [shelf, setShelf] = useState(shelves[0]?.id ?? '')
  const [typed, setTyped] = useState<Record<string, string>>({})
  const [limit, setLimit] = useState(PAGE)
  const [tried, setTried] = useState(false)
  const [busy, setBusy] = useState(false)
  const [asking, setAsking] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  const filled = Object.entries(typed).filter(([, s]) => s.trim()).map(([id, s]) => ({ id, n: parseQty(s, cat.variant(id).unit) }))
  const go = (id: string) => {
    const v = cat.variant(id)
    flushSync(() => { setShelf(cat.product(v.productId).row.category_id); setLimit(Infinity) })
    const el = document.getElementById(`n-${id}`) as HTMLInputElement | null
    el?.scrollIntoView({ block: 'center' })
    el?.focus()
    el?.select()
  }
  useScanner(code => {
    const v = cat.barcode(code), ok = !!v?.tracked
    beep(ok)
    setProblem(ok ? null : t('scanUnknown', { code }))
    if (ok) go(v.id)
  })
  const save = async () => {
    setTried(true)
    setAsking(false)
    if (busy || !filled.length) return
    const wrong = filled.find(f => f.n === null)
    if (wrong) return go(wrong.id)
    setBusy(true)
    setProblem(null)
    try { await countStock(db, shop, filled.map(f => ({ variant_id: f.id, qty_milli: f.n! }))); onSaved() } catch (e) { console.error(e); setProblem(t('notSaved')); setBusy(false) }
  }
  const list = shelves.find(s => s.id === shelf)?.list ?? []

  return (
    <Sheet kind="sheet-wide" title={t('countTitle')} onClose={() => { if (busy) return; if (filled.length && !asking) setAsking(true); else onClose() }}>
      {!shelves.length ? <p className="py-6">{t('noProducts')}</p> : (
        <>
          <p className="text-ink-soft mb-3">{t('countHint')}</p>
          <label htmlFor="n-shelf" className="block font-semibold mb-1">{t('category')}</label>
          <select id="n-shelf" className="field mb-3" value={shelf} onChange={e => { setShelf(e.target.value); setLimit(PAGE) }}>{shelves.map(s => { const n = s.list.filter(v => typed[v.id]?.trim()).length; return <option key={s.id} value={s.id}>{s.name}{n ? ` (${n}/${s.list.length})` : ''}</option> })}</select>
          <ul>{list.slice(0, limit).map((v, i) => {
            const s = typed[v.id] ?? '', n = parseQty(s, v.unit), now = levels.get(v.id), bad = tried && !!s.trim() && n === null
            return (
              <li key={v.id} className="grid grid-cols-[minmax(0,1fr)_132px] items-center gap-3 border-t border-line py-2">
                <label htmlFor={`n-${v.id}`} className="min-w-0"><span className="block font-semibold break-words">{cat.fullName(v, lang)}</span>
                  <span id={`n-${v.id}-note`} className={`block text-small tabular-nums ${bad ? 'text-danger font-semibold' : 'text-ink-soft'}`}>{bad ? t(v.unit === 'kg' || v.unit === 'l' ? 'needQty' : 'needWhole') : now === undefined ? t('notCounted') : `${t('expected', { qty: stockText(now, v.unit) })}${n !== null && n !== now ? ` (${signed(n - now, v.unit)})` : ''}`}</span></label>
                <span className="flex items-center gap-2"><input id={`n-${v.id}`} className="field tabular-nums font-semibold" inputMode="decimal" autoComplete="off" enterKeyHint="next" value={s} aria-invalid={bad} aria-describedby={`n-${v.id}-note`} onChange={e => setTyped(o => ({ ...o, [v.id]: e.target.value }))}
                  onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); const next = list[i + 1]; if (next) document.getElementById(`n-${next.id}`)?.focus() } }} />{v.unit !== 'pcs' && <span className="text-small text-ink-soft w-6 flex-none">{v.unit}</span>}</span>
              </li>
            )
          })}</ul>
          {list.length > limit && <button className="btn w-full mt-2" onClick={() => setLimit(l => l + PAGE)}>{t('showMore')} ({list.length - limit})</button>}
          <div className="sheet-act">
            {problem && <p className="note-bad mb-2" role="alert">{problem}</p>}
            {asking ? (
              <div role="alertdialog" aria-label={t('leaveAsk')}><p className="font-semibold mb-2">{t('leaveAsk')}</p>
                <div className="grid grid-cols-2 gap-2"><button className="btn min-h-key" autoFocus onClick={() => setAsking(false)}>{t('keepEditing')}</button><button className="btn min-h-key text-danger" onClick={onClose}>{t('dropChanges')}</button></div></div>
            ) : <button className="btn btn-main w-full" disabled={busy || !filled.length} onClick={() => void save()}>{t('countSave', { n: filled.length })}</button>}
          </div>
        </>
      )}
    </Sheet>
  )
}
