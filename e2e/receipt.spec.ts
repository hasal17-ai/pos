import { expect, test, type Page } from '@playwright/test'

declare global { interface Window { bytes: number[]; failNext: number; stuck: boolean; printed: number; opened: number } }

const item = (p: Page, name: string) => p.getByRole('button', { name: new RegExp(`^${name}, Rs\\.`) })
const side = (p: Page) => p.getByRole('complementary')
const dialog = (p: Page) => p.getByRole('dialog').last()
const tap = (p: Page, name: string) => dialog(p).getByRole('button', { name, exact: true }).click()

/** Stand-ins for the browser's printer connections. They record every byte and can be told to fail. */
async function fakePrinters(page: Page) {
  await page.addInitScript(() => {
    window.bytes = []; window.failNext = 0; window.printed = 0; window.opened = 0
    const take = (d: BufferSource) => { if (window.failNext-- > 0) throw new DOMException('gone', 'NetworkError'); window.bytes.push(...new Uint8Array(d as ArrayBuffer)) }
    const allowed = () => localStorage.getItem('fake.allowed') === '1', allow = () => localStorage.setItem('fake.allowed', '1')
    const usb = {
      vendorId: 1, productId: 2, serialNumber: 'x', productName: 'Fake POS-58', configuration: { interfaces: [{ interfaceNumber: 0, alternates: [{ interfaceClass: 7, endpoints: [{ direction: 'in', type: 'bulk', endpointNumber: 1 }, { direction: 'out', type: 'bulk', endpointNumber: 3 }] }] }] },
      open: async () => { window.opened++ }, close: async () => {}, claimInterface: async () => {}, transferOut: async (n: number, d: BufferSource) => { if (n !== 3) throw new Error('wrong endpoint'); if (window.stuck) await new Promise(() => {}); take(d); return { status: 'ok' } },
    }
    let writable: unknown = null
    const port = { getInfo: () => ({ bluetoothServiceClassId: 4353 }), get writable() { return writable }, open: async () => { window.opened++; writable = { getWriter: () => ({ write: async (d: BufferSource) => take(d), releaseLock() {}, abort: async () => {} }) } }, close: async () => { writable = null } }
    const ble = { id: 'b', name: 'Fake BLE', gatt: { disconnect() {}, connect: async () => ({ getPrimaryServices: async () => [{ getCharacteristics: async () => [{ properties: { write: false, writeWithoutResponse: false } }, { properties: { writeWithoutResponse: true }, writeValueWithoutResponse: async (d: BufferSource) => take(d) }] }] }) } }
    const put = (name: string, value: unknown) => Object.defineProperty(Navigator.prototype, name, { configurable: true, get: () => value })
    put('usb', { getDevices: async () => (allowed() ? [usb] : []), requestDevice: async () => { allow(); return usb } })
    put('serial', { getPorts: async () => (allowed() ? [port] : []), requestPort: async () => { allow(); return port } })
    put('bluetooth', { requestDevice: async () => ble })
    window.print = () => { window.printed++; window.dispatchEvent(new Event('beforeprint')) }
  })
}

/** Reads the printer commands back into a picture, the way a printer would. */
function decode(bytes: number[]) {
  const rows: number[][] = []
  let width = 0, drawer = 0, cuts = 0, i = 0
  while (i < bytes.length) {
    const [a, b] = [bytes[i], bytes[i + 1]]
    if (a === 0x1b && b === 0x40) i += 2
    else if (a === 0x1b && b === 0x70) { drawer++; i += 5 }
    else if (a === 0x1b && b === 0x4a) { for (let n = bytes[i + 2]!; n > 0; n--) rows.push([]); i += 3 }
    else if (a === 0x1b && b === 0x64) i += 3
    else if (a === 0x1d && b === 0x56) { cuts++; i += 4 }
    else if (a === 0x1d && b === 0x76) {
      const w = bytes[i + 4]! + bytes[i + 5]! * 256, h = bytes[i + 6]! + bytes[i + 7]! * 256
      width = w * 8
      for (let y = 0; y < h; y++) rows.push(bytes.slice(i + 8 + y * w, i + 8 + (y + 1) * w))
      i += 8 + w * h
    } else throw new Error(`Unknown command ${a} ${b} at ${i}`)
  }
  return { width, rows, drawer, cuts }
}
const ink = (d: ReturnType<typeof decode>) => d.rows.filter(r => r.some(Boolean)).length
async function picture(page: Page, d: ReturnType<typeof decode>, path: string) {
  const url = await page.evaluate(({ width, rows }) => {
    const c = document.createElement('canvas'); c.width = width; c.height = rows.length
    const x = c.getContext('2d')!; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = '#000'
    rows.forEach((r, y) => r.forEach((b, i) => { for (let k = 0; k < 8; k++) if (b & (0x80 >> k)) x.fillRect(i * 8 + k, y, 1, 1) }))
    return c.toDataURL()
  }, d)
  const { writeFileSync, mkdirSync } = await import('node:fs')
  mkdirSync('test-results', { recursive: true })
  writeFileSync(path, Buffer.from(url.split(',')[1]!, 'base64'))
}

