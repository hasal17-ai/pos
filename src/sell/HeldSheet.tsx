import { computeBill } from '../lib/cart'
import type { Catalogue } from '../lib/catalogue'
import type { HeldBill } from '../lib/db'
import { useLang } from '../lib/i18n'
import { rs } from '../lib/money'
import { Sheet } from '../ui/Sheet'

export function HeldSheet({ held, cat, limitBp, busy, onResume, onDiscard, onClose }: {
  held: HeldBill[]; cat: Catalogue; limitBp: number; busy: boolean
  onResume: (h: HeldBill) => void; onDiscard: (h: HeldBill) => void; onClose: () => void
}) {
  const { t, lang } = useLang()
  return (
    <Sheet title={t('held')} onClose={onClose}>
      {!held.length && <div className="py-6"><h3 className="text-price">{t('noHeld')}</h3><p className="text-ink-soft mt-1">{t('noHeldHint')}</p></div>}
      {busy && held.length > 0 && <p className="text-ink-soft mb-2">{t('swapNote')}</p>}
      <ul>
        {held.map(h => (
          <li key={h.id} className="border-t border-line py-3">
            <div className="flex justify-between gap-3 tabular-nums">
              <span className="text-ink-soft">{new Date(h.held_at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</span>
              <strong>{rs(computeBill(h.cart, limitBp).total)}</strong>
            </div>
            <p className="font-semibold mb-2">{h.cart.lines.map(l => cat.fullName(cat.variant(l.variantId), lang)).join(', ')}</p>
            <div className="grid grid-cols-[1fr_auto] gap-2">
              <button className="btn" onClick={() => onResume(h)}>{t('resume')}</button>
              <button className="btn border-transparent bg-transparent text-danger" onClick={() => onDiscard(h)}>{t('discard')}</button>
            </div>
          </li>
        ))}
      </ul>
    </Sheet>
  )
}
