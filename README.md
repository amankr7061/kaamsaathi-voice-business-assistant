# KaamSaathi — बोलो, और हिसाब लिखो

![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-22+-339933?logo=node.js&logoColor=white)
![Express](https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-better--sqlite3-003B57?logo=sqlite&logoColor=white)
![Tests](https://img.shields.io/badge/tests-11%20passing-2E7D5B)
![CI](https://github.com/amankr7061/kaamsaathi-voice-business-assistant/actions/workflows/ci.yml/badge.svg)

A mobile-first, voice-first business assistant for small Indian shops (kirana stores,
tailors, chemists, repair shops). Instead of tapping through accounting forms, the
shopkeeper speaks a normal sentence in Hindi, Hinglish or English:

> "Aaj Ramesh ne 500 rupaye ka samaan udhaar liya"
> "Ramesh ne 200 de diye"
> "Doodh ke 10 packet stock mein add karo"

KaamSaathi turns that into a structured transaction, shows a **preview**, and only
saves after the shopkeeper taps **Confirm**.

This repository is a working prototype built from
[`docs/KaamSaathi_Prototype_Blueprint.pdf`](docs/KaamSaathi_Prototype_Blueprint.pdf).

**New here? Read these two pages:**
- **[How it works](docs/HOW_IT_WORKS.md)** — the request flow, each technology in plain
  words, the data model and the business rules.
- **[File guide](docs/FILE_GUIDE.md)** — every file in the repo, what it does, and what
  kind of code it is.

## Screenshots

| Home | Khata |
| --- | --- |
| ![Home](docs/screenshots/home.jpeg) | ![Khata](docs/screenshots/khata.jpeg) |

| Stock | Voice input |
| --- | --- |
| ![Stock](docs/screenshots/stock.jpeg) | ![Voice input](docs/screenshots/voice.jpeg) |

---

## The problem

A kirana owner already knows the answer to "what happened today?" — they just do not
have a free hand or the patience for a 12-field form. Existing apps are built for
people who type English and understand "ledger", "reconciliation" and "SKU". The
result is a paper notebook, a missed udhaar entry, and stock that silently runs out.

KaamSaathi starts from the sentence the shopkeeper already says out loud.

## What works today

| Area | Behaviour |
| --- | --- |
| **Voice input** | Web Speech API (`hi-IN` / `en-IN`), live transcript, typed fallback everywhere |
| **Intent parsing** | Deterministic Hinglish parser for credit sale, payment, sale, expense, stock in/out, balance query, sales query, reminders |
| **Confirmation** | Every write shows an editable preview before saving; nothing is saved silently |
| **Spoken answers** | Balance and sales totals are read back with `speechSynthesis` |
| **Home** | Today / 7-day / 30-day sales, expenses, estimated profit, pending udhaar, trend chart, low stock, reminders, recent activity |
| **Khata** | Customer list with balances, full ledger per customer, credit sale and payment entry |
| **Stock** | Products with selling/cost price, low-stock thresholds, movement-based stock changes |
| **History** | Filterable transaction list, date range, reversal instead of deletion |
| **Data safety** | Money stored as integer paise, credit sale + ledger entry in one DB transaction, server-side validation, reversals create a new entry |

## What's inside, and what kind of code it is

| Part | Technology | Type of code | What it is doing |
| --- | --- | --- | --- |
| **Client** | React 19 + Vite 8 | JSX + JavaScript (ES modules) | Draws the screens, holds UI state, captures speech, calls the API |
| **Styling** | Plain CSS | CSS | One stylesheet with design tokens — no Tailwind, no UI kit |
| **Charts** | Recharts | JSX | The sales-vs-expense bar chart on Home |
| **Server** | Node.js + Express 5 | JavaScript (ES modules) | Validates requests, applies accounting rules, returns JSON |
| **Database** | SQLite via `better-sqlite3` | SQL inside JavaScript | Eight tables: customers, products, transactions, items, ledger, stock movements, reminders, settings |
| **Voice** | Web Speech API + Speech Synthesis | JavaScript (browser API) | Speech to text, and spoken answers back |
| **Tests** | `node --test` | JavaScript | 11 end-to-end API tests against a temporary database |
| **CI / deploy** | GitHub Actions, Render | YAML | Run tests + build on every push; one-service deployment |

Roughly **4,000 lines of JavaScript/JSX** and **1,100 lines of CSS**, in 59 files.

### Where to start reading

1. `server/src/db.js` — the data model (this explains most of the app)
2. `server/src/services/ledger.js` — the credit-sale rule, written atomically
3. `server/src/routes/ledger.js` — how HTTP reaches that rule
4. `client/src/services/api.js` — how the browser calls the API
5. `client/src/utils/intentParser.js` — how a spoken sentence becomes structured data
6. `client/src/components/VoiceSheet.jsx` — preview → confirm → save

Palette: `#38205F` (deep purple), `#FFF8EE` (cream), `#E58A3A` (action orange).

## Quick start

Requirements: **Node.js 22.12+** (developed on Node 24), npm.

```bash
git clone https://github.com/amankr7061/kaamsaathi-voice-business-assistant.git
cd kaamsaathi-voice-business-assistant
npm run install:all
npm run dev
```

- App: <http://localhost:5173>
- API: <http://localhost:4000/api/health>

The API creates `server/data/kaamsaathi.db` on first run and seeds a **fictional**
demo shop, *Sharma Kirana Store* — four customers, six products, a few sales,
expenses, credit entries and reminders. Nothing in the seed is real customer data.

Reset to a fresh demo at any time:

```bash
# stop the server first
rm -rf server/data        # Windows: Remove-Item -Recurse server\data
npm run dev
```

### Other scripts

```bash
npm run dev:server    # API only
npm run dev:client    # Vite only
npm test              # API test suite
npm run build         # production client build
npm run check         # tests + build (what CI runs)
```

## Project layout

```
kaamsaathi/
├── client/                 React app (Vite)
│   └── src/
│       ├── components/     VoiceSheet, BottomNav, Modal, TrendChart, rows, icons
│       ├── pages/          Home, Khata, Stock, History
│       ├── services/       api.js, speech.js
│       ├── hooks/          useApi.js
│       ├── utils/          intentParser.js, money.js, date.js
│       └── styles.css      design tokens + mobile-first layout
├── server/                 Express API
│   ├── src/
│   │   ├── routes/         dashboard, customers, ledger, products, transactions, reminders
│   │   ├── services/       accounting + stock logic
│   │   ├── lib/            HttpError, validation helpers
│   │   ├── db.js           schema, WAL, foreign keys, indexes
│   │   ├── seed.js         fictional demo data
│   │   └── app.js          middleware, static hosting, error handling
│   └── test/api.test.js    11 API contract tests
├── docs/
│   ├── HOW_IT_WORKS.md     plain-language architecture and rules
│   ├── FILE_GUIDE.md       every file explained
│   ├── screenshots/
│   └── KaamSaathi_Prototype_Blueprint.pdf
├── render.yaml             one-click deploy blueprint
└── .github/workflows/      CI: tests + build
```

## API

All money fields are integers in **paise** (`*Paise`). Errors use a consistent shape:

```json
{ "error": { "code": "validation_error", "message": "…", "fields": { "amountPaise": "…" } } }
```

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Liveness check |
| `GET` | `/api/dashboard?range=today\|7d\|30d` | Summary cards, trend, dues, low stock, reminders, recent |
| `GET` | `/api/customers?q=` | Customers with balances |
| `POST` | `/api/customers` | Create customer |
| `GET` | `/api/customers/:id/ledger` | Customer ledger + balance |
| `POST` | `/api/ledger/credit-sale` | Credit sale (atomic with ledger entry) |
| `POST` | `/api/ledger/payment` | Payment received (rejects overpayment) |
| `GET` | `/api/products?q=&lowStock=true` | Products with stock |
| `POST` | `/api/products` | Create product |
| `PATCH` | `/api/products/:id` | Update product |
| `GET` | `/api/products/:id/movements` | Stock movement history |
| `POST` | `/api/stock-movements` | Adjust stock by a non-zero delta |
| `POST` | `/api/transactions/sales` | Record a sale (with optional items) |
| `POST` | `/api/transactions/expenses` | Record an expense |
| `GET` | `/api/transactions?from=&to=&type=` | Filterable history |
| `POST` | `/api/transactions/:id/reverse` | Reverse an entry (never deletes) |
| `GET` | `/api/reminders?includeCompleted=true` | Reminders |
| `POST` | `/api/reminders` | Create reminder |
| `PATCH` | `/api/reminders/:id` | Complete / edit reminder |
| `DELETE` | `/api/reminders/:id` | Delete reminder |

## Design decisions worth knowing

- **Preview before write.** Speech recognition is imperfect, so the parser only
  proposes a transaction. The user edits and confirms. Ambiguous input is shown as
  ambiguous rather than guessed.
- **Server-side validation.** The client can be bypassed; amounts, quantities and
  ownership are validated in the API.
- **Movements, not mutable stock.** Every stock change is a row in
  `stock_movements`; `products.stock_qty` is a derived cache updated in the same
  transaction.
- **Reversals, not deletes.** History stays auditable. A reversal is a new
  transaction that offsets the original.
- **Integer paise.** No floating-point money anywhere in storage or transport.

## Honest limitations

This is a prototype, not a shipped product.

- **Speech recognition is browser-dependent.** Chrome/Edge on desktop and Android
  work; iOS Safari support is inconsistent; Firefox generally does not support
  `SpeechRecognition`. Typed input always works.
- **Hindi speech accuracy varies** with accent, background noise and code-switching.
  The parser handles common Hinglish phrasing, not arbitrary natural language.
- **Intent parsing is rule-based, not an LLM.** It is predictable and offline, but it
  only understands the patterns listed in `client/src/utils/intentParser.js`.
- **Single shop, single user, no authentication.** There is no login, no multi-device
  sync and no per-user permission model.
- **SQLite on local disk.** Fine for one shop on one machine; not a hosted
  multi-tenant backend.
- **No WhatsApp/SMS reminders or real payments.** Reminders are in-app only.
- **The dashboard "profit" is an estimate** — sale − recorded expenses − item cost
  where a cost price exists. It is not an accounting-grade P&L.
- **Demo data is fictional** and seeded only when the database is empty.

## If this went to production

1. Move SQLite to Postgres and add shop/user scoping on every query.
2. Add authentication (phone OTP) and role-based access for shop staff.
3. Replace the rule parser with a speech model + LLM intent layer that returns a
   schema, keeping the same preview/confirm contract.
4. Add offline-first writes (IndexedDB queue) because shop connectivity is unreliable.
5. Add WhatsApp reminders and a daily summary voice note.
6. Encrypt the database at rest and define a data-retention policy for customer
   ledgers.

## Deploying

The API and the built client run as **one service**: Express serves `client/dist`
and the `/api` routes from the same origin, so there is no CORS setup to do.

```bash
npm run deploy:build   # installs everything + builds the client
npm start              # http://localhost:4000 serves the whole app
```

### Render (free tier)

1. Push this repo to GitHub.
2. In the Render dashboard: **New +** → **Blueprint** → pick the repo → **Apply**.
   `render.yaml` already defines the build command, start command and health check.
3. Wait for the first deploy, then open the `onrender.com` URL.

Free-tier caveats, stated plainly:

- The service **sleeps after ~15 minutes of inactivity**; the next request takes
  ~30 seconds to wake it.
- The filesystem is **ephemeral**, so the SQLite database resets on every deploy or
  restart. The app re-seeds the fictional demo shop automatically, which is fine for
  a demo but means real shop data would be lost.
- For persistent data, either attach a paid Render disk and point `DB_PATH` at it, or
  move to Postgres. That is the first production step listed above.

Any Node host that runs a long-lived process and gives a writable directory works the
same way (Railway, Fly.io, a VPS with `npm start`). Static-only hosts such as GitHub
Pages cannot run the API.

## License

Prototype code for demonstration. The blueprint PDF in `docs/` remains the property
of its author.
