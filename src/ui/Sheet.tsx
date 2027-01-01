import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { useLang } from '../lib/i18n'
import { Icon } from './art'

/** A modal sheet: rises from the bottom on a phone, centred on a larger screen. Esc and the backdrop close it. */
export function Sheet({ title, onClose, onKey, children, kind = '' }: {
  title: ReactNode; onClose: () => void; onKey?: (e: KeyboardEvent) => void; children: ReactNode; kind?: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const { t } = useLang()
  useEffect(() => {
    const d = ref.current!
    if (!d.open) d.showModal()
    // Focus the sheet itself, so Enter means "confirm" and not "press the first button".
    d.focus()
    return () => d.close()
  }, [])
  return (
    <dialog ref={ref} tabIndex={-1} className={`sheet ${kind} outline-none`} onKeyDown={onKey}
      onCancel={e => { e.preventDefault(); onClose() }}
      onPointerDown={e => { if (e.target === ref.current) onClose() }}>
      <header className="flex items-center justify-between gap-3 pl-4 pr-2 pt-2 pb-1">
        <h2 className="text-title min-w-0">{title}</h2>
        <button className="btn border-transparent bg-transparent" onClick={onClose} aria-label={t('close')}><Icon name="close" /></button>
      </header>
      <div className="sheet-body">{children}</div>
    </dialog>
  )
}
