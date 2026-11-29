# Setup & Run Guide

## Prerequisites

- **Node.js 22.12+** and **npm**
- Optional: **Docker** & **Docker Compose** for containerized execution

## 1. Local Install & Run (Without Secrets)

```bash
npm run install:all
npm run dev
```

- Frontend: `http://localhost:5175`
- Backend API: `http://localhost:4050/api/health`

No `.env` file or `GEMINI_API_KEY` is required. The app loads the full dashboard, manual workflows, calculator, deterministic voice parser, and offline phrasebook translator immediately.

## 2. Optional Backend Gemini Setup

To enable Gemini-assisted parsing and free-form 7-language translation:

1. Copy `.env.example` to `.env` in the repo root (or `backend/.env`).
2. Set `GEMINI_API_KEY=<your_key>` inside `.env`.
3. Restart `npm run dev`. Never place API keys in `frontend/` or `VITE_*` variables.

## 3. Running Tests & Production Build

```bash
npm test
npm run build
```

## 4. Docker Compose Run

```bash
docker compose up --build
```

- Exposes port `4050` (`http://localhost:4050`).
- Serves the built React app and `/api/*` endpoints from one container.
- Persists SQLite records in the `kaamsaathi_data` volume.

## Troubleshooting

- **PowerShell `npm.ps1` execution policy error on Windows:** Use `npm.cmd run dev` or `npm.cmd test`.
- **Browser speech recognition unavailable:** Some desktop/privacy browsers disable Web Speech API. Use the built-in **Type** button and editable command/translate box at any time.
- **Reset demo database:** Stop the server and remove `data/` or `backend/data/` (or `docker compose down -v` for Docker).
