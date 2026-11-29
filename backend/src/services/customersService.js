import { db, nowIso } from '../db/database.js';
import { badRequest, notFound } from '../utils/http.js';
import { parseOptionalString } from '../utils/validate.js';

export function customerBalancePaise(shopId, customerId) {
  const row = db
    .prepare(
      `SELECT
         COALESCE(SUM(CASE WHEN l.direction = 'credit' THEN l.amount_paise ELSE 0 END), 0)
         - COALESCE(SUM(CASE WHEN l.direction = 'payment' THEN l.amount_paise ELSE 0 END), 0) AS balance
       FROM ledger_entries l
       JOIN transactions t ON t.id = l.transaction_id
       WHERE l.customer_id = ? AND t.shop_id = ? AND t.status = 'posted'`,
    )
    .get(customerId, shopId);
  return row ? row.balance : 0;
}

function ledgerStatus(balancePaise, totalCreditPaise, totalPaidPaise) {
  if (balancePaise <= 0) return 'Paid';
  if (totalPaidPaise > 0 && totalCreditPaise > balancePaise) return 'Partly paid';
  return 'Outstanding';
}

export function listCustomers(shopId, search = '') {
  const q = `%${String(search || '').trim().toLowerCase()}%`;
  const rows = db
    .prepare(
      `SELECT
         c.id,
         c.name,
         c.phone,
         c.locality,
         c.notes,
         c.due_date AS dueDate,
         c.created_at AS createdAt,
         COALESCE(SUM(CASE WHEN t.status = 'posted' AND l.direction = 'credit' THEN l.amount_paise ELSE 0 END), 0) AS totalCreditPaise,
         COALESCE(SUM(CASE WHEN t.status = 'posted' AND l.direction = 'payment' THEN l.amount_paise ELSE 0 END), 0) AS totalPaidPaise,
         MAX(CASE WHEN t.status = 'posted' THEN l.occurred_at ELSE NULL END) AS lastActivityAt
       FROM customers c
       LEFT JOIN ledger_entries l ON l.customer_id = c.id
       LEFT JOIN transactions t ON t.id = l.transaction_id AND t.shop_id = c.shop_id
       WHERE c.shop_id = ?
         AND c.archived_at IS NULL
         AND (LOWER(c.name) LIKE ? OR COALESCE(c.phone, '') LIKE ? OR LOWER(COALESCE(c.locality, '')) LIKE ?)
       GROUP BY c.id
       ORDER BY (totalCreditPaise - totalPaidPaise) DESC, LOWER(c.name) ASC`,
    )
    .all(shopId, q, q, q);

  return rows.map((row) => {
    const balancePaise = row.totalCreditPaise - row.totalPaidPaise;
    return {
      ...row,
      balancePaise,
      statusLabel: ledgerStatus(balancePaise, row.totalCreditPaise, row.totalPaidPaise),
    };
  });
}

