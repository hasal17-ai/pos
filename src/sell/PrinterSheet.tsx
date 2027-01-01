import { useMemo, useState, type ReactNode } from 'react'
import type { Catalogue } from '../lib/catalogue'
import { useLang, type Lang } from '../lib/i18n'
import { can, choosePrinter, printRows, PrintError, type PrinterSettings, type Via } from '../lib/printer'
import { receiptLang, receiptRows, sampleSale } from '../lib/receipt'
import type { ReceiptDetails, Shop } from '../lib/shop'
import { Segments } from '../ui/Keypad'
import { Sheet } from '../ui/Sheet'
import { ReceiptPreview } from './ReceiptSheet'

export function PrinterSheet({ shop, printer, cat, onShop, onPrinter, onClose }: {
  shop: Shop; printer: PrinterSettings; cat: Catalogue
  onShop: (d: Partial<ReceiptDetails>) => void; onPrinter: (p: Partial<PrinterSettings>) => void; onClose: () => void
}) {
  const { t, lang } = useLang()
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ text: string; bad: boolean } | null>(null)
  const sale = useMemo(() => sampleSale(cat), [cat])
  const rows = receiptRows(sale, shop, cat, receiptLang(shop, lang))
  const able = can(), direct = printer.via !== 'dialog', bt = printer.via === 'bluetooth' || printer.via === 'ble'

  const run = async (f: () => Promise<void>) => {
    setBusy(true)
    setNote(null)
    try { await f() } catch (e) {
      console.error(e)
      const why = e instanceof PrintError ? e.reason : 'failed'
      setNote({ bad: true, text: t(why === 'choose' ? 'printChoose' : why === 'blocked' ? 'printBlocked' : 'connectFailed') })
    }
    setBusy(false)
  }
  const choose = (via: Exclude<Via, 'dialog'>) => run(async () => { const device = await choosePrinter(via); if (device) onPrinter({ via, device }) })
  const test = () => run(async () => { await printRows(rows, printer, direct); if (direct) setNote({ bad: false, text: t('printed') }) })

  const ways: { value: Via; label: string }[] = [
    { value: 'dialog', label: t('viaDialog') }, ...(able.usb ? [{ value: 'usb' as const, label: 'USB' }] : []),
    ...(able.bluetooth || able.ble ? [{ value: (able.bluetooth ? 'bluetooth' : 'ble') as Via, label: 'Bluetooth' }] : []),
  ]
  return (
    <Sheet title={t('printerTitle')} onClose={onClose}>
      <ReceiptPreview rows={rows} paper={printer.paper} />

      <Group title={t('paper')}><Segments value={String(printer.paper) as '58' | '80'} label={t('paper')} options={[{ value: '58', label: '58 mm' }, { value: '80', label: '80 mm' }]} onChange={v => onPrinter({ paper: v === '58' ? 58 : 80 })} /></Group>

      <Group title={t('connection')}>
        {ways.length > 1 && <Segments value={printer.via === 'ble' && able.bluetooth ? 'bluetooth' : printer.via} label={t('connection')} options={ways} onChange={via => { setNote(null); if (via !== printer.via) onPrinter({ via, device: null }) }} />}
        <p className="text-small text-ink-soft my-2">{ways.length === 1 ? t('noDirect') : t(!direct ? 'viaDialogHint' : bt ? 'viaBtHint' : 'viaUsbHint')}</p>
        {direct && (
          <>
            <button className="btn w-full" disabled={busy} onClick={() => void choose(printer.via as Exclude<Via, 'dialog'>)}>{printer.device ? t('connected', { name: printer.device.name }) : t('connectPrinter')}</button>
            {bt && able.ble && able.bluetooth && <button className="min-h-tap underline w-full" disabled={busy} onClick={() => void choose('ble')}>{t('notListed')}</button>}
            <Check label={t('kick')} hint={t('kickHint')} on={printer.drawer} set={drawer => onPrinter({ drawer })} />
          </>
        )}
        <Check label={t('autoPrint')} on={printer.auto} set={auto => onPrinter({ auto })} />
        <button className="btn w-full mt-2" disabled={busy || (direct && !printer.device)} onClick={() => void test()}>{busy ? t('printing') : t('testPrint')}</button>
        {note && <p role={note.bad ? 'alert' : 'status'} className={`mt-2 font-semibold ${note.bad ? 'text-danger' : ''}`}>{note.text}</p>}
      </Group>

      <Group title={t('onReceipt')}>
        <Text id="r-name" label={t('shopName')} value={shop.name} max={80} onChange={name => onShop({ name })} />
        <Text id="r-address" label={t('address')} value={shop.address} max={160} lines onChange={address => onShop({ address })} />
        <Text id="r-phone" label={t('phone')} value={shop.phone} max={40} onChange={phone => onShop({ phone })} />
        <Text id="r-footer" label={t('footer')} value={shop.footer} max={160} hint={t('thankYou')} lines onChange={footer => onShop({ footer })} />
      </Group>
      <Group title={t('receiptLanguage')}>
        <div className="grid gap-2">
          <Segments<Lang | 'same'> value={shop.receiptLang} label={t('receiptLanguage')} onChange={v => onShop({ receiptLang: v })}
            options={[{ value: 'same', label: t('sameAsScreen') }, { value: 'en', label: 'English', lang: 'en' }, { value: 'si', label: 'සිංහල', lang: 'si' }, { value: 'ta', label: 'தமிழ்', lang: 'ta' }]} />
        </div>
      </Group>
      <button className="btn btn-main w-full mt-5" onClick={onClose}>{t('done')}</button>
    </Sheet>
  )
}

const Group = ({ title, children }: { title: string; children: ReactNode }) => <section className="mt-5"><h3 className="text-price mb-2">{title}</h3>{children}</section>

const Text = ({ id, label, value, max, lines, hint, onChange }: { id: string; label: string; value: string; max: number; lines?: boolean; hint?: string; onChange: (v: string) => void }) => (
  <div className="mb-3">
    <label htmlFor={id} className="block font-semibold mb-1">{label}</label>
    {lines ? <textarea id={id} className="field py-2 block" rows={2} maxLength={max} value={value} placeholder={hint} onChange={e => onChange(e.target.value)} />
      : <input id={id} className="field" maxLength={max} value={value} autoComplete="off" onChange={e => onChange(e.target.value)} />}
  </div>
)

const Check = ({ label, hint, on, set }: { label: string; hint?: string; on: boolean; set: (v: boolean) => void }) => (
  <label className="flex items-center gap-3 min-h-tap py-2 cursor-pointer">
    <input type="checkbox" className="flex-none w-6 h-6" style={{ accentColor: 'var(--accent)' }} checked={on} onChange={e => set(e.target.checked)} />
    <span><span className="block font-semibold">{label}</span>{hint && <span className="block text-small text-ink-soft">{hint}</span>}</span>
  </label>
)
