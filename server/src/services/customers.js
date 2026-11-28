import { db, nowIso } from '../db.js';
import { notFound } from '../lib/http.js';
import { text, optionalText } from '../lib/validate.js';

const BALANCE_SQL = `
  SELECT COALESCE(SUM(CASE WHEN direction = 'credit' THEN amount_paise ELSE -amount_paise END), 0) AS balance
  FROM ledger_entries
  WHERE customer_id = ?`;

export function balanceOf(customerId) {
  return db.prepare(BALANCE_SQL).get(customerId).balance;
}

export function mapCustomer(row) {
  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    balancePaise: balanceOf(row.id),
    createdAt: row.created_at,
  };
}

export function listCustomers(query = '') {
  const rows = query
    ? db
        .prepare(
          `SELECT * FROM customers
           WHERE archived_at IS NULL AND name LIKE ?
           ORDER BY name COLLATE NOCASE`,
        )
        .all(`%${query}%`)
    : db
        .prepare('SELECT * FROM customers WHERE archived_at IS NULL ORDER BY name COLLATE NOCASE')
        .all();

  return rows.map(mapCustomer);
}

export function getCustomer(id) {
  const row = db.prepare('SELECT * FROM customers WHERE id = ? AND archived_at IS NULL').get(id);
  if (!row) throw notFound('Customer not found');
  return mapCustomer(row);
}

export function createCustomer(body) {
  const name = text(body.name, 'name', { max: 80 });
  const phone = optionalText(body.phone, 'phone', { max: 20 });
  const duplicate = db
    .prepare('SELECT id FROM customers WHERE archived_at IS NULL AND lower(name) = lower(?)')
    .get(name);

  const info = db
    .prepare('INSERT INTO customers (name, phone, created_at) VALUES (?, ?, ?)')
    .run(name, phone, nowIso());

  return {
    ...getCustomer(Number(info.lastInsertRowid)),
    duplicateOfExistingName: Boolean(duplicate),
  };
}

export function customerLedger(id) {
  const customer = getCustomer(id);
  const entries = db
    .prepare(
      `SELECT le.id, le.transaction_id, le.direction, le.amount_paise, le.occurred_at, le.note,
              t.type AS transaction_type
       FROM ledger_entries le
       JOIN transactions t ON t.id = le.transaction_id
       WHERE le.customer_id = ?
       ORDER BY le.occurred_at DESC, le.id DESC`,
    )
    .all(id)
    .map((row) => ({
      id: row.id,
      transactionId: row.transaction_id,
      direction: row.direction,
      amountPaise: row.amount_paise,
      occurredAt: row.occurred_at,
      note: row.note,
      transactionType: row.transaction_type,
    }));

  return { customer, balancePaise: customer.balancePaise, entries };
}
