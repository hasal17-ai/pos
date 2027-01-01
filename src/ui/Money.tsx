import { Fragment } from 'react'
import { rs } from '../lib/money'

/** A large total. Each digit sits in a fixed cell, because the display font has no tabular figures. */
export function BigMoney({ cents, className = '' }: { cents: number; className?: string }) {
  const text = rs(cents)
  return (
    <span className={`num-display ${className}`}>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">{[...text].map((c, i) => (/\d/.test(c) ? <i key={i}>{c}</i> : <Fragment key={i}>{c}</Fragment>))}</span>
    </span>
  )
}
