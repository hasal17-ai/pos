import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import type { Catalogue, Product } from '../lib/catalogue'
import { db, newId } from '../lib/db'
import { useLang, type Strings } from '../lib/i18n'
import { perText, rs, type Unit } from '../lib/money'
import { shrinkPhoto } from '../lib/photo'
import { BarcodeTaken, goodBarcode, MAX_PRICE, newCategory, parseMoney, priceHistory, saveProducts, usualPriceQty, unitInUse, type PriceChange } from '../lib/products'
import { when } from '../lib/receipt'
import { beep, useScanner } from '../lib/scanner'
import type { Shop } from '../lib/shop'
import { loadLevels, parseQty, stockText, type Levels } from '../lib/stock'
import { CameraSheet } from '../sell/CameraSheet'
import { Icon, ProductArt } from '../ui/art'
import { Check, Group, TextField } from '../ui/Fields'
import { Segments } from '../ui/Keypad'
import { Sheet } from '../ui/Sheet'
import { shelfName } from './ProductsScreen'

interface SizeDraft { id: string; label: string; price: string; cost: string; low: string; stock: string; qty: number; codes: string[]; typing: string }
interface Draft { name: string; nameSi: string; nameTa: string; shelf: string; newShelf: string; unit: Unit; track: boolean; onGrid: boolean; photo: string | null; sizes: SizeDraft[] }
const NEW = 'new'
const typed = (cents: number | null) => (cents === null ? '' : (cents / 100).toFixed(cents % 100 ? 2 : 0))
const emptySize = (unit: Unit): SizeDraft => ({ id: newId(), label: '', price: '', cost: '', low: '', stock: '', qty: usualPriceQty(unit), codes: [], typing: '' })

interface Loaded { levels: Levels; draft: Draft; locked: boolean; history: PriceChange[] }
async function load(cat: Catalogue, product?: Product, code?: string): Promise<Loaded> {
  const unit = product?.row.unit ?? 'pcs'
  if (!product) return {
    locked: false, history: [], levels: new Map(),
    draft: { name: '', nameSi: '', nameTa: '', shelf: cat.categories[0]?.id ?? NEW, newShelf: '', unit, track: true, onGrid: true, photo: null, sizes: [{ ...emptySize(unit), codes: code ? [code] : [] }] },
  }
  const every = (await db.variants.where({ product_id: product.row.id }).primaryKeys()) as string[] // hidden sizes have bills too
  const [levels, costs, locked, history] = await Promise.all([loadLevels(db), db.costs.bulkGet(product.variants.map(v => v.id)), unitInUse(db, every), priceHistory(db, every)])
  const r = product.row
  return {
    locked, history, levels,
    draft: {
      name: r.name, nameSi: r.name_si ?? '', nameTa: r.name_ta ?? '', shelf: cat.categories.some(c => c.id === r.category_id) ? r.category_id : (cat.categories[0]?.id ?? NEW), newShelf: '', unit, track: r.track_stock, onGrid: r.on_grid, photo: r.photo_path,
      sizes: product.variants.map((v, i) => ({ id: v.id, label: v.label, price: typed(v.priceCents), cost: typed(costs[i]?.cost_cents ?? null), low: v.lowMilli === null ? '' : String(v.lowMilli / 1000), stock: '', qty: v.priceQtyMilli, codes: cat.barcodesOf(v.id), typing: '' })),
    },
  }
}

interface Props { product?: Product; code?: string; shop: Shop; cat: Catalogue; onClose: () => void; onSaved: (name: string) => Promise<void>; onHide?: (p: Product) => void }

