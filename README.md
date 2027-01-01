# Corner shop POS

A point of sale web app for small shops in Sri Lanka. It installs from the browser, works offline, and speaks English, Sinhala and Tamil.

**Status:** selling, receipts, products and stock work, with 20 sample products in a practice shop. Bills are saved on the device only. Accounts, syncing and the other screens come next, one at a time. Printing has been tested against simulated printers, not yet a real one.

## Run it

Needs Node 22.12 or newer, or Node 24.

| Command | What it does |
| --- | --- |
| `npm install` | Installs everything |
| `npm run dev` | Starts the app for development |
| `npm run build` | Builds the app into `dist/` |
| `npm test` | Money, bill, payment and storage tests |
| `npm run test:e2e` | Real browser tests against `dist/`, so build first |
| `npm run test:db` | Schema and role tests on a throwaway local Postgres |
| `npm run test:contrast` | Checks the colours against WCAG AA |

## Deploy to Vercel

1. In Vercel, choose **Add New**, then **Project**, and import this repository.
2. Change nothing: `vercel.json` has the settings. No environment variables are needed yet.
3. Press **Deploy**. Vercel then builds every push. The production site comes from the `main` branch.

Open the HTTPS address in Chrome and choose **Install app**. Each device keeps its own bills until syncing is built.

## Receipts

A receipt is drawn once as a picture, so Sinhala and Tamil print correctly on printers that have no such letters. Set it up under the globe button, then Receipt and printer.

| Way to print | Use it for |
| --- | --- |
| Print window | Any printer installed on the device. The choice for Windows. To skip the window, start Chrome with `--kiosk-printing` |
| USB | Chrome on Android, straight to the printer. Windows keeps USB printers for its own driver |
| Bluetooth | Chrome on Android, where the browser offers it. Pair the printer in the device's settings first |

Opening a cash drawer needs USB or Bluetooth, and the drawer plugged into the printer. WhatsApp opens with the bill written, and a person presses send.

## Products

Open the menu, then Products. Scan a barcode there to open that product, or to start a new one with it.

- Each product has one or more sizes, each with its own price, cost and barcodes.
- **Spreadsheet** imports and exports CSV. The headings are `name, name_si, name_ta, category, unit, size, price, cost, barcode`; only `price`, and `name` or `barcode`, are required. An empty cell keeps what is already there. Units are `pcs`, `kg`, `100g`, `l` or `100ml`. You see every change before it is saved.
- Products are taken off sale, never deleted, so old bills stay correct. Price and cost changes are kept in the `audit` table.
- Until accounts exist, anyone using the device can open this screen and see costs.

## Stock

Open the menu, then Stock.

- Count each product once. Until then it shows "Not counted" and gives no warnings. Every sale after that takes it off.
- **Goods in** adds a delivery. Scan the same item again for one more. A new cost replaces the old one.
- **Count** sets what is really there. **Take out** is for goods that leave unsold, and needs a reason.
- A product is low at the level set on it, or when it runs out. Stock never stops a sale, because the customer is holding the goods.
- Every change is kept in `stock_movements` and is never edited. `stock_levels` holds the running total.
- In a CSV, `stock` sets the first count only. It never overwrites a product already being counted.

## Where things are

- `src/lib/money.ts`, `cart.ts`, `payment.ts`: all bill maths, in whole cents and thousandths
- `src/lib/sales.ts`: saves a finished bill in one all-or-nothing step
- `src/lib/receipt.ts`: what a receipt says. `drawReceipt.ts` draws it, `escpos.ts` and `printer.ts` send it
- `src/lib/stock.ts`, `src/stock/`: stock rules and the Stock screens
- `src/lib/products.ts`, `csv.ts`, `photo.ts`: saving products, spreadsheets and photos
- `src/products/`: the Products screens
- `src/sell/`: the Sell screen, receipt and printer screens
- `src/lib/i18n.ts`: every word on screen, in three languages
- `src/styles/tokens.css`: colours, type, spacing and motion
- `supabase/migrations/`: the database
- `docs/blueprint/`: the approved sitemap, schema and design

## Rules to keep

- Money is integer cents and quantity is integer thousandths. Never floats.
- A completed bill is never edited or deleted. Corrections are new records.
- Tailwind stays on version 3 while shops still use Windows 7 or 8, whose last Chrome is 109.
