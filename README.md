# Corner shop POS

A point of sale web app for small shops in Sri Lanka. It installs from the browser, works offline, and speaks English, Sinhala and Tamil.

**Status:** the Sell screen works, with 20 sample products in a practice shop. Bills are saved on the device only. Accounts, syncing, printing and the other screens come next, one at a time.

## Run it

Needs Node 22.

| Command | What it does |
| --- | --- |
| `npm install` | Installs everything |
| `npm run dev` | Starts the app for development |
| `npm run build` | Builds the app into `dist/` |
| `npm test` | Money, bill, payment and storage tests |
| `npm run test:e2e` | Real browser tests against `dist/`, so build first |
| `npm run test:db` | Schema and role tests on a throwaway local Postgres |
| `npm run test:contrast` | Checks the colours against WCAG AA |

## Where things are

- `src/lib/money.ts`, `cart.ts`, `payment.ts`: all bill maths, in whole cents and thousandths
- `src/lib/sales.ts`: saves a finished bill in one all-or-nothing step
- `src/sell/`: the Sell screen
- `src/lib/i18n.ts`: every word on screen, in three languages
- `src/styles/tokens.css`: colours, type, spacing and motion
- `supabase/migrations/`: the database
- `docs/blueprint/`: the approved sitemap, schema and design

## Rules to keep

- Money is integer cents and quantity is integer thousandths. Never floats.
- A completed bill is never edited or deleted. Corrections are new records.
- Tailwind stays on version 3 while shops still use Windows 7 or 8, whose last Chrome is 109.
