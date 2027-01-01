// Tailwind 3 on purpose: version 4 needs Chrome 111, and Windows 7/8 laptops stop at Chrome 109.
const v = name => `var(--${name})`
/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    colors: {
      transparent: 'transparent', current: 'currentColor',
      wall: v('wall'), counter: v('counter'), shelf: v('shelf'), line: v('line'), edge: v('edge'),
      ink: v('ink'), 'ink-soft': v('ink-soft'), accent: v('accent'), 'on-accent': v('on-accent'),
      danger: v('danger'), 'on-danger': v('on-danger'), warn: v('warn'), 'on-warn': v('on-warn'),
      receipt: v('receipt'), 'receipt-ink': v('receipt-ink'), 'receipt-soft': v('receipt-soft'), 'receipt-accent': v('receipt-accent'),
    },
    borderRadius: { none: '0', control: v('r-control'), sheet: v('r-sheet'), full: '999px' },
    fontFamily: { display: v('font-display'), ui: v('font-ui') },
    fontSize: { small: v('text-small'), body: v('text-body'), price: v('text-price'), title: v('text-title'), total: v('text-total') },
    extend: { minHeight: { tap: v('tap-min'), key: v('tap-key'), pay: v('tap-pay') }, minWidth: { tap: v('tap-min') } },
  },
}
