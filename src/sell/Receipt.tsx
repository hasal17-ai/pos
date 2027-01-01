import { useEffect, useRef } from 'react'
import type { Bill } from '../lib/cart'
import type { Catalogue } from '../lib/catalogue'
import { useLang } from '../lib/i18n'
import { amount, perText, qtyText } from '../lib/money'
import { Icon } from '../ui/art'
import { BigMoney } from '../ui/Money'

export interface LastSale { id: string; no: string; change: number; cash: boolean }
export interface ReceiptActions {
  editLine: (id: string) => void; lessOf: (id: string) => void; hold: () => void; discount: () => void; clear: () => void; pay: () => void
  print: () => void; send: () => void
}

/** Shown with the change, until the next item starts a new bill. */
export function LastActions({ actions }: { actions: ReceiptActions }) {
  const { t } = useLang()
  return (
    <div className="grid grid-cols-2 gap-2 mt-3">
      <button className="bill-btn bill-btn-line" onClick={actions.print}><Icon name="print" />{t('print')} <kbd className="kbd">F7</kbd></button>
      <button className="bill-btn bill-btn-line" onClick={actions.send}><Icon name="chat" />WhatsApp</button>
    </div>
  )
}

/** The cart is the receipt. `actions` is missing on the copy that tears off. */
export function Receipt({ shopName, billNo, bill, cat, last, actions }: {
  shopName: string; billNo: string; bill: Bill; cat: Catalogue; last?: LastSale | null; actions?: ReceiptActions
}) {
  const { t, lang } = useLang()
  const list = useRef<HTMLUListElement>(null)
  const count = bill.lines.length
  const before = useRef(count)
  useEffect(() => {
    if (count > before.current) list.current?.scrollTo({ top: list.current.scrollHeight })
    before.current = count
  }, [count])
  const off = bill.lineDiscounts + bill.billDiscount

  return (
    <div className="bill">
      <header className="flex items-center pb-2 mb-1" style={{ borderBottom: '1.5px dashed var(--receipt-soft)' }}>
        <div className="flex-1 min-w-0">
          <strong className="block font-display text-[1.5rem] leading-tight">{shopName}</strong>
          <span className="text-receipt-soft text-small tabular-nums">{t('bill')} {billNo}</span>
        </div>
        {actions && count > 0 && <button className="bill-btn" onClick={actions.clear} aria-label={t('clearBill')} title={t('clearBill')}><Icon name="trash" /></button>}
      </header>

      {count ? (
        <ul className="bill-lines" ref={list}>
          {bill.lines.map(l => {
            const v = cat.variant(l.variantId), name = cat.fullName(v, lang), piece = v.unit === 'pcs'
            return (
              <li className="bill-line" key={l.id}>
                <button className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 items-center text-left py-1.5 min-h-[56px]" disabled={!actions} onClick={() => actions?.editLine(l.id)} aria-label={`${t('edit', { name })}, ${qtyText(l.qtyMilli, v.unit)}, ${amount(l.net + l.billDiscount)}`}>
                  <span>
                    <span className="block font-semibold leading-snug">{name}</span>
                    <span className="block text-small text-receipt-soft tabular-nums">{qtyText(l.qtyMilli, v.unit)} × {amount(l.priceCents)}{perText(v.unit, l.priceQtyMilli)}</span>
                    {l.lineDiscount > 0 && <span className="block text-small font-semibold tabular-nums">{t('discount')} −{amount(l.lineDiscount)}</span>}
                  </span>
                  <strong className="tabular-nums">{amount(l.gross - l.lineDiscount)}</strong>
                </button>
                {actions && <button className="bill-btn self-center text-receipt-soft" onClick={() => actions.lessOf(l.id)} aria-label={piece && l.qtyMilli > 1000 ? t('less', { name }) : `${t('remove')}: ${name}`}><Icon name={piece && l.qtyMilli > 1000 ? 'minus' : 'close'} size={20} /></button>}
              </li>
            )
          })}
        </ul>
      ) : last ? (
        <div className="text-center py-5" role="status">
          <span className="block text-receipt-soft">{last.cash ? t('change') : t('paidExact')}</span>
          {last.cash && <BigMoney cents={last.change} className="text-[2.9rem] leading-tight" />}
          <span className="block text-small text-receipt-soft mt-1">{t('saved', { no: last.no })}</span>
          {actions && <LastActions actions={actions} />}
        </div>
      ) : <p className="text-center text-receipt-soft py-8 px-3">{t('emptyBill')}</p>}

      <div className="flex-none pt-3">
        {off > 0 && (
          <dl className="grid grid-cols-[1fr_auto] text-small tabular-nums mb-1">
            <dt>{t('subtotal')}</dt><dd className="text-right">{amount(bill.gross)}</dd>
            <dt>{t('discount')}</dt><dd className="text-right font-semibold">−{amount(off)}</dd>
          </dl>
        )}
        <div className="flex flex-wrap items-baseline justify-between gap-x-2">
          <span className="font-semibold">{t('total')}</span>
          <BigMoney cents={bill.total} className="text-[2.75rem] leading-none ml-auto" />
        </div>
        {actions && (
          <>
            <div className="grid grid-cols-2 gap-2 my-2">
              <button className="bill-btn disabled:opacity-40" disabled={!count} onClick={actions.hold}><Icon name="hold" />{t('hold')} <kbd className="kbd">F4</kbd></button>
              <button className="bill-btn disabled:opacity-40" disabled={!count} onClick={actions.discount}><Icon name="tag" />{t('discount')} <kbd className="kbd">F6</kbd></button>
            </div>
            <button className="pay" disabled={!count} onClick={actions.pay}>{t('pay')} <kbd className="kbd">F9</kbd></button>
          </>
        )}
      </div>
    </div>
  )
}
