// Checks every text and control pair in tokens.css against WCAG AA. Run: node docs/blueprint/check-contrast.mjs
import { readFileSync } from 'node:fs'
const css = readFileSync(new URL('./tokens.css', import.meta.url), 'utf8')
const block = sel => Object.fromEntries([...css.split(sel)[1].split('}')[0].matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})/g)].map(m => [m[1], m[2]]))
const light = block(':root, [data-theme="light"] {'), dark = block('\n[data-theme="dark"] {')
const themes = { light, dark, 'light+chilli': { ...light, ...block('\n[data-accent="chilli"] {') } }
themes['dark+chilli'] = { ...dark, ...block('\n[data-accent="chilli"] {'), ...block('[data-theme="dark"][data-accent="chilli"] {') }
const lum = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4).reduce((s, c, i) => s + c * [.2126, .7152, .0722][i], 0)
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + .05) / (y + .05) }
const pairs = [['ink', 'wall', 4.5], ['ink', 'counter', 4.5], ['ink-soft', 'wall', 4.5], ['ink-soft', 'counter', 4.5], ['on-accent', 'accent', 4.5], ['accent', 'wall', 4.5],
  ['on-danger', 'danger', 4.5], ['danger', 'counter', 4.5], ['on-warn', 'warn', 4.5], ['receipt-ink', 'receipt', 4.5], ['receipt-soft', 'receipt', 4.5], ['receipt', 'receipt-accent', 4.5], ['edge', 'counter', 3], ['edge', 'wall', 3]]
let bad = 0
for (const [name, t] of Object.entries(themes)) for (const [f, b, min] of pairs) {
  const r = ratio(t[f], t[b]); if (r < min) bad++
  console.log(`${r < min ? 'FAIL' : 'ok  '} ${name.padEnd(13)} ${(f + ' on ' + b).padEnd(28)} ${r.toFixed(2)} (needs ${min})`)
}
process.exit(bad ? 1 : 0)
