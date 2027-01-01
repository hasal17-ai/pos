import type { ReactNode } from 'react'

export const Group = ({ title, children }: { title: string; children: ReactNode }) => <section className="mt-5"><h3 className="text-price mb-2">{title}</h3>{children}</section>

export const TextField = ({ id, label, value, max, lines, hint, money, lang, bad, note, onChange }: {
  id: string; label: string; value: string; max?: number; lines?: boolean; hint?: string; money?: boolean; lang?: string
  /** A mistake to fix, or a remark that stops nothing. */
  bad?: string; note?: ReactNode; onChange: (v: string) => void
}) => {
  const more = { id, lang, maxLength: max, value, placeholder: hint, 'aria-invalid': !!bad, 'aria-describedby': bad || note ? `${id}-note` : undefined }
  return (
    <div className="mb-3">
      <label htmlFor={id} className="block font-semibold mb-1">{label}</label>
      {lines ? <textarea {...more} className="field py-2 block" rows={2} onChange={e => onChange(e.target.value)} />
        : <input {...more} className={`field ${money ? 'tabular-nums font-semibold' : ''}`} inputMode={money ? 'decimal' : undefined} autoComplete="off" onChange={e => onChange(e.target.value)} />}
      {bad ? <p id={`${id}-note`} className="note-bad">{bad}</p> : note && <div id={`${id}-note`} className="text-small text-ink-soft mt-1">{note}</div>}
    </div>
  )
}

export const Check = ({ label, hint, on, set }: { label: string; hint?: string; on: boolean; set: (v: boolean) => void }) => (
  <label className="flex items-center gap-3 min-h-tap py-2 cursor-pointer">
    <input type="checkbox" className="flex-none w-6 h-6" style={{ accentColor: 'var(--accent)' }} checked={on} onChange={e => set(e.target.checked)} />
    <span><span className="block font-semibold">{label}</span>{hint && <span className="block text-small text-ink-soft">{hint}</span>}</span>
  </label>
)
