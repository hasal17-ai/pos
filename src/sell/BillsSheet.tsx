import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../lib/db'
import { useLang } from '../lib/i18n'
import { rs } from '../lib/money'
import { when } from '../lib/receipt'
import { Sheet } from '../ui/Sheet'

/** The last bills from this device, to print again or send. */
export function BillsSheet({ onOpen, onClose }: { onOpen: (saleId: string) => void; onClose: () => void }) {
  const { t } = useLang()
  const bills = useLiveQuery(() => db.sales.orderBy('sold_at').reverse().limit(50).toArray(), [])
  return (
    <Sheet title={t('recent')} onClose={onClose}>
      {bills?.length === 0 && <div className="py-6"><h3 className="text-price">{t('noBills')}</h3><p className="text-ink-soft mt-1">{t('noBillsHint')}</p></div>}
      <ul>
        {bills?.map(b => (
          <li key={b.id} className="border-t border-line">
            <button className="w-full min-h-key flex items-center justify-between gap-3 text-left tabular-nums" onClick={() => onOpen(b.id)}>
              <span><strong className="block">{b.bill_no}</strong><span className="text-small text-ink-soft">{when(b.sold_at)}</span></span>
              <strong>{rs(b.total_cents)}</strong>
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  )
}
