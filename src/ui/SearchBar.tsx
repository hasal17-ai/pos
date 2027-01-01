import { useEffect, type RefObject } from 'react'
import { useLang } from '../lib/i18n'
import { Icon } from './art'

/** Search and camera for a list screen. F2 jumps here. */
export function SearchBar({ inputRef, value, label, onChange, onEnter, onCamera }: {
  inputRef: RefObject<HTMLInputElement | null>; value: string; label: string; onChange: (q: string) => void; onEnter: () => void; onCamera: () => void
}) {
  const { t } = useLang()
  useEffect(() => {
    const f = (e: KeyboardEvent) => { if (e.key === 'F2' && !document.querySelector('dialog[open]')) { e.preventDefault(); inputRef.current?.focus(); inputRef.current?.select() } }
    window.addEventListener('keydown', f)
    return () => window.removeEventListener('keydown', f)
  }, [inputRef])
  return (
    <div className="flex gap-2 px-3 sm:px-4 pt-3">
      <div className="flex-1 min-w-0 flex items-center gap-2 pl-3 rounded-control bg-counter focus-within:outline focus-within:outline-[3px] focus-within:outline-accent" style={{ border: '1.5px solid var(--edge)' }}>
        <Icon name="search" />
        <input ref={inputRef} type="text" inputMode="search" autoComplete="off" spellCheck={false} value={value} placeholder={label} aria-label={label} onChange={e => onChange(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') onEnter(); else if (e.key === 'Escape') onChange('') }}
          className="flex-1 min-w-0 min-h-[50px] bg-transparent outline-none placeholder:text-ink-soft placeholder:opacity-100" />
        {value && <button className="min-h-tap min-w-tap grid place-items-center" aria-label={t('clearSearch')} onClick={() => { onChange(''); inputRef.current?.focus() }}><Icon name="close" /></button>}
      </div>
      <button className="btn px-3" aria-label={t('camera')} title={t('camera')} onClick={onCamera}><Icon name="camera" /></button>
    </div>
  )
}
