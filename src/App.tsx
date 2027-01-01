import { Component, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { seedSamples } from './data/samples'
import { emptyCart, type Cart } from './lib/cart'
import { loadCatalogue, type Catalogue } from './lib/catalogue'
import { db } from './lib/db'
import { LangContext, translator, useLang, type Lang } from './lib/i18n'
import { applyTheme, readPref, writePref, type Theme } from './lib/prefs'
import { loadPrinter, savePrinter, type PrinterSettings } from './lib/printer'
import { loadShop, saveShop, type Shop } from './lib/shop'
import { PrinterSheet } from './sell/PrinterSheet'
import { SellScreen } from './sell/SellScreen'
import { Segments } from './ui/Keypad'
import { Sheet } from './ui/Sheet'

interface Ready { shop: Shop; cat: Catalogue; cart: Cart; printer: PrinterSettings }

async function start(): Promise<Ready> {
  await seedSamples(db)
  const [shop, cat, printer, saved] = await Promise.all([loadShop(db), loadCatalogue(db), loadPrinter(db), db.meta.get('cart')])
  // Ask the browser not to clear our storage when the device runs low on space.
  void navigator.storage?.persist?.().catch(() => false)
  const cart = (saved?.value as Cart | undefined) ?? emptyCart
  return { shop, cat, printer, cart: { ...cart, lines: cart.lines.filter(l => cat.has(l.variantId)) } }
}

function useOnline() {
  const [online, set] = useState(navigator.onLine)
  useEffect(() => {
    const f = () => set(navigator.onLine)
    addEventListener('online', f)
    addEventListener('offline', f)
    return () => { removeEventListener('online', f); removeEventListener('offline', f) }
  }, [])
  return online
}

export function App() {
  const [lang, setLang] = useState<Lang>(() => readPref('lang', ['en', 'si', 'ta'], 'en'))
  const [theme, setTheme] = useState<Theme>(() => readPref('theme', ['auto', 'light', 'dark'], 'auto'))
  const value = useMemo(() => ({ lang, t: translator(lang) }), [lang])
  useEffect(() => { document.documentElement.lang = lang; writePref('lang', lang) }, [lang])
  useEffect(() => { writePref('theme', theme); return applyTheme(theme) }, [theme])
  return (
    <LangContext.Provider value={value}>
      <Guard><Shell theme={theme} setTheme={setTheme} setLang={setLang} /></Guard>
    </LangContext.Provider>
  )
}

function Shell({ theme, setTheme, setLang }: { theme: Theme; setTheme: (t: Theme) => void; setLang: (l: Lang) => void }) {
  const { lang, t } = useLang()
  const [ready, setReady] = useState<Ready | null>(null)
  const [broken, setBroken] = useState(false)
  const [display, setDisplay] = useState(false)
  const [printing, setPrinting] = useState(false)
  const online = useOnline()
  const { needRefresh: [needRefresh], updateServiceWorker } = useRegisterSW()
  useEffect(() => { start().then(setReady, e => { console.error(e); setBroken(true) }) }, [])

  if (broken) return <Stop title={t('dbTitle')} hint={t('dbHint')} />
  if (!ready) return <Loading />
  const change = (patch: Partial<Ready>) => {
    setReady(r => r && { ...r, ...patch })
    if (patch.shop) saveShop(db, patch.shop).catch(console.error)
    if (patch.printer) savePrinter(db, patch.printer).catch(console.error)
  }
  return (
    <>
      <SellScreen shop={ready.shop} cat={ready.cat} printer={ready.printer} startCart={ready.cart} online={online} openPrinter={() => setPrinting(true)} openDisplay={() => setDisplay(true)} update={needRefresh ? () => void updateServiceWorker(true) : null} />
      {display && (
        <Sheet title={t('display')} onClose={() => setDisplay(false)}>
          <h3 className="text-price mb-2">{t('language')}</h3>
          <Segments value={lang} label={t('language')} onChange={setLang} options={[{ value: 'en', label: 'English', lang: 'en' }, { value: 'si', label: 'සිංහල', lang: 'si' }, { value: 'ta', label: 'தமிழ்', lang: 'ta' }]} />
          <h3 className="text-price mt-5 mb-2">{t('theme')}</h3>
          <Segments value={theme} label={t('theme')} onChange={setTheme} options={[{ value: 'auto', label: t('auto') }, { value: 'light', label: t('light') }, { value: 'dark', label: t('dark') }]} />
          <button className="btn w-full mt-5" onClick={() => { setDisplay(false); setPrinting(true) }}>{t('printerTitle')}</button>
        </Sheet>
      )}
      {printing && <PrinterSheet shop={ready.shop} printer={ready.printer} cat={ready.cat} onClose={() => setPrinting(false)} onShop={d => change({ shop: { ...ready.shop, ...d } })} onPrinter={p => change({ printer: { ...ready.printer, ...p } })} />}
    </>
  )
}

function Loading() {
  const { t } = useLang()
  return (
    <div className="till" role="status" aria-label={t('loading')}>
      <div className="p-4"><div className="skeleton h-[52px] mb-8" />{[0, 1, 2].map(i => <div key={i} className="skeleton h-[110px] mb-9" />)}</div>
      <div className="till-side"><div className="slot" /><div className="bill"><p className="text-center text-receipt-soft py-8">{t('loading')}</p></div></div>
    </div>
  )
}

function Stop({ title, hint }: { title: string; hint: string }) {
  const { t } = useLang()
  return (
    <main className="min-h-full grid place-items-center p-6">
      <div className="max-w-md" role="alert">
        <h1 className="text-title mb-2">{title}</h1><p className="mb-5">{hint}</p>
        <button className="btn btn-main px-8" onClick={() => location.reload()}>{t('reload')}</button>
      </div>
    </main>
  )
}

class Guard extends Component<{ children: ReactNode }, { bad: boolean }> {
  override state = { bad: false }
  static getDerivedStateFromError() { return { bad: true } }
  override componentDidCatch(e: unknown) { console.error(e) }
  override render() { return this.state.bad ? <Crash /> : this.props.children }
}
function Crash() { const { t } = useLang(); return <Stop title={t('errTitle')} hint={t('errHint')} /> }
