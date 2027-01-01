import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useLang } from '../lib/i18n'

export interface Toast { text: string; bad?: boolean; undo?: () => void }

/** An open dialog sits above the whole page, so the message has to live inside it. */
export function ToastBar({ toast, inSheet, done }: { toast: Toast | null; inSheet: boolean; done: () => void }) {
  const { t } = useLang()
  const end = useRef(done)
  end.current = done
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => end.current(), toast.undo ? 7000 : 4000)
    return () => clearTimeout(timer)
  }, [toast])
  return toast && createPortal(
    <div className={`toast ${toast.bad ? 'toast-bad' : ''}`} role={toast.bad ? 'alert' : 'status'}><span className="flex-1 py-2 pr-2">{toast.text}</span>{toast.undo && <button className="min-h-tap px-3 font-bold underline" onClick={toast.undo}>{t('undo')}</button>}</div>,
    (inSheet && document.querySelector('dialog[open]')) || document.body)
}
