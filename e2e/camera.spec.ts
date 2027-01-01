import { expect, test } from '@playwright/test'
import { writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/** Draws an EAN-13 into a one-frame Y4M video, which Chromium plays as if it were the camera. */
function barcodeVideo(code: string) {
  const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011']
  const parity = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'][+code[0]!]!
  const flip = (s: string) => [...s].map(b => (b === '1' ? '0' : '1')).join('')
  const g = (s: string) => [...flip(s)].reverse().join('')
  const d = [...code].map(Number)
  const bits = '101' + d.slice(1, 7).map((n, i) => (parity[i] === 'L' ? L[n]! : g(L[n]!))).join('') + '01010' + d.slice(7).map(n => flip(L[n]!)).join('') + '101'
  const w = 640, h = 480, unit = 4, x0 = (w - bits.length * unit) >> 1
  const y = Buffer.alloc(w * h, 235)
  for (let r = 140; r < 340; r++) for (let x = 0; x < bits.length * unit; x++) if (bits[Math.floor(x / unit)] === '1') y[r * w + x0 + x] = 16
  const file = join(tmpdir(), `pos-barcode-${code}.y4m`)
  writeFileSync(file, Buffer.concat([Buffer.from(`YUV4MPEG2 W${w} H${h} F10:1 Ip A1:1 C420jpeg\nFRAME\n`), y, Buffer.alloc((w * h) / 2, 128)]))
  return file
}

test.use({
  permissions: ['camera'],
  launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-video-capture=${barcodeVideo('2000000000022')}`] },
})

test('camera reads a barcode, adds it once while it stays in view', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Scan with camera' }).click()
  await expect(page.getByRole('dialog')).toContainText('Tinned fish 425 g added')
  await page.waitForTimeout(2500)
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(page.getByRole('complementary')).toContainText('1 × 560.00')
})
