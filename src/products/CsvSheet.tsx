import { useRef, useState } from 'react'
import type { Catalogue } from '../lib/catalogue'
import { decodeCsv, exportCsv, parseCsv, planImport, templateCsv, type Plan } from '../lib/csv'
import { db } from '../lib/db'
import { useLang } from '../lib/i18n'
import { rs } from '../lib/money'
import { loadCosts, saveProducts } from '../lib/products'
import type { Shop } from '../lib/shop'
import { loadLevels } from '../lib/stock'
import { Icon } from '../ui/art'
import { Group } from '../ui/Fields'
import { Sheet } from '../ui/Sheet'

export function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' })), a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}
const SHOWN = 30

/** Nothing is saved until the owner has seen what would change. */
export function CsvSheet({ shop, cat, onClose, onSaved }: { shop: Shop; cat: Catalogue; onClose: () => void; onSaved: (n: number) => Promise<void> }) {
  const { t, lang } = useLang()
  const [plan, setPlan] = useState<Plan | null>(null)
  const [bad, setBad] = useState<'csvBad' | 'csvBig' | 'notSaved' | null>(null)
  const [busy, setBusy] = useState(false)
  const pick = useRef<HTMLInputElement>(null)

  const read = async (file: File | undefined) => {
    if (!file) return
    setBad(null)
    setPlan(null)
    if (file.size > 5_000_000) return setBad('csvBig')
    try {
      const made = planImport(parseCsv(decodeCsv(await file.arrayBuffer())), cat, await loadCosts(db), await loadLevels(db))
      if (made) setPlan(made)
      else setBad('csvBad')
    } catch (e) { console.error(e); setBad('csvBad') }
  }
  const save = async () => {
    if (!plan || busy) return
    setBusy(true)
    try { await saveProducts(db, shop, plan.inputs, plan); await onSaved(total) } catch (e) { console.error(e); setBad('notSaved'); setBusy(false) }
  }
  // Products changed, plus those that only get their first count.
  const own = new Set(plan?.inputs.flatMap(i => i.variants.map(v => v.id)))
  const total = plan ? plan.inputs.length + plan.counts.filter(c => !own.has(c.variant_id)).length : 0
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo' }).format(new Date())
  const used = plan && plan.categories.filter(c => plan.inputs.some(i => i.category_id === c.id))

  return (
    <Sheet kind="sheet-wide" title={t('csv')} onClose={onClose}>
      <input ref={pick} type="file" accept=".csv,.txt,.tsv,text/csv,text/plain" className="hidden" aria-label={t('csvPick')} onChange={e => { void read(e.target.files?.[0]); e.target.value = '' }} />
      {bad && <div role="alert" className="mb-4 rounded-control p-3" style={{ border: '2px solid var(--danger)' }}><strong className="text-danger">{t(bad)}</strong>{bad === 'csvBad' && <p className="mt-1">{t('csvBadHint')}</p>}</div>}
      {!plan ? (
        <>
          <p className="mb-4">{t('csvIntro')}</p>
          <button className="btn btn-main w-full" onClick={() => pick.current?.click()}><Icon name="sheet" />{t('csvPick')}</button>
          <p className="text-small text-ink-soft mt-1 mb-4">{t('csvPickHint')}</p>
          <button className="btn w-full" onClick={() => download('products-example.csv', templateCsv)}>{t('csvTemplate')}</button>
          <button className="btn w-full mt-2" disabled={!cat.active.length} onClick={async () => download(`products-${today}.csv`, exportCsv(cat, await loadCosts(db)))}>{t('csvExport')}</button>
          <p className="text-small text-ink-soft mt-1">{t('csvExportHint')}</p>
        </>
      ) : (
        <>
          <dl className="tabular-nums">
            {([['csvNew', plan.added], ['csvChanged', plan.changed], ['csvSame', plan.same], ['csvCounts', plan.counts.length], ['csvSkipped', plan.problems.length]] as const).map(([k, n]) => (
              <div key={k} className="flex justify-between border-b border-line py-2"><dt className={k === 'csvSkipped' && n ? 'text-danger font-semibold' : ''}>{t(k)}</dt><dd className="font-bold">{n}</dd></div>
            ))}
          </dl>
          {!!used?.length && <p className="mt-3">{t('csvNewShelves', { names: used.map(c => (lang === 'si' && c.name_si) || (lang === 'ta' && c.name_ta) || c.name).join(', ') })}</p>}
          {plan.stockKept > 0 && <p className="mt-3">{t('csvKept', { n: plan.stockKept })}</p>}
          {plan.problems.length > 0 && (
            <Group title={t('csvSkipped')}>
              <p className="text-small text-ink-soft mb-2">{t('csvSkippedHint')}</p>
              <ul>{plan.problems.slice(0, SHOWN).map(p => <li key={p.row} className="border-t border-line py-2"><strong className="tabular-nums">{t('row', { n: p.row })}</strong> {t(p.what)}{p.value && <span className="text-ink-soft break-all">: {p.value}</span>}</li>)}</ul>
              {plan.problems.length > SHOWN && <p className="text-ink-soft">{t('more', { n: plan.problems.length - SHOWN })}</p>}
            </Group>
          )}
          {plan.prices.length > 0 && (
            <Group title={t('priceHistory')}>
              <ul className="tabular-nums">{plan.prices.slice(0, SHOWN).map((p, i) => <li key={i} className="flex flex-wrap justify-between gap-x-3 border-t border-line py-2"><span>{p.name}</span><span>{rs(p.from)} → <strong>{rs(p.to)}</strong></span></li>)}</ul>
              {plan.prices.length > SHOWN && <p className="text-ink-soft">{t('more', { n: plan.prices.length - SHOWN })}</p>}
            </Group>
          )}
          <div className="sheet-act grid gap-2">
            <button className="btn btn-main w-full" disabled={busy || !total} onClick={() => void save()}>{total ? t('csvSave', { n: total }) : t('csvNothing')}</button>
            <button className="btn w-full" disabled={busy} onClick={() => pick.current?.click()}>{t('csvPick')}</button>
          </div>
        </>
      )}
    </Sheet>
  )
}
