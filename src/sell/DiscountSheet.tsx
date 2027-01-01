import { useState } from 'react'
import type { Discount } from '../lib/cart'
import { useLang } from '../lib/i18n'
import { parseFixed, percentOf, rs } from '../lib/money'
import { Keypad, Segments, useEntry } from '../ui/Keypad'
import { BigMoney } from '../ui/Money'
import { Sheet } from '../ui/Sheet'

export function DiscountSheet({ title, base, max, limitBp, current, onSet, onClose }: {
  title: string; base: number; max: number; limitBp: number; current: Discount | null
  onSet: (d: Discount | null) => void; onClose: () => void
}) {
  const { t } = useLang()
  const [kind, setKind] = useState<Discount['kind']>('percent')
  const entry = useEntry(2)
  const n = parseFixed(entry.text, 2)
  const off = n === null ? 0 : kind === 'percent' ? percentOf(base, n) : n
  const over = off > max
  const ok = n !== null && off > 0 && !over
  const make = (v: number): Discount => (kind === 'percent' ? { kind, bp: v } : { kind: 'amount', cents: v })
  const confirm = () => { if (ok) onSet(make(n)) }
  const quick = kind === 'percent' ? [250, 500, 1000] : [1000, 2000, 5000]
  const value = (v: number) => (kind === 'percent' ? percentOf(base, v) : v)
  return (
    <Sheet title={title} onClose={onClose} onKey={entry.onKey(confirm)}>
      <Segments value={kind} label={t('discount')} onChange={k => { setKind(k); entry.reset() }} options={[{ value: 'percent', label: t('percent') }, { value: 'amount', label: t('rupees') }]} />
      <div className="grid grid-cols-3 gap-2 my-3">
        {quick.map(q => <button key={q} className="chip" disabled={value(q) > max || value(q) === 0} onClick={() => onSet(make(q))}>{kind === 'percent' ? `${q / 100}%` : `Rs. ${q / 100}`}</button>)}
      </div>
      <div className="entry mb-1">
        <span className="text-title font-bold min-h-[1.4em]">{entry.text ? (kind === 'percent' ? `${entry.text}%` : `Rs. ${entry.text}`) : <span className="text-ink-soft font-normal text-body">{t('howMuch')}</span>}</span>
        <BigMoney cents={off} className="text-price" />
      </div>
      <p role="status" className={`min-h-[1.65em] mb-2 tabular-nums ${over ? 'text-danger font-semibold' : 'text-ink-soft'}`}>{over ? t('overMax', { pct: limitBp / 100 }) : t('maxDiscount', { max: rs(max) })}</p>
      <Keypad press={entry.press} places={2} />
      <div className="sheet-act">
      <button className="btn btn-main w-full" disabled={!ok} onClick={confirm}>{t('addDiscount')}</button>
      {current && <button className="btn w-full mt-2" onClick={() => onSet(null)}>{t('noDiscount')}</button>}
      </div>
    </Sheet>
  )
}