async function open(page: Page, lang = 'en') {
  await fakePrinters(page)
  await page.addInitScript(l => localStorage.setItem('pos.lang', l), lang)
  await page.goto('/')
  await expect(page.locator('.item').first()).toBeVisible()
}
async function sell(page: Page) {
  await item(page, 'Bread').click()
  await page.keyboard.press('F9')
  await tap(page, 'Rs. 500')
  await expect(side(page)).toContainText('saved')
}
async function settings(page: Page) {
  await page.getByRole('button', { name: 'Device settings' }).click()
  await tap(page, 'Receipt and printer')
}

for (const paper of [58, 80] as const)
  test(`print window: one page, ${paper} mm wide, nothing but the receipt`, async ({ page }) => {
    await open(page)
    if (paper === 80) { await settings(page); await tap(page, '80 mm'); await tap(page, 'Done') }
    await sell(page)
    await page.keyboard.press('F7')
    await expect.poll(() => page.evaluate(() => window.printed)).toBe(1)
    const pdf = (await page.pdf({ preferCSSPageSize: true, path: `test-results/print-${paper}.pdf` })).toString('latin1')
    expect(pdf.match(/\/Type\s*\/Page\b/g)).toHaveLength(1)
    const box = /\/MediaBox\s*\[\s*0 0 ([\d.]+)/.exec(pdf)!
    expect(Math.round((Number(box[1]) / 72) * 25.4)).toBe(paper)
  })

test('USB: prints straight away, remembers the printer after a reload', async ({ page }) => {
  await open(page)
  await settings(page)
  await tap(page, 'USB')
  await expect(dialog(page).getByRole('button', { name: 'Print a test receipt' })).toBeDisabled()
  await tap(page, 'Choose printer')
  await expect(dialog(page)).toContainText('Chosen: Fake POS-58')
  await dialog(page).getByLabel('Shop name').fill('Nimal Stores')
  await dialog(page).getByLabel('Address').fill('12 Main Street\nKandy')
  await tap(page, 'Print a test receipt')
  await expect(dialog(page)).toContainText('Sent to the printer')
  await picture(page, decode(await page.evaluate(() => window.bytes)), 'test-results/thermal-en.png')
  await tap(page, 'Done')
  await page.reload()
  await sell(page)
  await expect(side(page)).toContainText('Nimal Stores')
  await side(page).getByRole('button', { name: /^Print/ }).click()
  await expect(page.getByText('Sent to the printer')).toBeVisible()
  const d = decode(await page.evaluate(() => window.bytes))
  expect(d.width).toBe(384)
  expect(ink(d)).toBeGreaterThan(150)
  expect([d.cuts, d.drawer]).toEqual([0, 0])
})

test('Bluetooth: auto print and drawer, only on cash, cut on 80 mm', async ({ page }) => {
  await open(page)
  await settings(page)
  await tap(page, '80 mm')
  await tap(page, 'Bluetooth')
  await tap(page, 'Choose printer')
  await dialog(page).getByLabel('Open the cash drawer').check()
  await dialog(page).getByLabel('Print after every sale').check()
  await tap(page, 'Done')
  await sell(page)
  await expect(page.getByText('Sent to the printer')).toBeVisible()
  const cash = decode(await page.evaluate(() => window.bytes.splice(0)))
  expect([cash.width, cash.drawer, cash.cuts]).toEqual([576, 1, 1])
  await item(page, 'Egg').click()
  await page.keyboard.press('F9')
  await tap(page, 'Card')
  await tap(page, 'Card paid Rs. 38.00')
  await expect.poll(() => page.evaluate(() => window.bytes.length)).toBeGreaterThan(1000)
  await expect(page.getByText('Sent to the printer')).toBeVisible()
  expect(decode(await page.evaluate(() => window.bytes)).drawer).toBe(0)
})

test('a printer that is not in the Bluetooth list can use the other way', async ({ page }) => {
  await open(page)
  await settings(page)
  await tap(page, 'Bluetooth')
  await tap(page, 'My printer is not in the list')
  await expect(dialog(page)).toContainText('Chosen: Fake BLE')
  await tap(page, 'Print a test receipt')
  await expect(dialog(page)).toContainText('Sent to the printer')
  expect(ink(decode(await page.evaluate(() => window.bytes)))).toBeGreaterThan(200)
})

test('printer off: the sale is safe, and Try again prints it', async ({ page }) => {
  await open(page)
  await settings(page)
  await tap(page, 'USB')
  await tap(page, 'Choose printer')
  await dialog(page).getByLabel('Print after every sale').check()
  await tap(page, 'Done')
  await page.evaluate(() => { window.failNext = 1 })
  await sell(page)
  await expect(page.getByRole('alert')).toContainText('Not printed. The bill is saved.')
  await expect(side(page)).toContainText('Rs. 370.00')
  await page.evaluate(() => { window.bytes = [] })
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByText('Sent to the printer')).toBeVisible()
  decode(await page.evaluate(() => window.bytes))
})

