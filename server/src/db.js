import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';

const dbPath = process.env.DB_PATH || path.join(process.cwd(), 'data', 'kaamsaathi.db');

if (dbPath !== ':memory:') {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
}

export const db = new Database(dbPath);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS customers (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL,
  phone       TEXT,
  created_at  TEXT NOT NULL,
  archived_at TEXT
);

CREATE TABLE IF NOT EXISTS products (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  name                TEXT NOT NULL,
  unit                TEXT NOT NULL DEFAULT 'pcs',
  selling_price_paise INTEGER NOT NULL DEFAULT 0,
  cost_price_paise    INTEGER,
  stock_qty           INTEGER NOT NULL DEFAULT 0,
  low_stock_threshold INTEGER NOT NULL DEFAULT 5,
  active              INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS transactions (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  type         TEXT NOT NULL CHECK (type IN ('sale', 'expense', 'credit', 'payment', 'reversal')),
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  category     TEXT,
  customer_id  INTEGER REFERENCES customers(id),
  note         TEXT,
  occurred_at  TEXT NOT NULL,
  created_at   TEXT NOT NULL,
  status       TEXT NOT NULL DEFAULT 'posted' CHECK (status IN ('posted', 'reversed')),
  reverses_id  INTEGER REFERENCES transactions(id)
);

CREATE TABLE IF NOT EXISTS transaction_items (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  transaction_id    INTEGER NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
  product_id        INTEGER REFERENCES products(id),
  quantity          INTEGER NOT NULL CHECK (quantity > 0),
  unit_price_paise  INTEGER NOT NULL CHECK (unit_price_paise >= 0),
  cost_price_paise  INTEGER
);

CREATE TABLE IF NOT EXISTS ledger_entries (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id    INTEGER NOT NULL REFERENCES customers(id),
  transaction_id INTEGER NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
  direction      TEXT NOT NULL CHECK (direction IN ('credit', 'payment')),
  amount_paise   INTEGER NOT NULL CHECK (amount_paise > 0),
  occurred_at    TEXT NOT NULL,
  note           TEXT
);

CREATE TABLE IF NOT EXISTS stock_movements (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id     INTEGER NOT NULL REFERENCES products(id),
  quantity_delta INTEGER NOT NULL CHECK (quantity_delta <> 0),
  reason         TEXT NOT NULL,
  transaction_id INTEGER REFERENCES transactions(id),
  occurred_at    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS reminders (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  title        TEXT NOT NULL,
  due_at       TEXT,
  completed_at TEXT,
  created_at   TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_customers_name      ON customers(name);
CREATE INDEX IF NOT EXISTS idx_tx_occurred         ON transactions(occurred_at);
CREATE INDEX IF NOT EXISTS idx_tx_type_status      ON transactions(type, status);
CREATE INDEX IF NOT EXISTS idx_ledger_customer     ON ledger_entries(customer_id);
CREATE INDEX IF NOT EXISTS idx_ledger_tx           ON ledger_entries(transaction_id);
CREATE INDEX IF NOT EXISTS idx_movements_product   ON stock_movements(product_id);
CREATE INDEX IF NOT EXISTS idx_reminders_due       ON reminders(due_at);
`;

export function migrate() {
  db.exec(SCHEMA);
}

export function nowIso() {
  return new Date().toISOString();
}
