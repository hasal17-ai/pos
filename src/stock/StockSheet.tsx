import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { flushSync } from 'react-dom'
import type { Catalogue, Variant } from '../lib/catalogue'
import { db } from '../lib/db'
import { useLang, type Strings } from '../lib/i18n'
import { when } from '../lib/receipt'
import type { Shop } from '../lib/shop'
import { countStock, history, lossReasons, NotEnough, parseQty, stockText, takeOut, type LossReason, type StockReason } from '../lib/stock'
import { Icon } from '../ui/art'
import { Group, TextField } from '../ui/Fields'
import { Segments } from '../ui/Keypad'
import { Sheet } from '../ui/Sheet'

export const reasonKey: Record<StockReason, keyof Strings> = {
  opening: 'rOpening', received: 'rReceived', sale: 'rSale', void: 'rVoid', refund: 'rRefund', damaged: 'rDamaged', expired: 'rExpired', own_use: 'rOwnUse', lost: 'rLost', count: 'rCount',
}
export const signed = (milli: number, unit: Variant['unit']) => (milli > 0 ? '+' : '') + stockText(milli, unit)

/** One size: how much there is, where it went, and the ways to put it right. */
export function StockSheet({ variant: v, shop, cat, level, onClose, onSaved, onReceive, onEdit }: {
  variant: Variant; shop: Shop; cat: Catalogue; level: number | undefined; onClose: () => void; onSaved: () => void; onReceive: () => void; onEdit: () => void
}) {
  const { t, lang } = useLang()
  const [mode, setMode] = useState<'count' | 'out' | null>(level === undefined ? 'count' : null)
  const [qty, setQty] = useState('')
  const [reason, setReason] = useState<LossReason | null>(null)
  const [note, setNote] = useState('')
  const [tried, setTried] = useState(false)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const moves = useLiveQuery(() => history(db, v.id), [v.id])

  const n = parseQty(qty, v.unit), whole = v.unit === 'kg' || v.unit === 'l' ? 'needQty' : 'needWhole'
  const tooMuch = mode === 'out' && n !== null && n > Math.max(0, level ?? 0)
  const bad = tooMuch ? t('onlyHave', { qty: stockText(Math.max(0, level ?? 0), v.unit) }) : tried && (n === null || (mode === 'out' && n === 0)) ? t(whole) : undefined
  const turn = (m: 'count' | 'out') => { flushSync(() => { setMode(m); setQty(''); setTried(false); setProblem(null) }); document.getElementById('k-qty')?.focus() }
  const save = async () => {
    setTried(true)
    if (busy || n === null || tooMuch || (mode === 'out' && (!n || !reason))) return
    setBusy(true)
    setProblem(null)
    try {
      if (mode === 'out') await takeOut(db, shop, v.id, n, reason!, note.trim())
      else await countStock(db, shop, [{ variant_id: v.id, qty_milli: n }], note.trim())
      onSaved()
    } catch (e) {
      console.error(e)
      setProblem(e instanceof NotEnough ? t('onlyHave', { qty: stockText(Math.max(0, level ?? 0), v.unit) }) : t('notSaved'))
      setBusy(false)
    }
  }
  const diff = mode === 'count' && level !== undefined && n !== null ? n - level : null

  return (
    <Sheet title={cat.fullName(v, lang)} onClose={onClose} onKey={e => { if (e.key === 'Enter' && e.target instanceof HTMLInputElement && mode) { e.preventDefault(); void save() } }}>
      {v.tracked ? (
        <>
          <p className="flex items-baseline justify-between gap-3 mb-3"><span className="text-ink-soft">{t('inStock')}</span><strong className="text-title tabular-nums">{level === undefined ? <span className="text-price">{t('notCounted')}</span> : stockText(level, v.unit)}</strong></p>
          <div className="grid grid-cols-2 gap-2">
            <button className="btn col-span-2" onClick={onReceive}><Icon name="plus" />{t('receive')}</button>
            <button className="btn" aria-pressed={mode === 'count'} style={mode === 'count' ? { borderWidth: 2, borderColor: 'var(--ink)' } : undefined} onClick={() => turn('count')}><Icon name="check" />{t('count')}</button>
            <button className="btn" disabled={!level || level <= 0} aria-pressed={mode === 'out'} style={mode === 'out' ? { borderWidth: 2, borderColor: 'var(--ink)' } : undefined} onClick={() => turn('out')}><Icon name="minus" />{t('takeOut')}</button>
          </div>
          {mode && (
            <div className="mt-4">
              {mode === 'out' && (
                <>
                  <p className="text-small text-ink-soft mb-2">{t('takeOutHint')}</p>
                  <h3 className="font-ui text-body font-semibold mb-1">{t('why')}</h3>
                  <div className="mb-3"><Segments value={reason ?? ('' as LossReason)} label={t('why')} options={lossReasons.map(r => ({ value: r, label: t(reasonKey[r]) }))} onChange={setReason} />{tried && !reason && <p className="note-bad" role="alert">{t('chooseBtn')}</p>}</div>
                </>
              )}
              <TextField id="k-qty" money label={mode === 'out' ? (v.unit === 'pcs' ? t('quantity') : t('qtyUnit', { unit: v.unit })) : v.unit === 'pcs' ? t('countNow') : t('countNowUnit', { unit: v.unit })} value={qty} bad={bad}
                note={diff === null ? undefined : diff === 0 ? t('countSame') : t('countDiff', { diff: signed(diff, v.unit) })} onChange={setQty} />
              <TextField id="k-note" label={t('noteOpt')} value={note} max={120} onChange={setNote} />
              {problem && <p className="note-bad mb-2" role="alert">{problem}</p>}
              <button className="btn btn-main w-full" disabled={busy} onClick={() => void save()}>{t('save')}</button>
            </div>
          )}
        </>
      ) : <p className="text-ink-soft">{t('trackHint')}</p>}

      {!!moves?.length && (
        <Group title={t('stockHistory')}>
          <ul className="tabular-nums">{moves.map(m => (
            <li key={m.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 border-t border-line py-2">
              <span className="font-semibold">{t(reasonKey[m.reason])}</span><strong>{signed(m.qty_milli, v.unit)}</strong>
              <span className="text-small text-ink-soft col-span-2 break-words">{when(m.occurred_at)}{m.note && `, ${m.note}`}</span>
            </li>
          ))}</ul>
        </Group>
      )}
      <button className="btn w-full mt-5" onClick={onEdit}><Icon name="pen" />{t('editThis')}</button>
    </Sheet>
  )
}
