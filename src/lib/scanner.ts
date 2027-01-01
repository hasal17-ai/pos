import { useEffect, useRef } from 'react'

const GAP_MS = 60 // scanners send a key every 5-30 ms; people do not manage six in a row this fast
const MIN = 6

/** When a sheet over a screen also listens, only the newest one hears the scan. */
const listening: symbol[] = []

const field = () => { const el = document.activeElement; return el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && el.type !== 'checkbox') ? el : null }
function putBack(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
  if (!el.isConnected || el.value === value) return
  const proto = el instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype
  Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value) // the real setter, so React notices
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

/**
 * USB scanners type like a keyboard and finish with Enter. This spots that burst anywhere on the
 * screen and swallows the Enter, so a scan can never press Pay or confirm a payment by accident.
 * If the cursor was in a field, the field gets back what it held before the scan.
 */
export function useScanner(onScan: (code: string) => void) {
  const cb = useRef(onScan)
  cb.current = onScan
  useEffect(() => {
    let buf = '', last = 0, before: { el: HTMLInputElement | HTMLTextAreaElement; value: string } | null = null
    const me = Symbol('scanner')
    listening.push(me)
    const onKey = (e: KeyboardEvent) => {
      if (listening[listening.length - 1] !== me) { buf = ''; return }
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const quick = e.timeStamp - last <= GAP_MS
      if (e.key === 'Enter' || e.key === 'Tab') {
        if (quick && buf.length >= MIN) {
          e.preventDefault()
          e.stopImmediatePropagation()
          if (before) putBack(before.el, before.value)
          cb.current(buf)
        }
        buf = ''
      } else if (e.key.length === 1) {
        if (!quick || !buf) { const el = field(); before = el && { el, value: el.value } }
        buf = (quick ? buf : '') + e.key
        last = e.timeStamp
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => { listening.splice(listening.indexOf(me), 1); window.removeEventListener('keydown', onKey, true) }
  }, [])
}

let audio: AudioContext | undefined
/** A short high beep for "added", a low one for "not found". Silent if the browser blocks sound. */
export function beep(ok: boolean) {
  try {
    audio ??= new AudioContext()
    const o = audio.createOscillator(), g = audio.createGain(), now = audio.currentTime, len = ok ? 0.07 : 0.28
    o.frequency.value = ok ? 1750 : 220
    o.type = ok ? 'sine' : 'square'
    g.gain.setValueAtTime(0.12, now)
    g.gain.exponentialRampToValueAtTime(0.001, now + len)
    o.connect(g).connect(audio.destination)
    o.start(now)
    o.stop(now + len)
  } catch { /* sound is a bonus */ }
}
