import { useRef, useState } from 'react'
import { newId } from '../lib/db'
import { useLang } from '../lib/i18n'
import { cashGuesses, parseFixed, rs, rsShort } from '../lib/money'
import { due, take, type Method, type Payment, type Taken } from '../lib/payment'
import { Icon } from '../ui/art'
import { Keypad, Segments, useEntry } from '../ui/Keypad'
import { BigMoney } from '../ui/Money'
import { Sheet } from '../ui/Sheet'

/**
 * One tap finishes the common case: the customer's note, or Exact. Entering less than the bill
 * splits it, so there is no separate split mode to learn.
 */
export function PaySheet({ total, cashStep, onSave, onClose }: {
  total: number; cashStep: number; onSave: (saleId: string, r: Taken) => Promise<void>; onClose: () => void
}) {
  const { t } = useLang()
  const saleId = useRef(newId()) // fixed for this payment, so a double tap cannot save two bills
  const busy = useRef(false)
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState<Taken | null>(null)
  const [paid, setPaid] = useState<Payment[]>([])
  const [method, setMethod] = useState<Method>('cash')
  const [reference, setReference] = useState('')
  const entry = useEntry(2)

  const d = due(total, paid, cashStep)
  const owed = method === 'cash' ? d.cash : d.exact
  const typed = entry.text === '' ? null : parseFixed(entry.text, 2)
  const given = entry.text === '' ? owed : typed
  const result = given === null ? null : take(total, paid, method, given, cashStep, 'preview')
  const tooMuch = method !== 'cash' && given !== null && given > d.exact

  const finish = async (r: Taken) => {
    if (busy.current) return
    busy.current = true
    setSaving(true)
    setFailed(null)
    try {
      await onSave(saleId.current, r)
    } catch (e) {
      console.error(e)
      busy.current = false
      setSaving(false)
      setFailed(r)
    }
  }
  const pay = (amount: number | null) => {
    if (amount === null || busy.current) return
    const r = take(total, paid, method, amount, cashStep, newId(), reference.trim())
    if (!r) return
    if (r.done) return void finish(r)
    setPaid(r.payments)
    setReference('')
    entry.reset()
  }
  const label = !result || given === null ? t('pay')
    : !result.done ? t('takePart', { amt: rs(given), left: rs(due(total, result.payments, cashStep).exact) })
    : method === 'cash' ? t('takeCash', { amt: rs(given) }) : t(method === 'card' ? 'cardPaid' : 'qrPaid', { amt: rs(given) })

  return (
    <Sheet title={paid.length ? t('leftToPay') : t('toPay')} onClose={() => { if (!busy.current) onClose() }} onKey={entry.onKey(() => pay(given))} kind="sheet-pay">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 mb-2">
        <BigMoney cents={owed} className="text-[min(var(--text-total),13.4vw)] leading-none" />
        {method === 'cash' && d.cash !== d.exact && <span className="text-ink-soft text-small tabular-nums">{rs(d.exact)}. {t('rounded')}</span>}
      </div>
      {paid.length > 0 && (
        <ul aria-label={t('paidSoFar')} className="mb-3 border-t border-line">
          {paid.map(p => (
            <li key={p.id} className="flex items-center gap-3 border-b border-line tabular-nums">
              <Icon name="check" /><span className="flex-1">{t(p.method)}{p.reference && ` · ${p.reference}`}</span><strong>{rs(p.amount)}</strong>
              <button className="btn border-transparent bg-transparent" aria-label={`${t('remove')}: ${t(p.method)} ${rs(p.amount)}`} onClick={() => setPaid(paid.filter(x => x !== p))}><Icon name="close" /></button>
            </li>
          ))}
        </ul>
      )}
      <Segments value={method} label={t('pay')} onChange={m => { setMethod(m); entry.reset() }} options={[{ value: 'cash', label: t('cash') }, { value: 'card', label: t('card') }, { value: 'qr', label: t('qr') }]} />
      {method === 'cash' ? (
        <div className="grid grid-cols-3 gap-2 my-3">
          <button className="chip" disabled={saving} onClick={() => pay(d.cash)}>{t('exact')}</button>
          {cashGuesses(d.cash).map(n => <button key={n} className="chip" disabled={saving} onClick={() => pay(n)}>{rsShort(n)}</button>)}
        </div>
      ) : (
        <div className="my-3">
          <input className="field" value={reference} onChange={e => setReference(e.target.value)} maxLength={40} placeholder={t('reference')} aria-label={t('reference')} autoComplete="off" />
        </div>
      )}
      <div className="entry mb-1">
        <span className="text-title font-bold min-h-[1.4em]">{entry.text ? `Rs. ${entry.text}` : <span className="text-ink-soft font-normal text-body">{method === 'cash' ? t('cashGiven') : rs(owed)}</span>}</span>
        {method === 'cash' && entry.text && result?.done && <span className="text-right"><span className="text-small block">{t('change')}</span><BigMoney cents={result.change} className="text-price" /></span>}
      </div>
      <p className={`min-h-[1.65em] mb-2 text-small ${tooMuch ? 'text-danger font-semibold' : 'text-ink-soft'}`} role="status">{tooMuch ? t('tooMuch') : method === 'card' && result?.done ? t('checkMachine') : method === 'qr' && result?.done ? t('checkQr') : t('splitHint')}</p>
      <Keypad press={entry.press} places={2} />
      <div className="sheet-act">
      {failed && <p role="alert" className="mb-3 p-3 rounded-control bg-danger text-on-danger font-semibold">{t('saveFailed')}</p>}
      <button className="btn btn-main w-full tabular-nums" disabled={!result || saving} onClick={() => pay(given)}>{saving ? t('saving') : label}</button>
      </div>
    </Sheet>
  )
}