export function createCustomer(shopId, { name, phone, locality, notes, dueDate }) {
  const cleanName = typeof name === 'string' ? name.trim() : '';
  if (!cleanName || cleanName.length < 2) {
    throw badRequest('Customer name must be at least 2 characters.', { name: 'required' });
  }
  if (cleanName.length > 80) {
    throw badRequest('Customer name must be 80 characters or fewer.', { name: 'too_long' });
  }
  const cleanPhone = parseOptionalString(phone, 20);
  const cleanLocality = parseOptionalString(locality, 120);
  const cleanNotes = parseOptionalString(notes, 240);
  const cleanDue = dueDate
    ? (() => {
        const ms = Date.parse(String(dueDate));
        if (Number.isNaN(ms)) throw badRequest('Due date must be a valid date.', { dueDate: 'invalid' });
        return new Date(ms).toISOString();
      })()
    : null;

  const createdAt = nowIso();
  const result = db
    .prepare(
      `INSERT INTO customers (shop_id, name, phone, locality, notes, due_date, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(shopId, cleanName, cleanPhone, cleanLocality, cleanNotes, cleanDue, createdAt);

  return {
    id: result.lastInsertRowid,
    name: cleanName,
    phone: cleanPhone,
    locality: cleanLocality,
    notes: cleanNotes,
    dueDate: cleanDue,
    createdAt,
    balancePaise: 0,
    totalCreditPaise: 0,
    totalPaidPaise: 0,
    statusLabel: 'Paid',
  };
}

export function updateCustomer(shopId, customerId, { name, phone, locality, notes, dueDate }) {
  const existing = db
    .prepare(`SELECT * FROM customers WHERE id = ? AND shop_id = ? AND archived_at IS NULL`)
    .get(customerId, shopId);
  if (!existing) throw notFound('Customer not found');

  const nextName = name !== undefined ? String(name).trim() : existing.name;
  if (!nextName || nextName.length < 2) {
    throw badRequest('Customer name must be at least 2 characters.', { name: 'invalid' });
  }
  const nextPhone = phone !== undefined ? parseOptionalString(phone, 20) : existing.phone;
  const nextLocality = locality !== undefined ? parseOptionalString(locality, 120) : existing.locality;
  const nextNotes = notes !== undefined ? parseOptionalString(notes, 240) : existing.notes;
  const nextDue =
    dueDate !== undefined
      ? dueDate
        ? (() => {
            const ms = Date.parse(String(dueDate));
            if (Number.isNaN(ms)) throw badRequest('Due date must be a valid date.', { dueDate: 'invalid' });
            return new Date(ms).toISOString();
          })()
        : null
      : existing.due_date;

  db.prepare(
    `UPDATE customers SET name = ?, phone = ?, locality = ?, notes = ?, due_date = ? WHERE id = ? AND shop_id = ?`,
  ).run(nextName, nextPhone, nextLocality, nextNotes, nextDue, customerId, shopId);

  const balancePaise = customerBalancePaise(shopId, customerId);
  return {
    id: existing.id,
    name: nextName,
    phone: nextPhone,
    locality: nextLocality,
    notes: nextNotes,
    dueDate: nextDue,
    createdAt: existing.created_at,
    balancePaise,
  };
}

export function getCustomerLedger(shopId, customerId) {
  const customer = db
    .prepare(
      `SELECT id, name, phone, locality, notes, due_date AS dueDate, created_at AS createdAt
       FROM customers WHERE id = ? AND shop_id = ? AND archived_at IS NULL`,
    )
    .get(customerId, shopId);
  if (!customer) throw notFound('Customer not found');

  const entries = db
    .prepare(
      `SELECT
         l.id,
         l.transaction_id AS transactionId,
         l.direction,
         l.amount_paise AS amountPaise,
         l.occurred_at AS occurredAt,
         l.note,
         t.status
       FROM ledger_entries l
       JOIN transactions t ON t.id = l.transaction_id
       WHERE l.customer_id = ? AND t.shop_id = ?
       ORDER BY l.occurred_at ASC, l.id ASC`,
    )
    .all(customerId, shopId);

  let runningBalancePaise = 0;
  let totalCreditPaise = 0;
  let totalPaidPaise = 0;

  const withRunning = entries.map((entry) => {
    if (entry.status === 'posted') {
      if (entry.direction === 'credit') {
        runningBalancePaise += entry.amountPaise;
        totalCreditPaise += entry.amountPaise;
      } else {
        runningBalancePaise -= entry.amountPaise;
        totalPaidPaise += entry.amountPaise;
      }
    }
    return {
      ...entry,
      runningBalancePaise,
    };
  });

  return {
    customer: {
      ...customer,
      balancePaise: runningBalancePaise,
      totalCreditPaise,
      totalPaidPaise,
      statusLabel: ledgerStatus(runningBalancePaise, totalCreditPaise, totalPaidPaise),
    },
    entries: withRunning.reverse(),
  };
}
