import { useEffect, useState, type KeyboardEvent } from 'react'
import { useLang } from '../lib/i18n'
import { Icon } from './art'

/** Number entry shared by touch keys and a real keyboard. The first key replaces a prefilled value. */
export function useEntry(places: number, initial = '') {
  const [text, setText] = useState(initial)
  const [fresh, setFresh] = useState(true)
  const reset = (value = '') => { setText(value); setFresh(true) }
  const press = (k: string) => {
    setText(old => {
      const cur = fresh && k !== 'back' ? '' : old
      if (k === 'back') return cur.slice(0, -1)
      if (k === '.') return !places || cur.includes('.') ? cur : (cur || '0') + '.'
      const next = (cur === '0' ? '' : cur) + k
      const [whole = '', frac = ''] = next.split('.')
      return whole.length > 7 || frac.length > places ? cur : /^0+$/.test(next) ? '0' : next
    })
    setFresh(false)
  }
  // A barcode scanned while a sheet is open types into it. Throw those digits away.
  useEffect(() => {
    const drop = () => { setText(''); setFresh(true) }
    window.addEventListener('pos:scan-dropped', drop)
    return () => window.removeEventListener('pos:scan-dropped', drop)
  }, [])
  const onKey = (enter: () => void) => (e: KeyboardEvent) => {
    const el = e.target as HTMLElement
    if (e.ctrlKey || e.metaKey || e.altKey) return
    if (e.key === 'Enter') { if (el.tagName !== 'BUTTON') { e.preventDefault(); if (!e.repeat) enter() } return }
    if (el.tagName === 'INPUT') return
    if (/^\d$/.test(e.key) || e.key === '.') press(e.key)
    else if (e.key === 'Backspace') { e.preventDefault(); press('back') }
  }
  return { text, press, reset, onKey }
}

export function Keypad({ press, places }: { press: (k: string) => void; places: number }) {
  const { t } = useLang()
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', places ? '.' : '00', '0', 'back']
  return (
    <div className="grid grid-cols-3 gap-2">
      {keys.map(k => (
        // Keep focus on the sheet, so the Enter key still confirms after touching a key.
        <button key={k} type="button" className="btn min-h-key text-title font-display font-bold" onMouseDown={e => e.preventDefault()} onClick={() => press(k)} aria-label={k === 'back' ? t('back') : undefined}>
          {k === 'back' ? <Icon name="back" size={28} /> : k}
        </button>
      ))}
    </div>
  )
}

export function Segments<V extends string>({ value, options, onChange, label }: { value: V; options: { value: V; label: string; lang?: string }[]; onChange: (v: V) => void; label: string }) {
  return (
    <div role="group" aria-label={label} className={`rounded-control border border-edge overflow-hidden ${options.length > 3 ? 'grid grid-cols-2 gap-px bg-edge' : 'flex'}`}>
      {options.map(o => (
        <button key={o.value} type="button" lang={o.lang} aria-pressed={o.value === value} onMouseDown={e => e.preventDefault()} onClick={() => onChange(o.value)}
          className={`flex-1 min-h-tap px-3 font-semibold ${options.length > 3 ? '' : 'border-l first:border-l-0 border-edge'} ${o.value === value ? 'bg-ink text-wall' : 'bg-counter text-ink'}`}>{o.label}</button>
      ))}
    </div>
  )
}
