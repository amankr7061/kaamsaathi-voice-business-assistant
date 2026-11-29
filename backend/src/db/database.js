import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { config } from '../config/env.js';

const dbPath = config.dbPath;

if (dbPath !== ':memory:') {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
}

export const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

const MIGRATIONS = [
  {
    id: '001_initial_schema',
    sql: `
      CREATE TABLE IF NOT EXISTS schema_migrations (
        id         TEXT PRIMARY KEY,
        applied_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS customers (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        name        TEXT NOT NULL,
        phone       TEXT,
        locality    TEXT,
        notes       TEXT,
        due_date    TEXT,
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
        id                INTEGER PRIMARY KEY AUTOINCREMENT,
        type              TEXT NOT NULL CHECK (type IN ('sale', 'expense', 'credit', 'payment', 'reversal')),
        amount_paise      INTEGER NOT NULL CHECK (amount_paise > 0),
        category          TEXT,
        customer_id       INTEGER REFERENCES customers(id),
        note              TEXT,
        occurred_at       TEXT NOT NULL,
        created_at        TEXT NOT NULL,
        status            TEXT NOT NULL DEFAULT 'posted' CHECK (status IN ('posted', 'reversed')),
        reverses_id       INTEGER REFERENCES transactions(id),
        client_request_id TEXT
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

      CREATE INDEX IF NOT EXISTS idx_customers_name    ON customers(name);
      CREATE INDEX IF NOT EXISTS idx_tx_occurred       ON transactions(occurred_at);
      CREATE INDEX IF NOT EXISTS idx_tx_type_status    ON transactions(type, status);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_tx_req_id  ON transactions(client_request_id) WHERE client_request_id IS NOT NULL;
      CREATE INDEX IF NOT EXISTS idx_ledger_customer   ON ledger_entries(customer_id);
      CREATE INDEX IF NOT EXISTS idx_ledger_tx         ON ledger_entries(transaction_id);
      CREATE INDEX IF NOT EXISTS idx_movements_product ON stock_movements(product_id);
      CREATE INDEX IF NOT EXISTS idx_reminders_due     ON reminders(due_at);
    `,
  },
  {
    id: '002_safe_column_upgrades',
    run(database) {
      const customerCols = database.prepare(`PRAGMA table_info(customers)`).all().map((c) => c.name);
      if (!customerCols.includes('locality')) database.exec(`ALTER TABLE customers ADD COLUMN locality TEXT`);
      if (!customerCols.includes('notes')) database.exec(`ALTER TABLE customers ADD COLUMN notes TEXT`);
      if (!customerCols.includes('due_date')) database.exec(`ALTER TABLE customers ADD COLUMN due_date TEXT`);

      const txCols = database.prepare(`PRAGMA table_info(transactions)`).all().map((c) => c.name);
      if (!txCols.includes('client_request_id')) {
        database.exec(`ALTER TABLE transactions ADD COLUMN client_request_id TEXT`);
        database.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_tx_req_id ON transactions(client_request_id) WHERE client_request_id IS NOT NULL`);
      }
    },
  },
  {
    id: '003_auth_and_shops',
    run(database) {
      database.exec(`
        CREATE TABLE IF NOT EXISTS users (
          id            INTEGER PRIMARY KEY AUTOINCREMENT,
          name          TEXT NOT NULL,
          username      TEXT NOT NULL UNIQUE,
          password_hash TEXT NOT NULL,
          created_at    TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS shops (
          id                   INTEGER PRIMARY KEY AUTOINCREMENT,
          name                 TEXT NOT NULL,
          preferred_language   TEXT NOT NULL DEFAULT 'hi',
          auto_detect_language INTEGER NOT NULL DEFAULT 1,
          voice_reply          INTEGER NOT NULL DEFAULT 1,
          is_demo_data         INTEGER NOT NULL DEFAULT 0,
          created_at           TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS memberships (
          id         INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          shop_id    INTEGER NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
          role       TEXT NOT NULL DEFAULT 'owner' CHECK (role IN ('owner', 'staff')),
          created_at TEXT NOT NULL,
          UNIQUE(user_id, shop_id)
        );

        CREATE TABLE IF NOT EXISTS sessions (
          token_hash TEXT PRIMARY KEY,
          user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          shop_id    INTEGER NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
          expires_at TEXT NOT NULL,
          created_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
        CREATE INDEX IF NOT EXISTS idx_sessions_exp  ON sessions(expires_at);
      `);

      const addShopCol = (table) => {
        const cols = database.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
        if (!cols.includes('shop_id')) {
          database.exec(`ALTER TABLE ${table} ADD COLUMN shop_id INTEGER NOT NULL DEFAULT 1 REFERENCES shops(id)`);
          database.exec(`CREATE INDEX IF NOT EXISTS idx_${table}_shop ON ${table}(shop_id)`);
        }
      };

      // Ensure default shop row exists before adding FK-defaulted shop_id columns if legacy data exists
      const shopCount = database.prepare(`SELECT COUNT(*) AS count FROM shops`).get().count;
      const existingCustomers = database.prepare(`SELECT COUNT(*) AS count FROM customers`).get().count;
      if (shopCount === 0 && existingCustomers > 0) {
        database
          .prepare(
            `INSERT INTO shops (id, name, preferred_language, auto_detect_language, voice_reply, is_demo_data, created_at)
             VALUES (1, 'Sharma Kirana Store', 'hi', 1, 1, 1, ?)`,
          )
          .run(nowIso());
      }

      for (const table of ['customers', 'products', 'transactions', 'reminders']) {
        addShopCol(table);
      }

      // Scope client_request_id uniqueness per shop so different shops cannot collide
      database.exec(`DROP INDEX IF EXISTS idx_tx_req_id`);
      database.exec(
        `CREATE UNIQUE INDEX IF NOT EXISTS idx_tx_shop_req_id ON transactions(shop_id, client_request_id) WHERE client_request_id IS NOT NULL`,
      );
    },
  },
];

export function migrate() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id         TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL
    );
  `);

  const hasMigration = db.prepare(`SELECT 1 FROM schema_migrations WHERE id = ?`);
  const recordMigration = db.prepare(`INSERT INTO schema_migrations (id, applied_at) VALUES (?, ?)`);

  for (const migration of MIGRATIONS) {
    if (hasMigration.get(migration.id)) continue;
    const apply = db.transaction(() => {
      if (migration.sql) db.exec(migration.sql);
      if (migration.run) migration.run(db);
      recordMigration.run(migration.id, nowIso());
    });
    apply();
  }
}

export function nowIso() {
  return new Date().toISOString();
}
