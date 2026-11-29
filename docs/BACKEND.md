# Backend Architecture (`backend/`)

## Entry & Startup

- `backend/src/server.js` — Runs `migrate()`, seeds fictional demo data (`Sharma Kirana Store`) if empty, and starts Express on `${PORT}` (default `4050`).
- `backend/src/app.js` — Configures CORS, `100kb` JSON body limit, in-memory rate limiting (`middleware/rateLimit.js`), `/api/*` routes, production static serving of `frontend/dist`, and centralized `HttpError` handling.
- `backend/src/config/env.js` — Loads `dotenv`; treats empty or placeholder `GEMINI_API_KEY` as unconfigured (`isAiConfigured() === false`).

## Services & Business Rules

- `services/customersService.js` — Customer CRUD, search by name/phone/locality, running balance & ledger status computation.
- `services/ledgerService.js` — Atomic `recordCreditSale` (creates `credit` transaction + `ledger_entries` row) and `recordCustomerPayment` (enforces explicit `allowOverpayment` confirmation when payment exceeds balance, deduplicates via `clientRequestId`).
- `services/stockService.js` — Product CRUD, `recordStockMovement` (updates `stock_qty` and appends `stock_movements` atomically; optionally records linked cash sale; blocks negative stock).
- `services/transactionsService.js` — `recordSale`, `recordExpense`, filtered `listTransactions`, and `reverseTransaction` (marks original `reversed`, creates compensating `reversal` row, restores linked stock movements).
- `services/dashboardService.js` — Separates `salesPaise`, `cashSalesPaise`, `creditSalesPaise`, `cashCollectedPaise`, `expensesPaise`, `outstandingUdhaarPaise`, and clearly explains operating surplus vs COGS-backed profit.
- `services/remindersService.js` & `services/settingsService.js` — Reminder CRUD and persisted settings.
- `services/aiService.js` — Uses official `@google/genai` SDK when `GEMINI_API_KEY` is present; falls back cleanly to deterministic parsing and offline shop phrasebook without crashing or exposing secrets.
