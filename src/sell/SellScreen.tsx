import { useLiveQuery } from 'dexie-react-hooks'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { addLine, addPiece, computeBill, emptyCart, maxBillDiscount, maxLineDiscount, removeLine, setLine, type Bill, type Cart } from '../lib/cart'
import type { Catalogue, Product, Variant } from '../lib/catalogue'
import { db, newId, type HeldBill } from '../lib/db'
import { useLang } from '../lib/i18n'
import { amount, rs } from '../lib/money'
import type { Taken } from '../lib/payment'
import { kickDrawer, printRows, PrintError, type PrinterSettings } from '../lib/printer'
import { loadSale, receiptLang, receiptRows } from '../lib/receipt'
import { billNo, completeSale } from '../lib/sales'
import { beep, useScanner } from '../lib/scanner'
import type { Shop } from '../lib/shop'
import { isLow, stockText, useStock } from '../lib/stock'
import { Icon } from '../ui/art'
import { BigMoney } from '../ui/Money'
import { Sheet } from '../ui/Sheet'
import { BillsSheet } from './BillsSheet'
import { CameraSheet } from './CameraSheet'
import { DiscountSheet } from './DiscountSheet'
import { HeldSheet } from './HeldSheet'
import { PaySheet } from './PaySheet'
import { QtySheet } from './QtySheet'
import { LastActions, Receipt, type LastSale } from './Receipt'
import { ReceiptSheet } from './ReceiptSheet'
import { ShelfRow } from './Shelves'

type Open =
  | { kind: 'weigh'; variant: Variant } | { kind: 'variants'; product: Product } | { kind: 'line'; id: string }
  | { kind: 'lineDiscount'; id: string } | { kind: 'billDiscount' } | { kind: 'pay' } | { kind: 'held' } | { kind: 'camera' } | { kind: 'bill' } | { kind: 'bills' } | { kind: 'receipt'; saleId: string; typeNumber?: boolean }
interface Toast { id: number; text: string; bad?: boolean; action?: { label: string; run: () => void } }

