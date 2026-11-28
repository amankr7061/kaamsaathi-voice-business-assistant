# How KaamSaathi works

This document explains the project in plain language: what each technology is doing,
what happens when a shopkeeper speaks, how the data is stored, and where to look in
the code. No prior experience with React or Express is assumed.

- **Just want to run it?** See the [README](../README.md#quick-start).
- **Want a file-by-file map?** See [FILE_GUIDE.md](FILE_GUIDE.md).

---

## 1. The 30-second version

KaamSaathi is two programs that talk to each other:

1. **The client** — what you see in the browser. Built with **React**. It draws the
   screens, captures speech, and sends HTTP requests.
2. **The server** — a program running on a computer. Built with **Express**. It checks
   the request, does the maths, and saves data in a **SQLite** database file.

The browser never touches the database. It only asks the server, and the server
decides whether the request is valid.

```
Phone / browser                         Computer running the server
┌───────────────────┐   HTTP + JSON    ┌──────────────────────────────┐
│  React app        │ ───────────────► │  Express API                 │
│  (client/dist)    │                  │  routes → services → SQL     │
│                   │ ◄─────────────── │                              │
└───────────────────┘                  │  SQLite file (kaamsaathi.db) │
                                       └──────────────────────────────┘
```

In production **one Express process serves both**: it sends the built React files for
normal page visits and answers `/api/...` for data. That is why the deployed app is a
single URL.

---

## 2. The technologies, in plain words

| Technology | What it actually is | Why it is used here | Where |
| --- | --- | --- | --- |
| **JavaScript (ES modules)** | The programming language of the browser and of Node.js. `import`/`export` syntax. | One language for client and server, so the same ideas apply on both sides. | Every `.js` file |
| **JSX** | JavaScript with HTML-like tags inside it. It compiles to function calls that build UI. | Lets a screen be described as markup next to its logic. | `client/src/**/*.jsx` |
| **React 19** | A UI library. You describe what the screen should look like for the current data, and React updates the page when data changes. | The dashboard, lists and modals all re-render from state; no manual DOM editing. | `client/src/App.jsx`, `pages/`, `components/` |
| **Vite** | A build tool and dev server. It compiles JSX, bundles files, and hot-reloads while you code. | Fast local development and an optimised `dist/` folder for production. | `client/vite.config.js` |
| **Recharts** | A charting library built on React. | The sales-vs-expense bar chart on Home. | `client/src/components/TrendChart.jsx` |
| **Web Speech API** | A browser feature (`SpeechRecognition`) that turns microphone audio into text. | Voice input, with no paid speech service. | `client/src/services/speech.js` |
| **Speech Synthesis API** | A browser feature that reads text aloud. | KaamSaathi speaks the balance and totals back. | `client/src/services/speech.js` |
| **CSS (plain)** | Styling. No Tailwind, no component library. | Full control over the mobile layout and the exact palette. | `client/src/styles.css` |
| **Node.js** | Runs JavaScript outside the browser. | Hosts the API. | `server/src/` |
| **Express 5** | A small web framework for Node: maps URL + method to a function. | Routes such as `POST /api/ledger/credit-sale`. | `server/src/routes/` |
| **SQLite** | A database that lives in a single file. No separate database server. | Zero setup for a single shop; the whole DB is one file you can copy. | `server/src/db.js` |
| **better-sqlite3** | A Node library that talks to SQLite synchronously and fast. | Simple, predictable transactions. | `server/src/db.js`, `services/` |
| **SQL** | The language for reading/writing tables. | Schema and every query. | `server/src/db.js`, `services/*.js` |
| **JSON** | A text format for data, e.g. `{"amountPaise": 50000}`. | Every API request and response. | `client/src/services/api.js`, routes |
| **YAML** | A configuration format (indentation instead of braces). | GitHub Actions CI and the Render deploy blueprint. | `.github/workflows/ci.yml`, `render.yaml` |
| **Markdown** | Plain text with light formatting. | This file, the README, the PDF is separate. | `README.md`, `docs/` |

### Roughly how much code is which

| Kind | Files | Notes |
| --- | --- | --- |
| JavaScript + JSX | 42 | ~4,000 lines across client and server |
| CSS | 1 | ~1,100 lines, design tokens at the top |
| SQL | inside `db.js` and services | schema + queries, not separate `.sql` files |
| JSON | 6 | `package.json` files and lockfiles |
| YAML | 2 | CI + deploy |
| Markdown | 3+ | docs |

---

## 3. One sentence, end to end

The sentence: **"Aaj Ramesh ne 500 rupaye ka samaan udhaar liya."**

| Step | What happens | File |
| --- | --- | --- |
| 1 | The shopkeeper taps **Bol**. The browser asks for microphone access. | `components/VoiceSheet.jsx` |
| 2 | `SpeechRecognition` listens in `hi-IN` and streams partial text into the textarea. | `services/speech.js` |
| 3 | On the final result, the text is normalised (lowercase, punctuation stripped) and split into words. | `utils/intentParser.js` |
| 4 | Rules match `udhaar` → intent is `credit_sale`. The amount `500` becomes **50000 paise**. | `utils/intentParser.js` |
| 5 | "Ramesh" is matched against known customer names → **Ramesh Kumar** (id 1). If two customers match equally, it refuses to guess and shows candidates. | `utils/intentParser.js` |
| 6 | The preview card shows *"Ramesh Kumar ko ₹250 udhaar"* with editable customer and amount fields. Nothing is saved yet. | `components/VoiceSheet.jsx` |
| 7 | **Confirm** calls `api.creditSale({ customerId, amountPaise, note })`. | `services/api.js` |
| 8 | `POST /api/ledger/credit-sale` reaches Express. | `routes/ledger.js` |
| 9 | The service validates the customer, the amount, and that it is a positive integer. | `services/ledger.js`, `lib/validate.js` |
| 10 | Inside **one SQLite transaction**, it inserts a `transactions` row and a `ledger_entries` row, then reads the new balance. If anything fails, both are rolled back. | `services/ledger.js`, `services/transaction-store.js` |
| 11 | JSON comes back: `{ balancePaise: 75000, ... }`. | `routes/ledger.js` |
| 12 | The client shows a toast, speaks the confirmation, and bumps `refreshKey` so the Home screen reloads its data. | `App.jsx`, `components/VoiceSheet.jsx` |

**Why the preview step exists:** speech recognition is not perfect. The parser only
*proposes* a transaction; the human confirms it. That single design choice is what
makes a voice-first accounting app trustworthy.

---

## 4. The client (React)

### Navigation without a router

There is no URL router. `App.jsx` holds `view` in state (`home`, `khata`, `stock`,
`history`) and renders the matching page. This keeps the deployed app simple: every
path is served the same `index.html`.

### Data loading

`hooks/useApi.js` is a tiny wrapper: give it a function that returns a promise, and it
gives you `{ data, loading, error, reload }`. Every screen uses it, so loading
skeletons and retry buttons behave the same everywhere.

A `refreshKey` counter is passed down from `App.jsx`. When something is saved,
`refreshKey` increments and every screen's `useApi` re-runs. That is the whole
"real-time" story — no websockets, no cache library.

### The voice sheet

`components/VoiceSheet.jsx` is the heart of the product. It:

- loads customers and products so names can be matched,
- toggles the microphone and shows the live transcript,
- parses the sentence and renders an **editable preview**,
- asks a follow-up question when the sentence is ambiguous,
- calls the right API endpoint only after **Confirm**,
- speaks the result with `speechSynthesis`.

If the browser has no speech support, the same textarea accepts typed input, so the
app degrades instead of breaking.

### Money and dates

- `utils/money.js` — formats paise as `₹1,250.50` with `Intl.NumberFormat('en-IN')`,
  and converts typed rupees to integer paise.
- `utils/date.js` — local-date helpers, `Aaj` / `Kal` labels, and the values used by
  `<input type="date">`.

---

## 5. The intent parser

`client/src/utils/intentParser.js` is deliberately **rule-based, not AI**. It is
predictable, works offline, and cannot invent a transaction.

What it does, in order:

1. **Normalise** — lowercase, strip `₹` and punctuation, collapse spaces.
2. **Find an amount** — digits first (`500`, `1,200`, `250.50`), otherwise Hindi
   number words (`ek`, `do`, `dedh`, `dhai`, `sau`, `hazaar`, `lakh`).
3. **Find a quantity** — `10 packet`, `2 kg`, `ek dozen`.
4. **Match names** — every token of a known customer/product name is compared to the
   words in the sentence. Equal-best matches are returned as *candidates* rather than
   silently choosing one.
5. **Pick an intent** using ordered rules:

| Intent | Trigger words (examples) |
| --- | --- |
| `help` | help, madad, examples |
| `balance_query` | "kitna … baaki", balance, due |
| `sales_query` | "total … sale", bikri |
| `reminder_create` | yaad, remind |
| `stock_in` | stock/maal + add, daal, badha, aaya |
| `stock_out` | stock + nikal, kam, khatam |
| `payment_received` | "de diye", paid, payment, jama, mila |
| `credit_sale` | udhaar, udhar, credit, khata |
| `expense` | kharch, bijli, kiraya, transport, petrol, salary |
| `sale` | sale, bikri, becha, bik gaya |

6. **Report what is missing** — a credit sale without a customer or amount comes back
   with `missing: ['customer', 'amount']`, and the UI asks for exactly those fields.

If a sentence contains an amount and a customer name but no clear verb, the result is
`ambiguous`, and the sheet offers three buttons: *Naya udhaar*, *Payment mila*,
*Kharcha*. It never guesses between them.

**Limitation, stated honestly:** this understands the phrasings above, not arbitrary
natural language. Swapping in an LLM later does not change the contract — it still has
to return the same structured preview for the human to confirm.

---

## 6. The server (Express)

### Layers

```
routes/      thin HTTP layer: read the body, call a service, send JSON
services/    business rules and SQL
lib/         shared helpers: HttpError, validation
db.js        schema, connection, WAL, foreign keys
```

Routes never contain accounting logic; services never touch `req`/`res`. That split is
why the rules are testable without a browser.

### Errors

Every failure returns the same shape, so the client can show one consistent message:

```json
{ "error": { "code": "validation_error", "message": "…", "fields": { "amountPaise": "…" } } }
```

`lib/http.js` defines `HttpError`; the error middleware at the bottom of `app.js`
converts it to that JSON. Unexpected errors become a generic 500 and are logged, so
internal details never leak to the browser.

---

## 7. The database

One SQLite file (`server/data/kaamsaathi.db` locally). Eight tables:

```
customers ──1:N──► ledger_entries ◄──N:1── transactions
   │                                          │
   │                                          ├──1:N──► transaction_items ──N:1──► products
   │                                          │                                        │
   └──────────── transactions.customer_id ────┘                     stock_movements ◄──┘

reminders   (standalone)
settings    (key/value, e.g. shop_name)
```

| Table | Holds | Why it exists |
| --- | --- | --- |
| `customers` | name, phone, timestamps | Who owes money |
| `products` | name, unit, selling/cost price, `stock_qty`, low-stock threshold | What is sold |
| `transactions` | one row per sale, expense, credit, payment or reversal | The money timeline |
| `transaction_items` | line items of a sale (product, quantity, price at that moment) | Stock and cost of goods |
| `ledger_entries` | credit/payment against a customer | The khata balance |
| `stock_movements` | every stock change (+/-) with a reason | Audit trail for stock |
| `reminders` | title, due date, completed time | Follow-ups |
| `settings` | shop name, seed marker | Small config |

### Rules the schema and code enforce

- **Money is an integer number of paise.** `₹1,250.50` is `125050`. There is no float
  arithmetic on money anywhere.
- **Amounts must be positive** — enforced by `CHECK` constraints *and* validated in
  `lib/validate.js`.
- **A credit sale is atomic.** The `transactions` row and the `ledger_entries` row are
  written in one `db.transaction(...)`, so a half-recorded udhaar cannot exist.
- **Stock is never edited directly.** Every change is a `stock_movements` row;
  `products.stock_qty` is updated in the same transaction as a cache.
- **Nothing is deleted.** A mistake is reversed: the original row becomes
  `status = 'reversed'`, a new `reversal` transaction offsets it, and stock or balance
  is restored. History stays readable.
- **Payments cannot exceed the balance** — overpayment returns HTTP 422 with a clear
  message.

### Foreign keys and speed

`PRAGMA foreign_keys = ON` makes SQLite reject rows that point at missing customers or
products. `PRAGMA journal_mode = WAL` lets reads continue while a write happens. The
indexes at the bottom of `db.js` cover the queries the dashboard actually runs.

---

## 8. What the dashboard does

`GET /api/dashboard?range=today|7d|30d` returns everything Home needs in one call:

- `salesPaise`, `expensesPaise`, `cogsPaise`, `profitPaise` for the range
- `pendingCreditPaise` — total udhaar across all customers
- `trend` — one row per day for the chart
- `dues` — customers with a balance
- `lowStock` — products at or below their threshold
- `reminders` — upcoming, pending
- `recent` — latest transactions

`profitPaise` is an **estimate**: sale − recorded expenses − cost of items sold, where
a cost price exists. It is not an accounting-grade P&L, and the UI says so.

---

## 9. Tests

`server/test/api.test.js` starts the real Express app against a temporary database and
makes real HTTP requests. Eleven tests cover the paths that would cost a shopkeeper
money if they broke: double-recording a credit sale, overpayment, wrong dashboard
totals, stock drift, invalid amounts, reversals, and 404s.

Run them with `npm test` (from the repo root). CI runs the same command on every push,
then builds the client.

---

## 10. Deployment

`render.yaml` describes a single Node web service:

- **build**: install root, server and client dependencies, then `vite build`
- **start**: `node server/src/index.js`
- **health check**: `/api/health`

Express serves `client/dist` and falls back to `index.html` for any non-API GET, so
deep links work and there is no second service to configure. The free tier has an
ephemeral disk, so the database resets on restart and re-seeds the demo shop. That is
fine for a demo and unacceptable for real shop data — see the README for the upgrade
path.

---

## 11. Where to start reading

If you want to understand the project in one sitting, read in this order:

1. `server/src/db.js` — the shape of the data (10 minutes, explains everything else)
2. `server/src/services/ledger.js` — the most important business rule
3. `server/src/routes/ledger.js` — how HTTP maps to that rule
4. `client/src/services/api.js` — how the browser calls it
5. `client/src/utils/intentParser.js` — how a sentence becomes structured data
6. `client/src/components/VoiceSheet.jsx` — how the preview and confirm flow works
7. `client/src/pages/Home.jsx` — how data becomes the dashboard

---

## 12. Shortcuts taken (on purpose)

This is a prototype, so some things are deliberately simple:

- **No authentication.** Anyone with the URL can read and write. Fine for a demo, not
  for real shops.
- **One shop per database.** `settings.shop_name` is global; there is no shop id on
  rows.
- **No migrations framework.** The schema uses `CREATE TABLE IF NOT EXISTS`; changing
  a column means writing a migration by hand.
- **No pagination.** Transaction history returns everything in the range.
- **Rule-based parsing.** No speech model, no LLM, no language detection.
- **No offline queue.** If the network drops, the write fails and the UI says so.
