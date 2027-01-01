import { useState } from 'react'
import type { Variant } from '../lib/catalogue'
import { MAX_QTY_MILLI } from '../lib/cart'
import { useLang } from '../lib/i18n'
import { lineGross, parseFixed, perText, qtyForAmount, qtyText, rs, type Unit } from '../lib/money'
import { BigMoney } from '../ui/Money'
import { Keypad, Segments, useEntry } from '../ui/Keypad'
import { Sheet } from '../ui/Sheet'

type Mode = 'whole' | 'small' | 'rs'
const quick: Record<Unit, number[]> = {
  pcs: [2000, 3000, 5000, 6000, 10000, 12000],
  kg: [100, 250, 500, 1000, 2000, 5000],
  l: [100, 250, 500, 750, 1000, 2000],
  g: [50000, 100000, 200000, 250000, 500000, 1000000],
  ml: [50000, 100000, 200000, 250000, 500000, 1000000],
}
const smallName: Partial<Record<Unit, string>> = { kg: 'g', l: 'ml' }

/** Asks how much. Used to add loose goods, and to change the quantity of any line. */
export function QtySheet({ name, unit, price, current, onSet, onRemove, onDiscount, onClose }: {
  name: string; unit: Unit; price: Pick<Variant, 'priceCents' | 'priceQtyMilli'>; current?: number
  onSet: (qtyMilli: number) => void; onRemove?: () => void; onDiscount?: () => void; onClose: () => void
}) {
  const { t } = useLang()
  const small = smallName[unit]
  const [mode, setMode] = useState<Mode>(small ? 'small' : 'whole')
  const places = mode === 'rs' ? 2 : mode === 'whole' && small ? 3 : 0
  const entry = useEntry(places)

  const n = parseFixed(entry.text, places)
  const qty = n === null ? null : mode === 'rs' ? qtyForAmount(n, price.priceCents, price.priceQtyMilli) : mode === 'whole' && !small ? n * 1000 : n
  const ok = qty !== null && qty > 0 && qty <= (unit === 'g' || unit === 'ml' ? MAX_QTY_MILLI * 10 : MAX_QTY_MILLI)
  const shown = ok ? qty : (entry.text === '' && current) || 0
  const confirm = () => { if (ok) onSet(qty) }

  const options: { value: Mode; label: string }[] = [
    ...(small ? [{ value: 'small' as const, label: small }] : []),
    { value: 'whole', label: unit }, { value: 'rs', label: t('byAmount') },
  ]
  return (
    <Sheet title={name} onClose={onClose} onKey={entry.onKey(confirm)}>
      <p className="text-ink-soft tabular-nums mb-3">{rs(price.priceCents)}{perText(unit, price.priceQtyMilli) && ` ${perText(unit, price.priceQtyMilli)}`}</p>
      <div className="grid grid-cols-3 gap-2 mb-4">
        {quick[unit].map(q => <button key={q} className="chip" onClick={() => onSet(q)}>{qtyText(q, unit)}</button>)}
      </div>
      {unit !== 'pcs' && <Segments value={mode} options={options} label={t('howMuch')} onChange={m => { setMode(m); entry.reset() }} />}
      <div className="entry my-2">
        <span className="text-title font-bold min-h-[1.4em]">{entry.text ? `${mode === 'rs' ? 'Rs. ' : ''}${entry.text}${mode === 'rs' || unit === 'pcs' ? '' : ` ${mode === 'small' ? small : unit}`}` : <span className="text-ink-soft font-normal text-body">{t('howMuch')}</span>}</span>
        <span className="text-right">
          {mode === 'rs' && shown > 0 && <span className="block text-small">{qtyText(shown, unit)}</span>}
          <BigMoney cents={lineGross(price.priceCents, shown, price.priceQtyMilli)} className="text-price" />
        </span>
      </div>
      <Keypad press={entry.press} places={places} />
      <div className="sheet-act">
      <button className="btn btn-main w-full" disabled={!ok} onClick={confirm}>{current === undefined ? t('add') : t('save')}</button>
      {onRemove && (
        <div className="grid grid-cols-2 gap-2 mt-2">
          <button className="btn" onClick={onDiscount}>{t('discount')}</button>
          <button className="btn text-danger" onClick={onRemove}>{t('remove')}</button>
        </div>
      )}
      </div>
    </Sheet>
  )
}
