# API Documentation

Base URL: `/api` (or `http://localhost:4050/api` locally). All monetary amounts are integer **paise** (`₹12.50 = 1250`). Errors return `{ "error": { "code": "...", "message": "...", "fields": {...} } }`.

All business, customer, stock, transaction, reminder, and assistant endpoints require an authenticated `HttpOnly` session cookie (`ks_session`).

## Authentication & Public Health

- `GET /api/health` → `200 { ok, service, authRequired, aiConfigured, supportedLanguages, time }`
- `GET /api/languages` → `200` (7 languages: `hi`, `en`, `bn`, `or`, `te`, `ta`, `mr`)
- `POST /api/auth/register` — Body: `{ name, username, shopName, password }` → `201 { authenticated, user, shop }` + sets `ks_session` cookie
- `POST /api/auth/login` — Body: `{ username, password }` → `200 { authenticated, user, shop }` + sets `ks_session` cookie
- `POST /api/auth/logout` → `200 { authenticated: false }` (revokes session in SQLite and clears cookie)
- `GET /api/auth/me` → `200 { authenticated: true, user, shop }` or `401`

## Settings (Authenticated)

- `GET /api/settings` → `200 { shopId, shopName, preferredLanguage, autoDetectLanguage, voiceReply, isDemoData, supportedLanguages }`
- `PATCH /api/settings` — Body: `{ shopName?, preferredLanguage?, autoDetectLanguage?, voiceReply? }` → `200`

## Dashboard

- `GET /api/dashboard?range=today|7d|30d` → `200 { range, shopName, isDemoData, todaySalesPaise, salesTrendPct, salesPaise, cashSalesPaise, creditSalesPaise, cashCollectedPaise, expensesPaise, profitSummary, outstandingUdhaarPaise, thisWeekUdhaarPaise, totalProducts, lowStockCount, lowStockProducts, pendingReminders, dailyTrend, recentTransactions }`

## Customers & Udhaar Khata

- `GET /api/customers?q=` → `200 [...]`
- `POST /api/customers` — Body: `{ name, phone?, locality?, notes?, dueDate? }` → `201`
- `GET /api/customers/:id/ledger` → `200 { customer, entries }`
- `POST /api/ledger/credit-sale` — Body: `{ customerId, amountPaise, note?, occurredAt?, clientRequestId? }` → `201` (or `200` if deduplicated)
- `POST /api/ledger/payment` — Body: `{ customerId, amountPaise, note?, occurredAt?, allowOverpayment?, clientRequestId? }` → `201` (`409 overpayment_confirmation_required` if payment exceeds due without `allowOverpayment: true`)
- `POST /api/ledger/compound-sale` — Body: `{ customerId?, items?, totalAmountPaise, paidAmountPaise?, note?, clientRequestId? }` → `201` (records purchase + stock movement + optional partial payment atomically)
- `PATCH /api/customers/:id` — Body: `{ name?, phone?, locality?, notes?, dueDate? }` → `200`

## Products & Stock Movements

- `GET /api/products?q=&includeInactive=false` → `200 [...]`
- `POST /api/products` — Body: `{ name, unit, sellingPricePaise, costPricePaise?, stockQty?, lowStockThreshold? }` → `201`
- `PATCH /api/products/:id` → `200`
- `GET /api/stock-movements?productId=&limit=` → `200 [...]`
- `POST /api/stock-movements` — Body: `{ productId, quantityDelta, reason, recordSale?, saleAmountPaise?, note?, clientRequestId? }` → `201` (`409 insufficient_stock` if resulting stock < 0)

## Transactions

- `GET /api/transactions?from=&to=&type=&customerId=&productId=&limit=` → `200 [...]`
- `POST /api/transactions/sales` — Body: `{ amountPaise?, category?, note?, occurredAt?, items?, clientRequestId? }` → `201`
- `POST /api/transactions/expenses` — Body: `{ amountPaise, category?, note?, occurredAt?, clientRequestId? }` → `201`
- `POST /api/transactions/:id/reverse` — Body: `{ reason? }` → `201`

## Reminders & Assistant / Translation

- `GET /api/reminders?includeCompleted=true` → `200 [...]`
- `POST /api/reminders` — Body: `{ title, dueAt? }` → `201`
- `PATCH /api/reminders/:id` — Body: `{ completed?, title?, dueAt? }` → `200`
- `GET /api/languages` → `200` (7 languages: `hi`, `en`, `bn`, `or`, `te`, `ta`, `mr`)
- `POST /api/assistant/detect-language` — Body: `{ text, hint? }` → `200 { code, confidence, method, needsManualSelection, candidates }`
- `POST /api/assistant/interpret` — Body: `{ text }` → `200` (read-only preview; never mutates DB)
- `POST /api/agent/message` — Body: `{ text, responseLanguage?, context? }` → `200` (conversational AI shop agent with context memory, editable form drafts, calculator & SQLite report answers)
- `POST /api/agent/calculate` — Body: `{ quantity, quantityUnit, ratePaise, rateUnit, discountPercent?, discountPaise? }` → `200` (deterministic arithmetic)
- `POST /api/translation` — Body: `{ text, sourceLanguage?, targetLanguage }` → `200 { originalText, translatedText, detectedSource, sourceLanguage, targetLanguage, provider, aiConfigured, notice }`
