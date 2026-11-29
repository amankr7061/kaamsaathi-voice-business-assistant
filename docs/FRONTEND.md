# Frontend Architecture (`frontend/`)

## Structure

- `frontend/index.html` & `frontend/public/` — PWA manifest (`manifest.webmanifest`) and handshake SVG icon (`icon.svg`).
- `frontend/src/App.jsx` — Root application shell, header (logo, language selector, auto-detected banner, reminders bell), tab/sub-page state, modals, and toast notifications.
- `frontend/src/styles.css` — Mobile-first design system (`#38205F` purple, `#FFF8EE` cream, `#E58A3A` orange, `#25212B` ink, `#6F6878` muted, `#2E7D5B` success, `#B85D22` warning), 44px+ touch targets, visible focus rings, `prefers-reduced-motion` support, and desktop responsive layout (`>= 900px`).

## Pages

- `pages/HomePage.jsx` — Business summary strip, Voice Assistant Orb card (`Type` / `Mic` / `Translate`), 6 Quick Actions (`Calculator`, `Sales Graph`, `Udhaar Khata`, `Stock Details`, `Quick Sale`, `Settings`), and `Sales Overview` + `Udhaar Summary` cards.
- `pages/ReportsPage.jsx` — 7-day / 30-day Sales vs Expenses bar chart, distinct revenue/cash-collected/expenses/operating surplus metrics with formula note, and filterable transaction list with `Reverse` action.
- `pages/ChatPage.jsx` — Tabbed workspace switching between `BusinessVoicePanel` and isolated `TranslatePanel`.
- `pages/KhataPage.jsx` — Customer search, customer creation, status pills (`Outstanding`, `Partly paid`, `Paid`), and customer ledger modal for credit sales and repayments.
- `pages/StockPage.jsx` — Product search, low-stock highlights, add product modal, stock-in/stock-out adjustments, and stock movement log.
- `pages/ProfilePage.jsx` — Shop name, preferred language (7 languages), auto-language toggle, spoken reply toggle, backend AI configuration status, and privacy notice.

## Reusable Components & Utilities

- `components/CompactSparkChart.jsx` — 7-day Recharts sparkline on Home.
- `components/CalculatorModal.jsx` — `kg`/`g` and `litre`/`ml` conversions + price calculator.
- `components/QuickSaleModal.jsx` — Manual cash sale (optional itemized deduction) & expense modal.
- `components/RemindersModal.jsx` — Create and complete reminders from the header bell.
- `components/BusinessVoicePanel.jsx` & `components/TranslatePanel.jsx`
- `services/api.js` — Typed fetch wrapper + `newRequestId()` for idempotency.
- `services/speech.js` — Web Speech API + Speech Synthesis wrapper for all 7 locales.
- `utils/languageDetector.js`, `utils/intentParser.js`, `utils/unitConverter.js`, `utils/money.js`, `utils/date.js`.
