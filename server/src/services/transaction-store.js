import { db, nowIso } from '../db.js';

export function insertTransaction(fields) {
  const info = db
    .prepare(
      `INSERT INTO transactions
         (type, amount_paise, category, customer_id, note, occurred_at, created_at, status, reverses_id)
       VALUES (@type, @amountPaise, @category, @customerId, @note, @occurredAt, @createdAt, 'posted', @reversesId)`,
    )
    .run({
      type: fields.type,
      amountPaise: fields.amountPaise,
      category: fields.category ?? null,
      customerId: fields.customerId ?? null,
      note: fields.note ?? null,
      occurredAt: fields.occurredAt,
      createdAt: nowIso(),
      reversesId: fields.reversesId ?? null,
    });
  return Number(info.lastInsertRowid);
}

export function mapTransaction(row) {
  return {
    id: row.id,
    type: row.type,
    amountPaise: row.amount_paise,
    category: row.category,
    customerId: row.customer_id,
    customerName: row.customer_name ?? null,
    note: row.note,
    occurredAt: row.occurred_at,
    status: row.status,
    reversesId: row.reverses_id,
  };
}