test('out of paper: a printer that stops answering does not block the counter', async ({ page }) => {
  await open(page)
  await settings(page)
  await tap(page, 'USB')
  await tap(page, 'Choose printer')
  await tap(page, 'Done')
  await sell(page)
  await page.evaluate(() => { window.stuck = true })
  await page.keyboard.press('F7')
  await sell(page) // the next customer does not wait
  await expect(side(page)).toContainText('A-000002')
  await expect(page.getByRole('alert')).toContainText('Not printed. The bill is saved.', { timeout: 12000 })
  await page.evaluate(() => { window.stuck = false; window.bytes = [] })
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByText('Sent to the printer')).toBeVisible()
  decode(await page.evaluate(() => window.bytes))
})

test('says so when the browser refuses to print', async ({ page }) => {
  await open(page)
  await page.evaluate(() => { window.print = () => {} })
  await sell(page)
  await page.keyboard.press('F7')
  await expect(page.getByRole('alert')).toContainText('did not open the print window')
})

test('WhatsApp: the whole bill, to the right number, from an old bill too', async ({ page }) => {
  await open(page)
  await sell(page)
  await side(page).getByRole('button', { name: 'WhatsApp' }).click()
  await expect(dialog(page).getByLabel('WhatsApp number')).toBeFocused()
  await page.keyboard.type('077 123', { delay: 70 })
  await expect(dialog(page)).toContainText('does not look like a phone number')
  await expect(dialog(page).getByRole('link', { name: 'WhatsApp' })).toHaveCount(0)
  await page.keyboard.type(' 4567', { delay: 70 })
  const url = new URL((await dialog(page).getByRole('link', { name: 'WhatsApp' }).getAttribute('href'))!)
  expect(url.pathname).toBe('/94771234567')
  for (const s of ['Bill A-000001', 'Bread: 1 × 130.00 = 130.00', '*Total: Rs. 130.00*', 'Cash: 500.00', 'Change: 370.00']) expect(url.searchParams.get('text')).toContain(s)
  await tap(page, 'Close')
  await item(page, 'Egg').click()
  await page.getByRole('button', { name: 'Recent bills' }).click()
  await dialog(page).getByRole('button', { name: /A-000001/ }).click()
  await expect(dialog(page)).toContainText('Receipt A-000001')
  await expect(dialog(page).getByRole('img', { name: 'Preview' })).toBeVisible()
})

test('offline: receipts still print', async ({ page, context }) => {
  await open(page)
  await page.evaluate(() => navigator.serviceWorker.ready)
  await expect.poll(() => page.evaluate(async () => (await caches.keys()).length)).toBeGreaterThan(0)
  await context.setOffline(true)
  await page.reload()
  await sell(page)
  await page.keyboard.press('F7')
  await expect.poll(() => page.evaluate(() => window.printed)).toBe(1)
})

for (const lang of ['en', 'si', 'ta'] as const)
  test(`receipt screens fit a small phone (${lang}), and the paper is readable`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 })
    await open(page, lang)
    const fits = async (where: string) => expect(await page.evaluate(() => {
      const top = [...document.querySelectorAll('dialog[open]')].pop() ?? document, out: string[] = []
      if (document.documentElement.scrollWidth > innerWidth) out.push('page scrolls sideways')
      for (const b of top.querySelectorAll<HTMLElement>('button, a, input:not([type=checkbox]), textarea')) {
        const r = b.getBoundingClientRect()
        const off = !b.closest('.tabs') && r.right > innerWidth + 1 // the tabs scroll sideways by design
        if (r.width && (r.height < 47.5 || r.width < 47.5 || off || b.scrollWidth > b.clientWidth + 1)) out.push(`${b.ariaLabel ?? b.textContent ?? b.id}: ${r.width.toFixed()}x${r.height.toFixed()}`)
      }
      return out
    }), where).toEqual([])
    await page.locator('.item').nth(6).click()
    await page.locator('.till-bar .pay').click()
    await page.locator('dialog .chip').nth(1).click()
    await expect(page.locator('.till-bar .bill-btn')).toHaveCount(2)
    await fits('after the sale')
    await page.locator('.till-bar .bill-btn').nth(1).click()
    await expect(page.locator('dialog img')).toBeVisible()
    await fits('receipt')
    await page.locator('dialog .btn-main + .btn').click()
    await expect(page.locator('dialog')).toHaveCount(2)
    const d = page.locator('dialog').last()
    await d.getByRole('button', { name: 'USB' }).click()
    await fits('printer')
    await d.locator('section').nth(1).locator('button.btn').first().click()
    await expect(d).toContainText('Fake POS-58')
    await d.locator('section').nth(1).locator('button.btn').last().click()
    await expect.poll(() => page.evaluate(() => window.bytes.length)).toBeGreaterThan(5000)
    await page.waitForTimeout(150)
    await picture(page, decode(await page.evaluate(() => window.bytes)), `test-results/thermal-${lang}-phone.png`)
  })
