# Database Documentation

## Engine & Configuration

- **Engine:** SQLite via `better-sqlite3` (`backend/src/db/database.js`)
- **Pragmas:** `journal_mode = WAL`, `foreign_keys = ON`
- **Money Representation:** All monetary columns store integer **paise** (`100` paise = `₹1`) to eliminate floating-point rounding drift.
- **Migrations:** Tracked in `schema_migrations` (`001_initial_schema`, `002_safe_column_upgrades`, `003_auth_and_shops`) and executed automatically on server boot.

## Tables

| Table | Purpose | Key Columns |
| --- | --- | --- |
| `users` | Authenticated user accounts | `id`, `name`, `username`, `password_hash`, `created_at` |
| `shops` | Shop workspaces & preferences | `id`, `name`, `preferred_language`, `auto_detect_language`, `voice_reply`, `is_demo_data` |
| `memberships` | User-to-shop ownership & roles | `id`, `user_id`, `shop_id`, `role`, `created_at` |
| `sessions` | Hashed server-side session tokens | `token_hash`, `user_id`, `shop_id`, `expires_at`, `created_at` |
| `customers` | Shop customers (`shop_id` scoped) | `id`, `shop_id`, `name`, `phone`, `locality`, `notes`, `due_date`, `created_at`, `archived_at` |
| `products` | Inventory items (`shop_id` scoped) | `id`, `shop_id`, `name`, `unit`, `selling_price_paise`, `cost_price_paise`, `stock_qty`, `low_stock_threshold`, `active` |
| `transactions` | Financial events (`shop_id` scoped) | `id`, `shop_id`, `type`, `amount_paise`, `category`, `customer_id`, `note`, `occurred_at`, `status`, `reverses_id`, `client_request_id` |
| `transaction_items` | Line items tied to a sale | `id`, `transaction_id`, `product_id`, `quantity`, `unit_price_paise`, `cost_price_paise` |
| `ledger_entries` | Customer credit/payment entries | `id`, `customer_id`, `transaction_id`, `direction`, `amount_paise`, `occurred_at`, `note` |
| `stock_movements` | Audit trail of all stock deltas | `id`, `product_id`, `quantity_delta`, `reason`, `transaction_id`, `occurred_at` |
| `reminders` | In-app shop reminders (`shop_id` scoped) | `id`, `shop_id`, `title`, `due_at`, `completed_at`, `created_at` |
| `settings` | Legacy global settings key/value store | `key`, `value` |

## Seed Data & Persistence Limitations

- `backend/src/db/seed.js` populates fictional demo data (*Sharma Kirana Store*) only when `customers` is empty.
- Local SQLite persists across local server restarts (`./data/kaamsaathi.db`) and Docker restarts (`kaamsaathi_data` volume at `/app/data`).
- On ephemeral free-tier cloud hosts without a persistent volume, local SQLite files may reset on redeploy; use a persistent disk or hosted database before production launch.