export function ProductSheet(props: Props) {
  const { t } = useLang()
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  useEffect(() => { void load(props.cat, props.product, props.code).then(setLoaded, console.error) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  if (!loaded) return <Sheet kind="sheet-wide" title={t(props.product ? 'editProduct' : 'newProduct')} onClose={props.onClose}><div className="skeleton h-64" /></Sheet>
  return <Form {...props} {...loaded} />
}

function Form({ product, shop, cat, onClose, onSaved, onHide, draft: first, locked, history, levels }: Props & Loaded) {
  const { t, lang } = useLang()
  const [d, setD] = useState(first)
  const [blob, setBlob] = useState<Blob | null>(null)
  const [seen, setSeen] = useState<string | null>(null)
  const [tried, setTried] = useState(false)
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [codeBad, setCodeBad] = useState<{ size: string; text: string } | null>(null)
  const [camera, setCamera] = useState<string | null>(null)
  const active = useRef(first.sizes[0]!.id) // the size a scan belongs to: the last one touched
  const body = useRef<HTMLDivElement>(null)
  const pick = useRef<HTMLInputElement>(null)
  const set = (patch: Partial<Draft>) => setD(o => ({ ...o, ...patch }))
  const setSize = (id: string, f: (s: SizeDraft) => Partial<SizeDraft>) => setD(o => ({ ...o, sizes: o.sizes.map(s => (s.id === id ? { ...s, ...f(s) } : s)) }))

  useEffect(() => {
    if (!blob) return setSeen(null)
    const url = URL.createObjectURL(blob)
    setSeen(url)
    return () => URL.revokeObjectURL(url)
  }, [blob])

  const many = d.sizes.length > 1
  const check = (s: SizeDraft) => {
    const low = s.low.trim() ? parseQty(s.low, d.unit) : null, stock = s.stock.trim() ? parseQty(s.stock, d.unit) : null
    const price = parseMoney(s.price), cost = s.cost.trim() ? parseMoney(s.cost) : null, label = s.label.trim().toLowerCase()
    return {
      price, cost, low, stock, badLow: d.track && !!s.low.trim() && low === null, badStock: d.track && !!s.stock.trim() && stock === null,
      badPrice: !price || price > MAX_PRICE, badCost: !!s.cost.trim() && (cost === null || cost > MAX_PRICE),
      badLabel: many && (!label || d.sizes.some(x => x.id !== s.id && x.label.trim().toLowerCase() === label)),
    }
  }
  const needShelf = d.shelf === NEW && !d.newShelf.trim()
  const sameName = d.name.trim() && cat.active.some(p => p.row.id !== product?.row.id && p.row.name.toLowerCase() === d.name.trim().toLowerCase())

  const addCode = (id: string, raw: string): boolean => {
    const code = raw.trim()
    if (!code) return true
    const owner = cat.barcode(code), here = d.sizes.find(s => s.codes.includes(code))
    // A barcode taken off this product a moment ago is free to use again.
    const taken = here ? (here.id === id ? null : here.label || d.name) : owner && owner.productId !== product?.row.id ? cat.fullName(owner, lang) : null
    const text = !goodBarcode(code) ? t('badBarcode') : taken !== null ? t('barcodeUsed', { code, name: taken }) : null
    setCodeBad(text ? { size: id, text } : null)
    if (text) return false
    if (!here) setSize(id, s => ({ codes: [...s.codes, code] }))
    setSize(id, () => ({ typing: '' }))
    return true
  }
  const scanned = (code: string) => {
    const id = d.sizes.some(s => s.id === active.current) ? active.current : d.sizes[0]!.id
    beep(addCode(id, code))
  }
  useScanner(code => { if (!asking) scanned(code) })

  const choosePhoto = async (file: File | undefined) => {
    if (!file) return
    setProblem(null)
    try { setBlob(await shrinkPhoto(file)) } catch (e) { console.error(e); setProblem(t('photoBad')) }
  }
  const dirty = !!blob || JSON.stringify(d) !== JSON.stringify(first) || (!product && first.sizes[0]!.codes.length > 0)
  const close = () => { if (dirty && !busy) setAsking(true); else if (!busy) onClose() }

  const save = async () => {
    if (busy) return
    setTried(true)
    setAsking(false)
    setProblem(null)
    const typing = d.sizes.find(s => s.typing.trim()) // typed a barcode but did not press Add
    if (typing && !addCode(typing.id, typing.typing)) return void setTimeout(() => body.current?.querySelector<HTMLElement>('[aria-invalid=true]')?.focus())
    if (!d.name.trim() || needShelf || d.sizes.some(s => { const c = check(s); return c.badPrice || c.badCost || c.badLabel || c.badLow || c.badStock })) {
      setTimeout(() => body.current?.querySelector<HTMLElement>('[aria-invalid=true]')?.focus())
      return
    }
    setBusy(true)
    const typedShelf = d.newShelf.trim()
    const known = cat.categories.find(c => [c.name, c.name_si, c.name_ta].some(n => n?.toLowerCase() === typedShelf.toLowerCase()))
    const made = d.shelf === NEW && !known ? newCategory(typedShelf, Math.max(0, ...cat.categories.map(c => c.sort)) + 1) : null
    const photo = blob && { id: newId(), blob }
    try {
      await saveProducts(db, shop, [{
        id: product?.row.id ?? newId(), category_id: d.shelf === NEW ? (known ?? made!).id : d.shelf, name: d.name.trim(), name_si: d.nameSi.trim() || null, name_ta: d.nameTa.trim() || null,
        unit: d.unit, track_stock: d.track, on_grid: d.onGrid, photo_path: photo ? `local:${photo.id}` : d.photo,
        variants: d.sizes.map(s => { const c = check(s); return { id: s.id, label: s.label.trim(), price_cents: c.price!, price_qty_milli: s.qty, low_stock_milli: d.track ? c.low : null, cost_cents: c.cost, barcodes: typing?.id === s.id ? [...new Set([...s.codes, typing.typing.trim()])] : s.codes } }),
      }], { categories: made ? [made] : [], photo: photo ?? undefined, counts: d.track ? d.sizes.flatMap(s => { const n = check(s).stock; return n === null ? [] : [{ variant_id: s.id, qty_milli: n }] }) : [] })
      await onSaved(d.name.trim())
    } catch (e) {
      console.error(e)
      const owner = e instanceof BarcodeTaken ? cat.barcode(e.code) : undefined
      setProblem(e instanceof BarcodeTaken ? t('barcodeUsed', { code: e.code, name: owner ? cat.fullName(owner, lang) : '' }) : t('notSaved'))
      setBusy(false)
    }
  }

  const units: { value: Unit; label: string }[] = [{ value: 'pcs', label: t('uPcs') }, { value: 'kg', label: t('uKg') }, { value: 'g', label: t('uG') }, { value: 'l', label: t('uL') }]
  const per = (s: SizeDraft) => perText(d.unit, s.qty).slice(1)
  const unitNote = d.unit === 'pcs' ? '' : `, ${d.unit}`, whole = d.unit === 'kg' || d.unit === 'l' ? 'needQty' : 'needWhole'
  const hasPhoto = !!(blob || d.photo)
  const err = (bad: boolean, k: keyof Strings) => (tried && bad ? t(k) : undefined)

  return (
    <Sheet kind="sheet-wide" title={t(product ? 'editProduct' : 'newProduct')} onClose={close}>
      <div ref={body}>
        <div className="flex items-center gap-4 mb-4">
          <div className="thumb flex-none w-24 h-24 rounded-control bg-wall border border-line overflow-hidden [&>svg]:h-[74px] [&>img]:h-full [&>img]:w-full">{seen ? <img src={seen} alt={t('photo')} /> : <ProductArt photo={d.photo} unit={d.unit} />}</div>
          <div className="grid gap-2 min-w-0">
            <button className="btn" onClick={() => pick.current?.click()}><Icon name="photo" />{t(hasPhoto ? 'changePhoto' : 'addPhoto')}</button>
            {hasPhoto && <button className="min-h-tap text-left underline px-1" onClick={() => { setBlob(null); set({ photo: null }) }}>{t('removePhoto')}</button>}
          </div>
          <input ref={pick} type="file" accept="image/*" className="hidden" aria-label={t('photo')} onChange={e => { void choosePhoto(e.target.files?.[0]); e.target.value = '' }} />
        </div>

        <TextField id="p-name" label={t('name')} value={d.name} max={80} bad={err(!d.name.trim(), 'needName')} note={sameName ? t('nameSame') : undefined} onChange={name => set({ name })} />
        <div className="grid sm:grid-cols-2 gap-x-3">
          <TextField id="p-si" lang="si" label={t('nameSi')} value={d.nameSi} max={80} onChange={nameSi => set({ nameSi })} />
          <TextField id="p-ta" lang="ta" label={t('nameTa')} value={d.nameTa} max={80} onChange={nameTa => set({ nameTa })} />
        </div>
        <div className="mb-3">
          <label htmlFor="p-shelf" className="block font-semibold mb-1">{t('category')}</label>
          <select id="p-shelf" className="field" value={d.shelf} onChange={e => set({ shelf: e.target.value })}>
            {cat.categories.map(c => <option key={c.id} value={c.id}>{shelfName(c, lang)}</option>)}
            <option value={NEW}>{t('newShelf')}</option>
          </select>
        </div>
        {d.shelf === NEW && <TextField id="p-newshelf" label={t('shelfName')} value={d.newShelf} max={80} bad={err(needShelf, 'needName')} onChange={newShelf => set({ newShelf })} />}

        <h3 className="font-ui text-body font-semibold mb-1">{t('soldBy')}</h3>
        {locked || (d.unit !== 'pcs' && d.sizes.some(s => s.qty !== usualPriceQty(d.unit))) || d.unit === 'ml'
          ? <p className="text-ink-soft mb-3">{locked ? t('unitLocked', { unit: per(d.sizes[0]!) || t('uPcs') }) : per(d.sizes[0]!)}</p>
          : <div className="mb-4"><Segments value={d.unit} label={t('soldBy')} options={units} onChange={unit => setD(o => ({ ...o, unit, sizes: o.sizes.map(s => ({ ...s, qty: usualPriceQty(unit) })) }))} /></div>}

        {d.sizes.map((s, i) => {
          const c = check(s), gain = c.price && c.cost !== null && !c.badCost ? c.price - c.cost : null, id = `s${i}`
          return (
            <fieldset key={s.id} className={many ? 'border-t-2 border-line pt-3 mt-3' : ''} onFocus={() => { active.current = s.id }} onPointerDown={() => { active.current = s.id }}>
              <legend className="sr-only">{s.label || t('size')}</legend>
              <TextField id={`${id}-label`} label={t(many ? 'size' : 'sizeOptional')} value={s.label} max={40} hint={t('sizeEg')} bad={err(c.badLabel, 'needSize')} onChange={label => setSize(s.id, () => ({ label }))} />
              <div className="grid grid-cols-2 gap-x-3 items-end">
                <TextField id={`${id}-price`} money label={per(s) ? t('priceFor', { unit: per(s) }) : t('price')} value={s.price} hint="0.00" bad={err(c.badPrice, 'needPrice')} onChange={price => setSize(s.id, () => ({ price }))} />
                <TextField id={`${id}-cost`} money label={t('cost')} value={s.cost} hint="0.00" bad={err(c.badCost, 'badCost')} onChange={cost => setSize(s.id, () => ({ cost }))} />
              </div>
              {gain !== null && <p className={`-mt-1 mb-3 text-small ${gain < 0 ? 'text-danger font-semibold' : 'text-ink-soft'}`} role="status">{gain < 0 ? t('lossWarn', { amt: rs(-gain) }) : t('profit', { amt: rs(gain), pct: Math.round((gain * 100) / c.price!) })}</p>}

              {d.track && (
                <div className="grid grid-cols-2 gap-x-3 items-end">
                  {levels.has(s.id) ? <div className="mb-3"><span className="block font-semibold mb-1">{t('inStock')}</span><p className="min-h-tap flex items-center tabular-nums font-semibold">{stockText(levels.get(s.id)!, d.unit)}</p></div>
                    : <TextField id={`${id}-stock`} money label={t('inStockNow') + unitNote} value={s.stock} bad={err(c.badStock, whole)} onChange={stock => setSize(s.id, () => ({ stock }))} />}
                  <TextField id={`${id}-low`} money label={t('warnField') + unitNote} value={s.low} bad={err(c.badLow, whole)} onChange={low => setSize(s.id, () => ({ low }))} />
                </div>
              )}
              <label htmlFor={`${id}-code`} className="block font-semibold mb-1">{t('barcode')}</label>
              {s.codes.length > 0 && <ul className="flex flex-wrap gap-2 mb-2">{s.codes.map(code => (
                <li key={code} className="flex items-center rounded-control border border-edge pl-3 tabular-nums max-w-full"><span className="truncate">{code}</span>
                  <button className="min-h-tap min-w-tap grid place-items-center" aria-label={t('barcodeRemove', { code })} onClick={() => setSize(s.id, x => ({ codes: x.codes.filter(y => y !== code) }))}><Icon name="close" size={18} /></button></li>
              ))}</ul>}
              <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-2">
                <input id={`${id}-code`} className="field tabular-nums" autoComplete="off" spellCheck={false} value={s.typing} placeholder={t('barcodeHint')} aria-invalid={codeBad?.size === s.id} aria-describedby={codeBad?.size === s.id ? `${id}-code-note` : undefined}
                  onChange={e => { setCodeBad(null); setSize(s.id, () => ({ typing: e.target.value })) }} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addCode(s.id, s.typing) } }} />
                {s.typing.trim() ? <button className="btn" onClick={() => addCode(s.id, s.typing)}>{t('add')}</button> : <span />}
                <button className="btn px-3" aria-label={t('camera')} title={t('camera')} onClick={() => setCamera(s.id)}><Icon name="camera" /></button>
              </div>
              {codeBad?.size === s.id && <p id={`${id}-code-note`} className="note-bad" role="alert">{codeBad.text}</p>}
              {many && <button className="min-h-tap mt-2 underline text-danger" onClick={() => setD(o => ({ ...o, sizes: o.sizes.filter(x => x.id !== s.id) }))}>{t('removeSize')}</button>}
            </fieldset>
          )
        })}
        <button className="btn w-full mt-4" onClick={() => { const s = emptySize(d.unit); active.current = s.id; flushSync(() => setD(o => ({ ...o, sizes: [...o.sizes, { ...s, qty: o.sizes[0]!.qty }] }))); body.current?.querySelector<HTMLElement>(`#s${d.sizes.length}-label`)?.focus() }}><Icon name="plus" />{t('addSize')}</button>
        <div className="mt-3"><Check label={t('onShelf')} hint={t('onShelfHint')} on={d.onGrid} set={onGrid => set({ onGrid })} /><Check label={t('trackStock')} hint={t('trackHint')} on={d.track} set={track => set({ track })} /></div>

        {history.length > 0 && (
          <Group title={t('priceHistory')}>
            <ul className="tabular-nums">{history.map((h, i) => (
              <li key={i} className="flex flex-wrap justify-between gap-x-3 border-t border-line py-2"><span>{many && cat.has(h.variantId) ? `${cat.variant(h.variantId).label}: ` : ''}{rs(h.from)} → <strong>{rs(h.to)}</strong></span><span className="text-small text-ink-soft">{when(h.at)}</span></li>
            ))}</ul>
          </Group>
        )}
        {product && onHide && <button className="btn w-full mt-5 text-danger" onClick={() => onHide(product)}>{t('hideProduct')}</button>}
      </div>

      <div className="sheet-act">
        {problem && <p className="note-bad mb-2" role="alert">{problem}</p>}
        {asking ? (
          <div role="alertdialog" aria-label={t('leaveAsk')}>
            <p className="font-semibold mb-2">{t('leaveAsk')}</p>
            <div className="grid grid-cols-2 gap-2"><button className="btn min-h-key" autoFocus onClick={() => setAsking(false)}>{t('keepEditing')}</button><button className="btn min-h-key text-danger" onClick={onClose}>{t('dropChanges')}</button></div>
          </div>
        ) : <button className="btn btn-main w-full" disabled={busy} onClick={() => void save()}>{t('save')}</button>}
      </div>
      {camera && <CameraSheet note={null} onClose={() => setCamera(null)} onCode={code => { beep(addCode(camera, code)); setCamera(null) }} />}
    </Sheet>
  )
}
