# KaamSaathi Architecture

## Overview

KaamSaathi uses a clear three-layer architecture keeping UI presentation, business/accounting logic, and SQLite persistence separated:

```
[ React + Vite Frontend (frontend/) ]
   |-- Web Speech API (optional mic capture) & Speech Synthesis (optional playback)
   |-- Real-time Language Auto-Detector + Deterministic Hinglish Intent Parser
   |-- REST API Client (/api/*)
            |
            v
[ Node.js + Express 5 Backend (backend/) ]
   |-- Input Validation & Rate Limiting
   |-- Accounting & Inventory Services (integer paise, atomic transactions, reversals)
   |-- Optional @google/genai Service (only if GEMINI_API_KEY is set on backend)
            |
            v
[ SQLite via better-sqlite3 (WAL mode) ]
```

## Request & Safety Flow

1. **Voice / Text Business Command Flow:**
   - User taps Mic (permission requested only on tap) or uses Type fallback.
   - `detectSpokenLanguage` inspects live text to auto-select among the 7 languages (`hi`, `en`, `bn`, `or`, `te`, `ta`, `mr`).
   - User reviews/edits transcript and taps **Preview Action** (`POST /api/assistant/interpret`).
   - Ambiguous customer/product matches or missing fields trigger explicit user selection—never silent guesses.
   - User confirms an explicit preview card; frontend sends a `clientRequestId` for double-tap deduplication.
   - Backend validates and commits inside `db.transaction(...)`; frontend refreshes affected views only after `2xx`.

2. **Isolated Translation Flow:**
   - Opens via the Home **Translate** button or **Chat → Translate** tab.
   - Calls `POST /api/translation`, which never imports or invokes any ledger, transaction, or stock service.

## Deployment Topology

- **Local Dev:** Vite runs on `http://localhost:5175` and proxies `/api` to Express on `http://localhost:4050`.
- **Docker / Single-Service Production:** `frontend/dist` is built at image/deploy time and served directly by Express on port `4050`, sharing a single origin with `/api/*` and mounting `/app/data` for SQLite persistence.
- **Static Frontend Hosts (e.g., GitHub Pages):** Can serve `frontend/dist` only; requires setting `VITE_API_BASE_URL` to a separately hosted HTTPS backend with matching `CORS_ORIGIN` and durable storage.