export function SellScreen({ shop, cat, startCart, online, printer, openPrinter, openMenu, openProducts, update }: {
  shop: Shop; cat: Catalogue; startCart: Cart; online: boolean; printer: PrinterSettings; openPrinter: () => void; openMenu: () => void; openProducts: (barcode?: string) => void; update: (() => void) | null
}) {
  const { t, lang } = useLang()
  const [cart, setCart] = useState(startCart)
  const cartRef = useRef(startCart)
  const [open, setOpen] = useState<Open | null>(null)
  const [query, setQuery] = useState('')
  const [toast, setToast] = useState<Toast | null>(null)
  const [last, setLast] = useState<LastSale | null>(null)
  const [torn, setTorn] = useState<{ bill: Bill; no: string } | null>(null)
  const [camNote, setCamNote] = useState<string | null>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const scroller = useRef<HTMLDivElement>(null)

  const held = useLiveQuery(() => db.held.orderBy('held_at').toArray(), [], [] as HeldBill[])
  const saved = useLiveQuery(() => db.sales.count(), [], 0)
  const seq = useLiveQuery(async () => ((await db.meta.get('bill_seq'))?.value as number | undefined) ?? 0, [], 0)
  const { levels, low } = useStock(cat)
  const stock = useRef(levels)
  stock.current = levels
  const bill = useMemo(() => computeBill(cart, shop.maxDiscountBp), [cart, shop.maxDiscountBp])
  const no = billNo(shop, seq + 1)

  const say = useCallback((text: string, o: Omit<Toast, 'id' | 'text'> = {}) => setToast({ id: Date.now() + Math.random(), text, ...o }), [])
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), toast.action ? 7000 : 4000)
    return () => clearTimeout(timer)
  }, [toast])

  /** Every cart change is also written to the device, so a flat battery does not lose the open bill. */
  const change = useCallback((f: (c: Cart) => Cart) => {
    const old = cartRef.current, next = f(old)
    cartRef.current = next
    setCart(next)
    if (next.lines.length) setLast(null)
    db.meta.put({ key: 'cart', value: next }).catch(console.error)
    // Say it once, as the bill passes what is on the shelf. Stock figures are often wrong, so it never stops a sale.
    const wants = (c: Cart, id: string) => c.lines.reduce((a, l) => a + (l.variantId === id ? l.qtyMilli : 0), 0)
    for (const id of new Set(next.lines.map(l => l.variantId))) {
      const have = stock.current.get(id), v = cat.variant(id)
      if (v.tracked && have !== undefined && wants(next, id) > have && (wants(old, id) <= have && wants(next, id) > wants(old, id))) say(t('stockOver', { name: cat.fullName(v, lang), qty: stockText(Math.max(0, have), v.unit) }))
    }
  }, [cat, lang, say, t])
  const showCart = (c: Cart) => { cartRef.current = c; setCart(c); if (c.lines.length) setLast(null) }

  const pickVariant = useCallback((v: Variant) => {
    if (v.unit === 'pcs') { change(c => addPiece(c, v, newId())); setOpen(null) }
    else setOpen({ kind: 'weigh', variant: v })
  }, [change])
  const pick = useCallback((p: Product) => {
    if (p.variants.length > 1) setOpen({ kind: 'variants', product: p })
    else pickVariant(p.variants[0]!)
  }, [pickVariant])

  // ── Scanning ──
  const scan = (code: string) => {
    const v = cat.barcode(code)
    beep(!!v)
    if (!v) { say(t('scanUnknown', { code }), { bad: true, action: { label: t('addProduct'), run: () => openProducts(code) } }); setCamNote(t('scanUnknown', { code })); return }
    setCamNote(t('added', { name: cat.fullName(v, lang) }))
    pickVariantFromScan(v)
  }
  const pickVariantFromScan = (v: Variant) => {
    if (v.unit === 'pcs') change(c => addPiece(c, v, newId()))
    else setOpen({ kind: 'weigh', variant: v })
  }
  useScanner(code => {
    if (open && open.kind !== 'camera' && open.kind !== 'bill') {
      window.dispatchEvent(new Event('pos:scan-dropped'))
      beep(false)
      return say(t('scanBusy'), { bad: true })
    }
    setQuery('')
    scan(code)
  })

  // ── Bill actions ──
  const removeWithUndo = (id: string) => {
    const at = cartRef.current.lines.findIndex(l => l.id === id), line = cartRef.current.lines[at]
    if (!line) return
    const discount = cartRef.current.discount
    change(c => removeLine(c, id))
    say(t('removed', { name: cat.fullName(cat.variant(line.variantId), lang) }), {
      action: { label: t('undo'), run: () => change(c => ({ discount: c.discount ?? discount, lines: [...c.lines.slice(0, at), line, ...c.lines.slice(at)] })) },
    })
  }
  const lessOf = (id: string) => {
    const l = cartRef.current.lines.find(x => x.id === id)
    if (!l) return
    if (cat.variant(l.variantId).unit === 'pcs' && l.qtyMilli > 1000) change(c => setLine(c, id, { qtyMilli: l.qtyMilli - 1000 }))
    else removeWithUndo(id)
  }
  const clear = () => {
    const old = cartRef.current
    change(() => emptyCart)
    setOpen(null)
    say(t('billCleared'), { action: { label: t('undo'), run: () => change(c => ({ discount: c.discount ?? old.discount, lines: [...old.lines, ...c.lines] })) } })
  }
  /** Parks the open bill and puts `next` on the counter, in one step on disk. */
  const swap = async (next: HeldBill | null) => {
    const now = cartRef.current
    const put = next?.cart ?? emptyCart
    try {
      await db.transaction('rw', db.held, db.meta, async () => {
        if (now.lines.length) await db.held.add({ id: newId(), cart: now, held_at: new Date().toISOString() })
        if (next) await db.held.delete(next.id)
        await db.meta.put({ key: 'cart', value: put })
      })
      showCart(put)
      setOpen(null)
      if (!next) say(t('billHeld'))
    } catch (e) { console.error(e); say(t('saveFailed'), { bad: true }) }
  }
  const hold = () => { if (cartRef.current.lines.length) void swap(null) }
  const discard = async (h: HeldBill) => {
    await db.held.delete(h.id)
    say(t('discarded'), { action: { label: t('undo'), run: () => void db.held.put(h) } })
  }
  // ── Receipt ──
  const [printing, setPrinting] = useState(false)
  /** The bill is already saved, so a printer problem is only ever a message. */
  const print = async (saleId: string, kick = false) => {
    setPrinting(true)
    try {
      const data = await loadSale(db, saleId)
      await printRows(receiptRows(data, shop, cat, receiptLang(shop, lang)), printer, kick)
      if (printer.via !== 'dialog') say(t('printed'))
    } catch (e) { printProblem(e, () => void print(saleId, kick)) }
    setPrinting(false)
  }
  const printProblem = (e: unknown, again: () => void) => {
    console.error(e)
    const why = e instanceof PrintError ? e.reason : 'failed'
    if (why === 'choose') say(t('printChoose'), { bad: true, action: { label: t('chooseBtn'), run: openPrinter } })
    else if (why === 'blocked') say(t('printBlocked'), { bad: true })
    else say(t('printFailed'), { bad: true, action: { label: t('retry'), run: again } })
  }
  const save = async (saleId: string, r: Taken) => {
    const sale = await completeSale(db, shop, cat, { saleId, bill, payments: r.payments, rounding: r.rounding })
    setTorn({ bill, no: sale.bill_no })
    showCart(emptyCart)
    const cash = r.payments.some(p => p.method === 'cash')
    setLast({ id: sale.id, no: sale.bill_no, change: r.change, cash })
    setOpen(null)
    setToast(null)
    const direct = printer.via !== 'dialog'
    if (printer.auto) void print(sale.id, cash)
    else if (direct && printer.drawer && cash) kickDrawer(printer).catch(e => printProblem(e, () => void kickDrawer(printer).catch(console.error)))
  }
  useEffect(() => {
    if (!torn) return
    const timer = setTimeout(() => setTorn(null), 500)
    return () => clearTimeout(timer)
  }, [torn])

  const has = cart.lines.length > 0
  const actions = {
    editLine: (id: string) => setOpen({ kind: 'line', id }), lessOf, hold, clear,
    discount: () => { if (cartRef.current.lines.length) setOpen({ kind: 'billDiscount' }) },
    pay: () => { if (cartRef.current.lines.length) setOpen({ kind: 'pay' }) },
    print: () => { if (last && !printing) void print(last.id) },
    send: () => { if (last) setOpen({ kind: 'receipt', saleId: last.id, typeNumber: true }) },
  }

  // ── Keyboard ──
  // A layout effect, so a key pressed the instant a sale is saved already acts on that sale.
  useLayoutEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const keys: Record<string, () => void> = { F2: () => { searchRef.current?.focus(); searchRef.current?.select() }, F4: hold, F6: actions.discount, F7: actions.print, F9: actions.pay }
      const run = keys[e.key]
      if (!run) return
      e.preventDefault() // also stops the browser's own F-key actions
      if (!document.querySelector('dialog[open]') && !e.repeat) run()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const results = useMemo(() => cat.search(query), [cat, query])
  const enterSearch = () => {
    const code = cat.barcode(query.trim())
    if (code) scan(query.trim())
    else if (/^\d{6,}$/.test(query.trim())) return scan(query.trim())
    else if (results[0]) pick(results[0])
    else return
    setQuery('')
  }
  const counts = useMemo(() => {
    const m = new Map<string, number>()
    for (const l of cart.lines) {
      const v = cat.variant(l.variantId)
      m.set(v.productId, (m.get(v.productId) ?? 0) + (v.unit === 'pcs' ? l.qtyMilli / 1000 : 1))
    }
    return m
  }, [cart, cat])

  const left = useMemo(() => {
    const m = new Map<string, string>()
    for (const p of cat.active) {
      const v = p.variants.find(x => isLow(x, levels))
      if (!v) continue
      const n = levels.get(v.id)!
      // With several sizes, only the size itself can say how many: the tile just warns.
      m.set(p.row.id, n <= 0 && p.variants.every(x => (levels.get(x.id) ?? 1) <= 0) ? t('stockNone') : p.variants.length > 1 ? `${v.label}: ${stockText(Math.max(0, n), v.unit)}` : t('stockLeft', { qty: stockText(n, v.unit) }))
    }
    return m
  }, [cat, levels, t])
  const line = open && 'id' in open ? bill.lines.find(l => l.id === open.id) : undefined
  const lineVariant = line && cat.variant(line.variantId)
  const receipt = <Receipt shopName={shop.name || t('practice')} billNo={no} bill={bill} cat={cat} last={last} actions={actions} />

  return (
    <div className="till">
      <main className="flex flex-col min-h-0 pt-3">
        <div className="flex gap-2 px-3 sm:px-4">
          <div className="flex-1 min-w-0 flex items-center gap-2 pl-3 rounded-control bg-counter focus-within:outline focus-within:outline-[3px] focus-within:outline-accent" style={{ border: '1.5px solid var(--edge)' }}>
            <Icon name="search" />
            <input ref={searchRef} type="text" inputMode="search" enterKeyHint="search" autoComplete="off" autoCorrect="off" spellCheck={false} value={query} placeholder={t('search')} aria-label={t('search')}
              onChange={e => setQuery(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); enterSearch() } else if (e.key === 'Escape') { setQuery(''); e.currentTarget.blur() } }}
              className="flex-1 min-w-0 min-h-[50px] bg-transparent outline-none placeholder:text-ink-soft placeholder:opacity-100" />
            {query ? <button className="min-h-tap min-w-tap grid place-items-center" aria-label={t('clearSearch')} onClick={() => { setQuery(''); searchRef.current?.focus() }}><Icon name="close" /></button> : <kbd className="kbd mr-3">F2</kbd>}
          </div>
          <button className="btn px-3" aria-label={t('camera')} title={t('camera')} onClick={() => { setCamNote(null); setOpen({ kind: 'camera' }) }}><Icon name="camera" /></button>
          <button className="btn px-3" aria-label={low.length ? `${t('menu')}, ${t('lowMenu', { n: low.length })}` : t('menu')} title={t('menu')} onClick={openMenu}><span className="relative"><Icon name="menu" />{low.length > 0 && <span className="absolute -top-2 -right-2 w-3.5 h-3.5 rounded-full bg-warn" style={{ border: '2px solid var(--counter)' }} />}</span></button>
        </div>

        <div className="flex items-center gap-2 px-3 sm:px-4 pt-2">
          <p className={`text-small min-w-0 flex-1 rounded-control ${online ? 'text-ink-soft' : 'bg-warn text-on-warn font-semibold px-3 py-1.5'}`} role="status">
            {online ? (saved === 0 ? t('savedNone') : saved === 1 ? t('savedOne') : t('savedHere', { n: saved })) : t('offline')}
          </p>
          {update && !has && <button className="btn" onClick={update}>{t('update')}</button>}
          <button className="btn px-3" onClick={() => setOpen({ kind: 'bills' })} aria-label={t('recent')} title={t('recent')}><Icon name="receipt" /><span className="hidden min-[900px]:inline">{t('recent')}</span></button>
          <button className="btn" onClick={() => setOpen({ kind: 'held' })} aria-label={held.length ? t('heldCount', { n: held.length }) : t('held')}><Icon name="hold" size={18} />{held.length ? t('heldCount', { n: held.length }) : <span className="hidden min-[480px]:inline">{t('held')}</span>}</button>
        </div>

        {!query && (
          <nav className="tabs px-3 sm:px-4 py-2">
            {cat.shelves.map(s => <button key={s.row.id} className="btn whitespace-nowrap bg-transparent border-line" onClick={() => document.getElementById(`shelf-${s.row.id}`)?.scrollIntoView({ block: 'start' })}>{(lang === 'si' && s.row.name_si) || (lang === 'ta' && s.row.name_ta) || s.row.name}</button>)}
          </nav>
        )}

        <div ref={scroller} className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 sm:px-4 pb-6">
          {query ? (
            results.length ? (
              <section aria-label={t('results')} className="pt-4"><ShelfRow products={results.slice(0, 60)} cat={cat} counts={counts} left={left} onPick={p => { pick(p); setQuery('') }} /></section>
            ) : (
              <div className="py-10 max-w-md"><h2 className="text-title break-words">{t('noResults', { q: query })}</h2><p className="text-ink-soft mt-1">{t('noResultsHint')}</p></div>
            )
          ) : !cat.shelves.length ? (
            <div className="py-10 max-w-md"><h2 className="text-title">{t('noShelves')}</h2><p className="text-ink-soft mt-1 mb-4">{t('noProductsHint')}</p><button className="btn btn-main" onClick={() => openProducts()}>{t('products')}</button></div>
          ) : cat.shelves.map(s => (
            <section key={s.row.id} id={`shelf-${s.row.id}`} className="pt-3">
              <h2 className="text-price">{(lang === 'si' && s.row.name_si) || (lang === 'ta' && s.row.name_ta) || s.row.name}</h2>
              <ShelfRow products={s.products} cat={cat} counts={counts} left={left} onPick={pick} />
            </section>
          ))}
        </div>
      </main>

      <aside className="till-side" aria-label={t('bill')}><div className="slot" />{receipt}</aside>

      <div className="till-bar">
        {last && !has ? (
          <>
          <div className="flex items-center justify-between gap-3" role="status">
            <span><span className="block font-semibold">{last.cash ? t('change') : t('paidExact')}</span><span className="block text-small text-receipt-soft">{t('saved', { no: last.no })}</span></span>
            {last.cash && <BigMoney cents={last.change} className="text-[min(2.5rem,9vw)] leading-none" />}
          </div>
          <LastActions actions={actions} />
          </>
        ) : (
          <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 items-center">
            <button className="text-left min-h-pay min-w-0" disabled={!has} onClick={() => setOpen({ kind: 'bill' })} title={t('seeBill')}>
              <span className="flex items-center gap-1 text-small text-receipt-soft">{has ? <>{cart.lines.length === 1 ? t('oneItem') : t('items', { n: cart.lines.length })}<span className="wide-only"> · <u>{t('seeBill')}</u></span><Icon name="up" size={16} /></> : t('total')}</span>
              <BigMoney cents={bill.total} className="text-[min(2.1rem,8.2vw)] leading-none" />
            </button>
            <button className="pay" style={{ minWidth: 112 }} disabled={!has} onClick={actions.pay}>{t('pay')}</button>
          </div>
        )}
      </div>

      {torn && <div className="torn" aria-hidden="true"><Receipt shopName={shop.name || t('practice')} billNo={torn.no} bill={torn.bill} cat={cat} /></div>}

      {open?.kind === 'bill' && <Sheet title={t('bill')} onClose={() => setOpen(null)}>{receipt}</Sheet>}
      {open?.kind === 'weigh' && <QtySheet key={open.variant.id} name={cat.fullName(open.variant, lang)} unit={open.variant.unit} price={open.variant} onClose={() => setOpen(null)}
        onSet={q => { const v = open.variant; change(c => addLine(c, v, q, newId())); setOpen(null) }} />}
      {open?.kind === 'variants' && (
        <Sheet title={cat.name(open.product, lang)} onClose={() => setOpen(null)}>
          <p className="text-ink-soft mb-3">{t('chooseSize')}</p>
          <div className="grid gap-2">
            {open.product.variants.map(v => <button key={v.id} className="btn min-h-key justify-between text-price" onClick={() => pickVariant(v)}><span>{v.label}</span><span className="tabular-nums">{rs(v.priceCents)}</span></button>)}
          </div>
        </Sheet>
      )}
      {open?.kind === 'line' && line && lineVariant && (
        <QtySheet name={cat.fullName(lineVariant, lang)} unit={lineVariant.unit} price={line} current={line.qtyMilli} onClose={() => setOpen(null)}
          onSet={q => { change(c => setLine(c, line.id, { qtyMilli: q })); setOpen(null) }}
          onRemove={() => { removeWithUndo(line.id); setOpen(null) }} onDiscount={() => setOpen({ kind: 'lineDiscount', id: line.id })} />
      )}
      {open?.kind === 'lineDiscount' && line && lineVariant && (
        <DiscountSheet title={t('itemDiscount', { name: cat.fullName(lineVariant, lang) })} base={line.gross} max={maxLineDiscount(line.gross, shop.maxDiscountBp)} limitBp={shop.maxDiscountBp} current={line.discount}
          onClose={() => setOpen(null)} onSet={d => { change(c => setLine(c, line.id, { discount: d })); setOpen(null) }} />
      )}
      {open?.kind === 'billDiscount' && (
        <DiscountSheet title={t('billDiscount')} base={bill.gross - bill.lineDiscounts} max={maxBillDiscount(bill.gross, bill.lineDiscounts, shop.maxDiscountBp)} limitBp={shop.maxDiscountBp} current={cart.discount}
          onClose={() => setOpen(null)} onSet={d => { change(c => ({ ...c, discount: d })); setOpen(null) }} />
      )}
      {open?.kind === 'pay' && has && <PaySheet total={bill.total} cashStep={shop.cashRoundingCents} onSave={save} onClose={() => setOpen(null)} />}
      {open?.kind === 'held' && <HeldSheet held={held} cat={cat} limitBp={shop.maxDiscountBp} busy={has} onResume={h => void swap(h)} onDiscard={h => void discard(h)} onClose={() => setOpen(null)} />}
      {open?.kind === 'bills' && <BillsSheet onClose={() => setOpen(null)} onOpen={saleId => setOpen({ kind: 'receipt', saleId })} />}
      {open?.kind === 'receipt' && <ReceiptSheet saleId={open.saleId} typeNumber={open.typeNumber} shop={shop} cat={cat} paper={printer.paper} online={online} printing={printing} onPrint={() => void print(open.saleId)} onPrinter={openPrinter} onClose={() => setOpen(null)} />}
      {open?.kind === 'camera' && <CameraSheet onCode={scan} note={camNote} onClose={() => setOpen(null)} />}

      {/* An open dialog sits above the whole page, so the message has to live inside it. */}
      {toast && createPortal(
        <div key={toast.id} className={`toast ${toast.bad ? 'toast-bad' : ''}`} role={toast.bad ? 'alert' : 'status'}>
          <span className="flex-1 py-2 pr-2">{toast.text}</span>
          {toast.action && <button className="min-h-tap px-3 font-bold underline" onClick={() => { toast.action!.run(); setToast(null) }}>{toast.action.label}</button>}
        </div>,
        (open && document.querySelector('dialog[open]')) || document.body,
      )}
      <span className="sr-only" aria-live="polite">{has ? `${t('total')} ${amount(bill.total)}` : ''}</span>
    </div>
  )
}
