import type { Row } from './receipt'

const family = '"Hanken Grotesk Variable", "Noto Sans Sinhala Variable", "Noto Sans Tamil Variable", "Noto Sans Sinhala", "Noto Sans Tamil", sans-serif'
const titleFamily = `"Gemunu Libre Variable", ${family}`
const indic = /[\u0b80-\u0bff\u0d80-\u0dff]/

/** Splits text to fit a width: at spaces if it can, otherwise between whole letters (never inside one). */
export function wrap(text: string, width: number, measure: (s: string) => number): string[] {
  const out: string[] = []
  let line = ''
  const letters = (s: string) => ('Segmenter' in Intl ? [...new Intl.Segmenter().segment(s)].map(x => x.segment) : [...s])
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word
    if (measure(next) <= width) { line = next; continue }
    if (line) out.push(line)
    line = ''
    if (measure(word) <= width) { line = word; continue }
    for (const l of letters(word)) {
      if (line && measure(line + l) > width) { out.push(line); line = '' }
      line += l
    }
  }
  if (line || !out.length) out.push(line)
  return out
}

/** Draws the receipt at the printer's own dots. `scale` makes the same picture sharper for screens and print dialogs. */
export async function drawReceipt(rows: Row[], dots: number, scale = 1): Promise<HTMLCanvasElement> {
  const wide = dots > 400
  const size = { small: wide ? 23 : 21, body: wide ? 27 : 24, title: wide ? 52 : 42, total: wide ? 42 : 34 }
  const font = (s: keyof typeof size, bold?: boolean) => `${bold ? 700 : 500} ${size[s]}px ${s === 'title' ? titleFamily : family}`

  // Canvas does not wait for web fonts. Ask for exactly the letters needed; if one is missing offline, the device's own is used.
  await Promise.all(rows.map(r => (r.kind === 'text' || r.kind === 'pair') && document.fonts.load(font(r.size, r.bold), r.kind === 'text' ? r.text : r.left + r.right).catch(() => [])))

  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('No canvas')
  const draws: (() => void)[] = []
  let y = 6
  const put = (text: string, x: number, at: number, f: string, align: CanvasTextAlign) => draws.push(() => { ctx.font = f; ctx.textAlign = align; ctx.fillText(text, x, at) })
  for (const r of rows) {
    if (r.kind === 'gap') { y += 14; continue }
    if (r.kind === 'rule') {
      const at = y + 9
      draws.push(() => { for (let x = 0; x < dots; x += 12) ctx.fillRect(x, at, 7, 2) })
      y += 20
      continue
    }
    const f = font(r.size, r.bold)
    ctx.font = f
    const measure = (s: string) => ctx.measureText(s).width
    const all = r.kind === 'text' ? r.text : r.left + r.right
    const step = Math.round(size[r.size] * (indic.test(all) ? 1.5 : 1.28)), base = Math.round(step * 0.76)
    if (r.kind === 'text') {
      for (const line of wrap(r.text, dots, measure)) {
        put(line, r.align === 'center' ? dots / 2 : 0, y + base, f, r.align ?? 'left')
        y += step
      }
    } else {
      const right = measure(r.right), lines = wrap(r.left, Math.max(dots - right - 14, dots * 0.3), measure)
      // A long label takes lines of its own rather than run into the amount.
      const fits = measure(lines[lines.length - 1]!) + 14 + right <= dots
      lines.forEach((line, i) => put(line, 0, y + base + i * step, f, 'left'))
      y += step * (lines.length - 1 + (fits ? 0 : 1))
      put(r.right, dots, y + base, f, 'right')
      y += step
    }
  }
  const height = y + 6
  const s = Math.max(1, Math.min(scale, 8000 / height)) // phones refuse very tall pictures
  canvas.width = Math.round(dots * s)
  canvas.height = Math.round(height * s)
  ctx.scale(s, s)
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, dots, height)
  ctx.fillStyle = '#000'
  ctx.textBaseline = 'alphabetic'
  draws.forEach(d => d())
  return canvas
}

export const toPng = (c: HTMLCanvasElement) => new Promise<Blob>((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error('Picture too large'))), 'image/png'))
