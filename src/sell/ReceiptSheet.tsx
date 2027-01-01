import { useEffect, useRef, useState } from 'react'
import type { Catalogue } from '../lib/catalogue'
import { db } from '../lib/db'
import { drawReceipt, toPng } from '../lib/drawReceipt'
import { dotsFor } from '../lib/escpos'
import { useLang } from '../lib/i18n'
import { loadSale, receiptLang, receiptRows, receiptText, whatsappLink, whatsappNumber, type Row, type SaleData } from '../lib/receipt'
import type { Shop } from '../lib/shop'
import { Icon } from '../ui/art'
import { Sheet } from '../ui/Sheet'

/** Exactly the picture the printer gets, only sharper. */
export function ReceiptPreview({ rows, paper, onImage }: { rows: Row[]; paper: 58 | 80; onImage?: (png: Blob) => void }) {
  const { t } = useLang()
  const [url, setUrl] = useState<string | null>(null)
  const cb = useRef(onImage)
  cb.current = onImage
  const key = JSON.stringify(rows)
  useEffect(() => {
    let stop = false, made: string | undefined
    void drawReceipt(rows, dotsFor(paper), 2).then(toPng).then(png => {
      if (stop) return
      made = URL.createObjectURL(png)
      setUrl(made)
      cb.current?.(png)
    }, console.error)
    return () => { stop = true; if (made) URL.revokeObjectURL(made) }
  }, [key, paper]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="bg-shelf rounded-control p-3 overflow-y-auto" style={{ maxHeight: '38vh' }}>
      <div className="mx-auto p-3 bg-[#fff]" style={{ width: paper === 58 ? 250 : 320, maxWidth: '100%', boxShadow: 'var(--shadow-paper)' }}>
        {url ? <img src={url} alt={t('preview')} className="block w-full" /> : <div className="skeleton h-48" />}
      </div>
    </div>
  )
}

export function ReceiptSheet({ saleId, shop, cat, paper, online, printing, typeNumber, onPrint, onPrinter, onClose }: {
  saleId: string; shop: Shop; cat: Catalogue; paper: 58 | 80; online: boolean; printing: boolean; typeNumber?: boolean
  onPrint: () => void; onPrinter: () => void; onClose: () => void
}) {
  const { t, lang } = useLang()
  const [data, setData] = useState<SaleData | null>(null)
  const [number, setNumber] = useState('')
  const [png, setPng] = useState<Blob | null>(null)
  const field = useRef<HTMLInputElement>(null)
  useEffect(() => { void loadSale(db, saleId).then(setData, console.error) }, [saleId])
  useEffect(() => { if (typeNumber && data) field.current?.focus() }, [typeNumber, data])

  const to = whatsappNumber(number), bad = number.trim() !== '' && !to
  const print = receiptLang(shop, lang)
  const file = png && data && new File([png], `${data.sale.bill_no}.png`, { type: 'image/png' })
  const canShare = !!file && !!navigator.canShare?.({ files: [file] })
  const share = () => { if (file) navigator.share({ files: [file] }).catch((e: DOMException) => { if (e.name !== 'AbortError') console.error(e) }) }

  return (
    <Sheet title={data ? `${t('receipt')} ${data.sale.bill_no}` : t('receipt')} onClose={onClose}>
      {data && <ReceiptPreview rows={receiptRows(data, shop, cat, print)} paper={paper} onImage={setPng} />}
      <button className="btn btn-main w-full mt-3" disabled={!data || printing} onClick={onPrint}><Icon name="print" />{printing ? t('printing') : t('print')}</button>
      <button className="btn w-full mt-2" onClick={onPrinter}>{t('printerTitle')}</button>

      <label className="block mt-4 font-semibold" htmlFor="wa-number">{t('waNumber')}</label>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 mt-1">
        <input id="wa-number" ref={field} className="field tabular-nums" type="tel" inputMode="tel" autoComplete="off" placeholder="077 123 4567" value={number} onChange={e => setNumber(e.target.value)} aria-invalid={bad} aria-describedby="wa-hint" />
        {data && !bad
          ? <a className="btn" target="_blank" rel="noopener noreferrer" href={whatsappLink(to, receiptText(data, shop, cat, print))}><Icon name="chat" />WhatsApp</a>
          : <button className="btn" disabled><Icon name="chat" />WhatsApp</button>}
      </div>
      <p id="wa-hint" role="status" className={`text-small mt-1 ${bad ? 'text-danger font-semibold' : 'text-ink-soft'}`}>{bad ? t('waBad') : online ? t('waHint') : t('waOffline')}</p>
      {canShare && <button className="btn w-full mt-2" onClick={share}>{t('sharePic')}</button>}
    </Sheet>
  )
}
