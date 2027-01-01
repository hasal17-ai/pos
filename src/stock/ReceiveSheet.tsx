import { useLiveQuery } from 'dexie-react-hooks'
import { useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import type { Catalogue, Variant } from '../lib/catalogue'
import { db } from '../lib/db'
import { useLang } from '../lib/i18n'
import { amount, perText } from '../lib/money'
import { loadCosts, MAX_PRICE, parseMoney } from '../lib/products'
import { beep, useScanner } from '../lib/scanner'
import type { Shop } from '../lib/shop'
import { parseQty, receiveStock } from '../lib/stock'
import { CameraSheet } from '../sell/CameraSheet'
import { Icon } from '../ui/art'
import { TextField } from '../ui/Fields'
import { Sheet } from '../ui/Sheet'

interface Line { id: string; qty: string; cost: string }

/** A delivery: scan or search each product, type how many came, and save it all at once. */
export function ReceiveSheet({ shop, cat, first, onClose, onSaved }: { shop: Shop; cat: Catalogue; first?: Variant; onClose: () => void; onSaved: () => void }) {
  const { t, lang } = useLang()
  const costs = useLiveQuery(() => loadCosts(db), [])
  const [lines, setLines] = useState<Line[]>(first ? [{ id: first.id, qty: '', cost: '' }] : [])
  const [note, setNote] = useState('')
  const [query, setQuery] = useState('')
  const [tried, setTried] = useState(false)
  const [busy, setBusy] = useState(false)
  const [asking, setAsking] = useState(false)
  const [camera, setCamera] = useState<string | null>(null) // the message under the picture
  const [problem, setProblem] = useState<string | null>(null)
  const body = useRef<HTMLDivElement>(null)

  const set = (id: string, patch: Partial<Line>) => setLines(ls => ls.map(l => (l.id === id ? { ...l, ...patch } : l)))
  /** Scanning the same thing again means one more of it. */
  const add = (v: Variant, scanned: boolean) => {
    flushSync(() => {
      setQuery('')
      setProblem(null)
      setLines(ls => {
        const old = ls.find(l => l.id === v.id), one = scanned && v.unit === 'pcs'
        if (!old) return [{ id: v.id, qty: one ? '1' : '', cost: '' }, ...ls]
        const n = parseQty(old.qty || '0', v.unit)
        return one && n !== null ? ls.map(l => (l.id === v.id ? { ...l, qty: String(n / 1000 + 1) } : l)) : ls
      })
    })
    const el = document.getElementById(`in-${v.id}`) as HTMLInputElement | null
    if (el && !camera) { el.focus(); el.select() }
  }
  const scan = (code: string) => {
    const v = cat.barcode(code), ok = !!v?.tracked
    beep(ok)
    if (ok) { add(v, true); setCamera(c => c === null ? null : t('added', { name: cat.fullName(v, lang) })) }
    else { setProblem(t('scanUnknown', { code })); setCamera(c => c === null ? null : t('scanUnknown', { code })) }
  }
  useScanner(scan)

  const check = (l: Line) => {
    const v = cat.variant(l.id), qty = parseQty(l.qty, v.unit), cost = l.cost.trim() ? parseMoney(l.cost) : null
    return { v, qty, cost, badQty: !qty, badCost: !!l.cost.trim() && (cost === null || cost > MAX_PRICE) }
  }
  const save = async () => {
    flushSync(() => { setTried(true); setAsking(false) }) // drawn first, so the cursor is in the wrong field before the next key
    if (busy || !lines.length) return
    if (lines.some(l => { const c = check(l); return c.badQty || c.badCost })) return body.current?.querySelector<HTMLElement>('[aria-invalid=true]')?.focus()
    setBusy(true)
    setProblem(null)
    try {
      await receiveStock(db, shop, lines.map(l => { const c = check(l); return { variant_id: l.id, qty_milli: c.qty!, cost_cents: c.cost } }), note.trim())
      onSaved()
    } catch (e) { console.error(e); setProblem(t('notSaved')); setBusy(false) }
  }
  const dirty = lines.some(l => l.qty || l.cost) || !!note.trim()
  const close = () => { if (busy) return; if (dirty && !asking) setAsking(true); else onClose() }
  const results = query.trim() ? cat.search(query).flatMap(p => p.variants).filter(v => v.tracked).slice(0, 6) : []

  return (
    <Sheet kind="sheet-wide" title={t('receive')} onClose={close}>
      <div ref={body}>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
          <input className="field" autoComplete="off" spellCheck={false} value={query} placeholder={t('searchProducts')} aria-label={t('searchProducts')} onChange={e => setQuery(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && results[0]) { e.preventDefault(); add(results[0], false) } }} />
          <button className="btn px-3" aria-label={t('camera')} title={t('camera')} onClick={() => setCamera(t('camPoint'))}><Icon name="camera" /></button>
        </div>
        {results.length > 0 && <ul className="mt-1 rounded-control border border-edge">{results.map(v => <li key={v.id} className="border-t first:border-t-0 border-line"><button className="w-full min-h-tap px-3 text-left font-semibold" onClick={() => add(v, false)}>{cat.fullName(v, lang)}</button></li>)}</ul>}
        {query.trim() && !results.length && <p className="text-ink-soft mt-2">{t('noResults', { q: query })}</p>}
        {!lines.length && !query && <p className="text-ink-soft py-6">{t('receiveHint')}</p>}

        {lines.map(l => {
          const c = check(l), name = cat.fullName(c.v, lang), known = costs?.get(l.id)
          return (
            <fieldset key={l.id} className="border-t border-line pt-3 mt-3">
              <legend className="sr-only">{name}</legend>
              <div className="flex items-center justify-between gap-2"><strong className="min-w-0 break-words">{name}</strong><button className="btn px-3 border-transparent bg-transparent" aria-label={`${t('remove')}: ${name}`} title={t('remove')} onClick={() => setLines(ls => ls.filter(x => x.id !== l.id))}><Icon name="trash" /></button></div>
              <div className="grid grid-cols-2 gap-x-3 items-end">
                <TextField id={`in-${l.id}`} money label={c.v.unit === 'pcs' ? t('quantity') : t('qtyUnit', { unit: c.v.unit })} value={l.qty} bad={tried && c.badQty ? t('needQty') : undefined} onChange={qty => set(l.id, { qty })} />
                <TextField id={`cost-${l.id}`} money label={c.v.unit === 'pcs' && c.v.priceQtyMilli === 1000 ? t('costOne') : t('costPer', { per: perText(c.v.unit, c.v.priceQtyMilli).replace('/', '').trim() })} value={l.cost} hint={known === undefined ? '0.00' : amount(known)} bad={tried && c.badCost ? t('badCost') : undefined} onChange={cost => set(l.id, { cost })} />
              </div>
            </fieldset>
          )
        })}
        {lines.length > 0 && <div className="border-t border-line pt-3 mt-3"><TextField id="in-note" label={t('supplier')} value={note} max={120} onChange={setNote} /></div>}
      </div>
      <div className="sheet-act">
        {problem && <p className="note-bad mb-2" role="alert">{problem}</p>}
        {asking ? (
          <div role="alertdialog" aria-label={t('leaveAsk')}><p className="font-semibold mb-2">{t('leaveAsk')}</p>
            <div className="grid grid-cols-2 gap-2"><button className="btn min-h-key" autoFocus onClick={() => setAsking(false)}>{t('keepEditing')}</button><button className="btn min-h-key text-danger" onClick={onClose}>{t('dropChanges')}</button></div></div>
        ) : <button className="btn btn-main w-full" disabled={busy || !lines.length} onClick={() => void save()}>{t('receiveSave', { n: lines.length })}</button>}
      </div>
      {camera !== null && <CameraSheet note={camera} onCode={scan} onClose={() => setCamera(null)} />}
    </Sheet>
  )
}
