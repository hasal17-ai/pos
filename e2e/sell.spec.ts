import { expect, test, type Page } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  page.on('pageerror', e => { throw e })
  await page.goto('/')
  await expect(item(page, 'Bread')).toBeVisible()
})

const item = (p: Page, name: string) => p.getByRole('button', { name: new RegExp(`^${name}, Rs\\.`) })
const side = (p: Page) => p.getByRole('complementary')
const pay = (p: Page) => side(p).getByRole('button', { name: /^Pay/ })
const tap = (p: Page, name: string) => p.getByRole('dialog').getByRole('button', { name, exact: true }).click()
const keys = async (p: Page, s: string) => { for (const k of s) await tap(p, k) }
const scan = async (p: Page, code: string) => { await p.evaluate(c => {
  // Same shape as a USB scanner: a burst of keys, then Enter, sent to whatever has focus.
  for (const key of [...c, 'Enter']) (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
}, code) }

/** Everything stored on the device. */
const store = (p: Page) => p.evaluate(async () => {
  const db = await new Promise<IDBDatabase>((ok, no) => { const r = indexedDB.open('corner-shop-pos'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error) })
  const all = (n: string) => new Promise<any[]>(ok => { const r = db.transaction(n).objectStore(n).getAll(); r.onsuccess = () => ok(r.result) })
  const out = { sales: await all('sales'), items: await all('sale_items'), payments: await all('sale_payments'), outbox: await all('outbox'), held: await all('held') }
  db.close()
  return out
})

test('three items for cash, in a few taps and with the right change', async ({ page }) => {
  const t0 = Date.now()
  await item(page, 'Bread').click()
  await item(page, 'Egg').click()
  await item(page, 'Samba rice').click()
  await tap(page, '2 kg')
  await expect(side(page)).toContainText('Rs. 628.00')
  await pay(page).click()
  await tap(page, 'Rs. 1,000')
  await expect(side(page)).toContainText('Rs. 372.00')
  console.log(`      6 taps, ${Date.now() - t0} ms of app and browser time`)
  const s = await store(page)
  expect(s.sales).toHaveLength(1)
  expect(s.sales[0]).toMatchObject({ bill_no: 'A-000001', total_cents: 62800, rounding_cents: 0 })
  expect(s.payments[0]).toMatchObject({ method: 'cash', amount_cents: 62800, tendered_cents: 100000 })
  expect(s.outbox).toHaveLength(1)
  await expect(side(page)).toContainText('A-000002')
})

test('split payment: cash, then card, then QR', async ({ page }) => {
  await item(page, 'Ceylon tea').click()
  await item(page, 'Bread').click()
  await pay(page).click()
  await keys(page, '200')
  await tap(page, 'Take Rs. 200.00, Rs. 410.00 left')
  await tap(page, 'Card')
  await keys(page, '300')
  await page.getByLabel('Slip or reference').fill('4417')
  await tap(page, 'Take Rs. 300.00, Rs. 110.00 left')
  await tap(page, 'QR')
  await keys(page, '111')
  await expect(page.getByRole('dialog')).toContainText('more than the bill')
  await tap(page, 'Delete last digit')
  await keys(page, '0')
  await tap(page, 'QR paid Rs. 110.00')
  await expect(side(page)).toContainText('Bill A-000001 saved')
  const s = await store(page)
  expect(s.payments.map(p => [p.method, p.amount_cents, p.reference]).sort()).toEqual([['card', 30000, '4417'], ['cash', 20000, ''], ['qr', 11000, '']])
})

test('decimal weight, by grams, by kilos and by rupees', async ({ page }) => {
  await item(page, 'Red dhal').click()
  await keys(page, '375')
  await tap(page, 'Add')
  await item(page, 'Red dhal').click()
  await tap(page, 'kg')
  await keys(page, '1.25')
  await tap(page, 'Add')
  await item(page, 'Red dhal').click()
  await tap(page, 'Rs.')
  await keys(page, '100')
  await expect(page.getByRole('dialog')).toContainText('339 g')
  await tap(page, 'Add')
  await item(page, 'Dried sprats').click()
  await tap(page, '50 g')
  await pay(page).click()
  await expect(page.getByRole('dialog')).toContainText('Rounded to the nearest rupee')
  await tap(page, 'Exact')
  await expect(side(page)).toContainText('saved')
  const s = await store(page)
  expect(s.items.map(i => [i.qty_milli, i.gross_cents]).sort((a, b) => a[0] - b[0])).toEqual([[339, 10001], [375, 11063], [1250, 36875], [50000, 9000]])
  expect(s.sales[0]).toMatchObject({ gross_cents: 66939, rounding_cents: -39, total_cents: 66900 })
})

test('sells offline after a reload with no network, and keeps every bill', async ({ page, context }) => {
  await page.evaluate(() => navigator.serviceWorker.ready)
  await expect.poll(() => page.evaluate(async () => (await caches.keys()).length)).toBeGreaterThan(0)
  await item(page, 'Bread').click()
  await context.setOffline(true)
  await page.reload()
  await expect(page.getByText('Offline. You can keep selling.')).toBeVisible()
  await expect(side(page)).toContainText('Rs. 130.00') // the open bill survived
  await pay(page).click()
  await tap(page, 'Exact')
  await expect(side(page)).toContainText('Bill A-000001 saved')
  await item(page, 'Egg').click()
  await pay(page).click()
  await tap(page, 'Exact')
  await expect(side(page)).toContainText('Bill A-000002 saved')
  await context.setOffline(false)
  await page.reload()
  await expect(page.getByText('2 bills on this device')).toBeVisible()
  expect((await store(page)).outbox).toHaveLength(2)
})

test('barcode scanner adds items, and can never confirm a payment', async ({ page }) => {
  await scan(page, '2000000000060')
  await scan(page, '2000000000060')
  await expect(side(page)).toContainText('2 × 480.00')
  await page.keyboard.press('F2')
  await scan(page, '2000000000053')
  await expect(side(page)).toContainText('Milk powder 1 kg')
  await expect(page.getByLabel('Search or scan')).toHaveValue('')
  await scan(page, '9999999999999')
  await expect(page.getByRole('alert')).toContainText('No product has barcode 9999999999999')
  await page.keyboard.press('F9')
  await scan(page, '2000000000060')
  await expect(page.getByRole('alert')).toContainText('Not added')
  await expect(page.getByRole('dialog')).toBeVisible()
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Take Rs. 3,610.00' })).toBeVisible()
  expect((await store(page)).sales).toHaveLength(0)
})

test('hold, serve someone else, and come back', async ({ page }) => {
  await item(page, 'Bread').click()
  await page.keyboard.press('F4')
  await expect(page.getByRole('button', { name: '1 held' })).toBeVisible()
  await item(page, 'Egg').click()
  await page.getByRole('button', { name: '1 held' }).click()
  await tap(page, 'Open') // the egg bill is parked in its place
  await expect(side(page)).toContainText('Rs. 130.00')
  expect((await store(page)).held).toHaveLength(1)
  await page.reload()
  await page.getByRole('button', { name: '1 held' }).click()
  await tap(page, 'Discard')
  await tap(page, 'Undo')
  await expect.poll(async () => (await store(page)).held.length).toBe(1)
})

test('discounts stop at the cashier limit', async ({ page }) => {
  await item(page, 'Ceylon tea').click()
  await page.keyboard.press('F6')
  await keys(page, '11')
  await expect(page.getByRole('dialog')).toContainText('over the 10% limit')
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Add discount' })).toBeDisabled()
  await tap(page, '5%')
  await expect(side(page)).toContainText('Rs. 456.00')
  await side(page).getByRole('button', { name: /^Change Ceylon tea/ }).click()
  await tap(page, 'Discount')
  await tap(page, '10%')
  await expect(side(page)).toContainText('Rs. 432.00') // 10% in all, not 15%
})

test('keyboard only: search, quantity, pay', async ({ page }) => {
  await page.keyboard.press('F2')
  await page.keyboard.type('dhal', { delay: 80 })
  await page.keyboard.press('Enter')
  await page.keyboard.type('500', { delay: 80 })
  await page.keyboard.press('Enter')
  await expect(side(page)).toContainText('147.50')
  await page.keyboard.press('F9')
  await page.keyboard.type('200', { delay: 80 })
  await page.keyboard.press('Enter')
  await expect(side(page)).toContainText('Rs. 52.00') // 147.50 rounds to 148 in cash
})

test('undo brings back a removed item and a cleared bill', async ({ page }) => {
  await item(page, 'Bread').click()
  await side(page).getByRole('button', { name: 'Remove: Bread' }).click()
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(side(page)).toContainText('Rs. 130.00')
  await side(page).getByRole('button', { name: 'Clear bill' }).click()
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(side(page)).toContainText('Rs. 130.00')
})

test('a double tap on Exact saves one bill', async ({ page }) => {
  await item(page, 'Bread').click()
  await pay(page).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Exact' }).evaluate((b: HTMLButtonElement) => { b.click(); b.click() })
  await expect(side(page)).toContainText('saved')
  expect((await store(page)).sales).toHaveLength(1)
})

test('if the device cannot save, the bill stays open and says so', async ({ page }) => {
  await item(page, 'Bread').click()
  await pay(page).click()
  await page.evaluate(() => {
    const add = IDBObjectStore.prototype.add
    IDBObjectStore.prototype.add = function (...a: [any]) { if (this.name === 'outbox') { IDBObjectStore.prototype.add = add; throw new DOMException('full', 'QuotaExceededError') } return add.apply(this, a) }
  })
  await tap(page, 'Exact')
  await expect(page.getByRole('alert')).toContainText('This bill is not saved')
  expect((await store(page)).sales).toHaveLength(0)
  await tap(page, 'Exact')
  await expect(side(page)).toContainText('Bill A-000001 saved')
  expect((await store(page)).sales).toHaveLength(1)
})

for (const [lang, name] of [['en', 'English'], ['si', 'Sinhala'], ['ta', 'Tamil']] as const)
  for (const size of [{ width: 360, height: 640 }, { width: 768, height: 1024 }, { width: 1366, height: 768 }])
    test(`${name} fits ${size.width}x${size.height}: nothing cut off, all targets 48px`, async ({ page }) => {
      await page.setViewportSize(size)
      // A big bill: 9,999 eggs, Rs. 379,962.00
      await page.evaluate(async l => {
        localStorage.setItem('pos.lang', l)
        const db = await new Promise<IDBDatabase>(ok => { const r = indexedDB.open('corner-shop-pos'); r.onsuccess = () => ok(r.result) })
        const line = { id: 'x', variantId: '00000000-0000-4000-9000-000000000008', qtyMilli: 9_999_000, priceCents: 3800, priceQtyMilli: 1000, discount: null }
        const tx = db.transaction('meta', 'readwrite')
        tx.objectStore('meta').put({ key: 'cart', value: { lines: [line], discount: null } })
        await new Promise(ok => (tx.oncomplete = ok))
        db.close()
      }, lang)
      await page.reload()
      await expect(page.locator('.pay:visible')).toBeEnabled()
      const check = async (where: string) => {
        const bad = await page.evaluate(() => {
          const out: string[] = []
          if (document.documentElement.scrollWidth > innerWidth) out.push('page scrolls sideways')
          const top = [...document.querySelectorAll('dialog[open]')].pop() ?? document
          for (const b of top.querySelectorAll<HTMLElement>('button')) {
            const r = b.getBoundingClientRect()
            if (!r.width) continue
            const label = b.ariaLabel ?? b.textContent
            if (r.height < 47.5 || r.width < 47.5) out.push(`${label}: ${r.width.toFixed()}x${r.height.toFixed()}`)
            if (b.scrollWidth > b.clientWidth + 1) out.push(`${label}: text wider than its button`)
          }
          for (const n of top.querySelectorAll<HTMLElement>('.num-display')) {
            const box = n.closest('.bill, .entry, .till-bar, .sheet-body')!.getBoundingClientRect(), r = n.getBoundingClientRect()
            if (r.width && (r.left < box.left || r.right > box.right)) out.push(`${n.textContent} spills out`)
          }
          return out
        })
        expect(bad, where).toEqual([])
      }
      await check('counter')
      await expect(page.locator('.pay:visible')).toBeInViewport({ ratio: 1 })
      await page.locator('.pay:visible').click()
      await check('payment')
      await expect(page.locator('dialog .btn-main')).toBeInViewport({ ratio: 1 })
      await page.locator('dialog [aria-pressed]').nth(1).click()
      await check('card')
      await page.keyboard.press('Escape')
      if (size.width < 720) {
        await page.locator('.till-bar button').first().click()
        await check('bill')
        await page.keyboard.press('Escape')
      }
      await page.locator('.item').nth(0).click()
      await check('weight')
      await expect(page.locator('dialog .btn-main')).toBeInViewport({ ratio: 1 })
      await page.keyboard.press('Escape')
      await page.keyboard.press('F6')
      await check('discount')
    })

test('a broken camera explains what to do instead', async ({ page }) => {
  await page.getByRole('button', { name: 'Scan with camera' }).click()
  await expect(page.getByRole('dialog')).toContainText(/No camera found|The camera is blocked/)
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Try again' })).toBeVisible()
})
