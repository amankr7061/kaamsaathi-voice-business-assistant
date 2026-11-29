# KaamSaathi — Your Business Partner, Just a Conversation Away

KaamSaathi is a mobile-first, voice-first business assistant built for Indian kirana shopkeepers, street vendors, small retailers, and home-based entrepreneurs.

> **Prototype Notice:** This repository is a local/prototype build seeded with fictional demo records (*Sharma Kirana Store*). It is **not yet hardened for real production financial records** without authentication, per-shop data isolation, HTTPS, and automated off-machine backups.

---

## Key Features

- **Home Screen & Navigation:** Header with KaamSaathi handshake emblem, language selector (`Auto` + 7 languages), and Reminders bell; Today's Business & Stock strip; Voice Assistant Orb card with `Type`, `Mic`, and `Translate`; 6 Quick Actions (`Calculator`, `Sales Graph`, `Udhaar Khata`, `Stock Details`, `Quick Sale`, `Settings`); Sales Overview + Udhaar Summary cards; and `Home / Reports / Chat / Profile` navigation.
- **Auto Language Selector (7 Languages):** Automatically detects spoken or typed language among **Hindi, English, Bengali, Odia, Telugu, Tamil, and Marathi**, updating the active language pill with one-tap manual override.
- **Voice-First + Manual Fallback:** Web Speech API capture (permission requested only on mic tap) with an editable transcript, ambiguity clarification (never guesses customers or products), human-readable confirmation preview (`Edit` / `Confirm` / `Cancel`), and optional spoken confirmation.
- **Isolated Translation Workflow:** Dedicated speech/text translation tool with auto source detection, saved target language preference, editable output, copy, and TTS playback—completely isolated from financial or stock mutations.
- **Core Shop Accounting (Integer Paise):**
  - **Udhaar Khata:** Customer create/search, credit sales, partial/full repayments, explicit overpayment protection, running balance, and dated ledger.
  - **Inventory & Movements:** Products with selling/cost prices, low-stock thresholds, movement-ledger stock changes, and an explicit `kg`/`g` & `litre`/`ml` Price & Weight Calculator.
  - **Sales, Expenses & Reversals:** Filterable history with reversal corrections (never silent deletion) and double-tap deduplication.
- **Authentication & Database Isolation:** Salted `scrypt` password hashing, `HttpOnly` cookie sessions stored hashed in SQLite (`sessions`), and strict `shop_id` isolation across customers, products, transactions, stock movements, and reminders. Demo login: `9800000000` / `demo1234`, or create your own isolated shop account.
- **Zero-Secret Startup:** Starts and runs all core features without `GEMINI_API_KEY` or a `.env` file. When `GEMINI_API_KEY` is configured on the backend, `@google/genai` enhances command parsing and free-form translation.

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19, Vite 8, Recharts 3, plain CSS (`frontend/`) |
| Backend | Node.js 22+, Express 5, `dotenv`, `cors` (`backend/`) |
| Database | SQLite via `better-sqlite3` (WAL mode, integer paise, versioned migrations) |
| Optional AI | `@google/genai` on the backend only (`GEMINI_API_KEY`) |
| Containers | Root `Dockerfile` + `docker-compose.yml` exposing port `4050` |

---

## Quick Start (Local Development)

Requirements: **Node.js 22.12+** and npm.

```bash
npm run install:all
npm run dev
```

- Frontend (Vite dev server): `http://localhost:5175` (proxies `/api` to `http://localhost:4050`)
- Backend API + Health check: `http://localhost:4050/api/health`

Reset the fictional demo SQLite database anytime (stop the server first):

```bash
rm -rf data backend/data
```

---

## Docker Run (Single Command)

```bash
docker compose up --build
```

Open `http://localhost:4050` to load the live KaamSaathi home screen (no `.env` or API key required). SQLite data persists in the `kaamsaathi_data` Docker volume mounted at `/app/data`.

---

## Environment Variables

See [`.env.example`](.env.example). No `.env` file is needed for local or Docker startup:

- `PORT` (default `4050`)
- `DB_PATH` (default `./data/kaamsaathi.db`)
- `CORS_ORIGIN` (default `http://localhost:5175,http://localhost:5173`)
- `GEMINI_API_KEY` (optional backend-only key; never use `VITE_` prefixes for secrets)

---

## API Overview

- `GET /api/health` — Service status, `aiConfigured` flag, supported language codes
- `GET /api/dashboard?range=today|7d|30d` — Sales, cash collected, expenses, operating surplus estimate, Udhaar summary, 7d/30d trend
- `GET /api/customers`, `POST /api/customers`, `GET /api/customers/:id/ledger`
- `POST /api/ledger/credit-sale`, `POST /api/ledger/payment`
- `GET /api/products`, `POST /api/products`, `PATCH /api/products/:id`
- `GET /api/stock-movements`, `POST /api/stock-movements`
- `GET /api/transactions`, `POST /api/transactions/sales`, `POST /api/transactions/expenses`, `POST /api/transactions/:id/reverse`
- `GET /api/reminders`, `POST /api/reminders`, `PATCH /api/reminders/:id`
- `GET /api/settings`, `PATCH /api/settings`
- `POST /api/assistant/detect-language`, `POST /api/assistant/interpret`, `POST /api/translation`

---

## Documentation

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)
- [`docs/FRONTEND.md`](docs/FRONTEND.md)
- [`docs/BACKEND.md`](docs/BACKEND.md)
- [`docs/API_DOCUMENTATION.md`](docs/API_DOCUMENTATION.md)
- [`docs/DATABASE.md`](docs/DATABASE.md)
- [`docs/SETUP_GUIDE.md`](docs/SETUP_GUIDE.md)

---

## Known Limitations & Roadmap

- **Browser Speech Support:** Web Speech API recognition availability varies by browser and may rely on browser vendor cloud services; typed fallback always works.
- **Offline Translation Without Key:** Without `GEMINI_API_KEY`, translation uses the built-in shop phrasebook and clearly reports `"AI service is not configured"` for free-form sentences.
- **Persistence:** Local SQLite persists across server restarts and Docker volume restarts. For hosted deployment (e.g., GitHub Pages static frontend + separate API host), pair the backend with durable disk/database storage rather than ephemeral free-tier storage.
- **Future Production Roadmap:** Multi-shop authentication (`users`, `shops`, `memberships`, `shop_id`), role-based access control, automated backups, and CSV export with privacy controls.
