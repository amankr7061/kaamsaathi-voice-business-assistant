import { db, nowIso } from '../db/database.js';
import { badRequest, conflict, notFound } from '../utils/http.js';
import {
  MAX_QUANTITY,
  parseId,
  parseIsoDateOrNow,
  parseOptionalString,
  parsePositiveInt,
} from '../utils/validate.js';

function findExistingByRequestId(shopId, clientRequestId) {
  if (!clientRequestId) return null;
  return db
    .prepare(
      `SELECT id, type, amount_paise AS amountPaise, category, customer_id AS customerId,
              note, occurred_at AS occurredAt, status
       FROM transactions WHERE shop_id = ? AND client_request_id = ?`,
    )
    .get(shopId, clientRequestId);
}

export function recordSale(
  shopId,
  { amountPaise, category = 'Counter Sales', note, occurredAt, items = [], clientRequestId },
) {
  const cleanCategory = parseOptionalString(category, 60) || 'Counter Sales';
  const cleanNote = parseOptionalString(note, 240);
  const when = parseIsoDateOrNow(occurredAt);
  const reqId = parseOptionalString(clientRequestId, 120);

  const dup = findExistingByRequestId(shopId, reqId);
  if (dup) return { ...dup, deduplicated: true };

  const normalizedItems = Array.isArray(items)
    ? items.map((item) => ({
        productId: parseId(item.productId, 'items[].productId'),
        quantity: parsePositiveInt(item.quantity, 'items[].quantity', MAX_QUANTITY),
        unitPricePaise:
          item.unitPricePaise !== undefined && item.unitPricePaise !== null
            ? parsePositiveInt(item.unitPricePaise, 'items[].unitPricePaise')
            : null,
      }))
    : [];

  let totalFromItems = 0;
  const resolvedItems = normalizedItems.map((item) => {
    const product = db.prepare(`SELECT * FROM products WHERE id = ? AND shop_id = ?`).get(item.productId, shopId);
    if (!product) throw notFound(`Product ${item.productId} not found`);
    if (product.stock_qty < item.quantity) {
      throw conflict(
        `Insufficient stock for ${product.name}: available ${product.stock_qty} ${product.unit}, requested ${item.quantity}.`,
        'insufficient_stock',
      );
    }
    const unitPrice = item.unitPricePaise ?? product.selling_price_paise;
    totalFromItems += unitPrice * item.quantity;
    return {
      ...item,
      product,
      unitPricePaise: unitPrice,
    };
  });

  const finalAmount =
    amountPaise !== undefined && amountPaise !== null && amountPaise !== ''
      ? parsePositiveInt(amountPaise, 'amountPaise')
      : parsePositiveInt(totalFromItems, 'amountPaise');

  const write = db.transaction(() => {
    const txRes = db
      .prepare(
        `INSERT INTO transactions (shop_id, type, amount_paise, category, customer_id, note, occurred_at, created_at, status, client_request_id)
         VALUES (?, 'sale', ?, ?, NULL, ?, ?, ?, 'posted', ?)`,
      )
      .run(shopId, finalAmount, cleanCategory, cleanNote, when, nowIso(), reqId);

    const txId = txRes.lastInsertRowid;

    for (const item of resolvedItems) {
      db.prepare(
        `INSERT INTO transaction_items (transaction_id, product_id, quantity, unit_price_paise, cost_price_paise)
         VALUES (?, ?, ?, ?, ?)`,
      ).run(txId, item.productId, item.quantity, item.unitPricePaise, item.product.cost_price_paise);

      db.prepare(`UPDATE products SET stock_qty = stock_qty - ? WHERE id = ? AND shop_id = ?`).run(
        item.quantity,
        item.productId,
        shopId,
      );

      db.prepare(
        `INSERT INTO stock_movements (product_id, quantity_delta, reason, transaction_id, occurred_at)
         VALUES (?, ?, 'sale', ?, ?)`,
      ).run(item.productId, -item.quantity, txId, when);
    }

    return txId;
  });

  const id = write();
  return {
    id,
    type: 'sale',
    amountPaise: finalAmount,
    category: cleanCategory,
    note: cleanNote,
    occurredAt: when,
    status: 'posted',
    itemsCount: resolvedItems.length,
    deduplicated: false,
  };
}

export function recordExpense(shopId, { amountPaise, category = 'General', note, occurredAt, clientRequestId }) {
  const cleanAmount = parsePositiveInt(amountPaise, 'amountPaise');
  const cleanCategory = parseOptionalString(category, 60) || 'General';
  const cleanNote = parseOptionalString(note, 240);
  const when = parseIsoDateOrNow(occurredAt);
  const reqId = parseOptionalString(clientRequestId, 120);

  const dup = findExistingByRequestId(shopId, reqId);
  if (dup) return { ...dup, deduplicated: true };

  const res = db
    .prepare(
      `INSERT INTO transactions (shop_id, type, amount_paise, category, customer_id, note, occurred_at, created_at, status, client_request_id)
       VALUES (?, 'expense', ?, ?, NULL, ?, ?, ?, 'posted', ?)`,
    )
    .run(shopId, cleanAmount, cleanCategory, cleanNote, when, nowIso(), reqId);

  return {
    id: res.lastInsertRowid,
    type: 'expense',
    amountPaise: cleanAmount,
    category: cleanCategory,
    note: cleanNote,
    occurredAt: when,
    status: 'posted',
    deduplicated: false,
  };
}

export function listTransactions(shopId, { from, to, type, customerId, productId, limit = 100 } = {}) {
  const conditions = [`t.shop_id = ?`];
  const params = [shopId];

  if (type && ['sale', 'expense', 'credit', 'payment', 'reversal'].includes(type)) {
    conditions.push(`t.type = ?`);
    params.push(type);
  }
  if (customerId) {
    conditions.push(`t.customer_id = ?`);
    params.push(parseId(customerId, 'customerId'));
  }
  if (productId) {
    const pid = parseId(productId, 'productId');
    conditions.push(`EXISTS (SELECT 1 FROM transaction_items ti WHERE ti.transaction_id = t.id AND ti.product_id = ?)`);
    params.push(pid);
  }
  if (from) {
    const ms = Date.parse(String(from));
    if (Number.isNaN(ms)) throw badRequest('Invalid "from" date filter', { from: 'invalid' });
    conditions.push(`t.occurred_at >= ?`);
    params.push(new Date(ms).toISOString());
  }
  if (to) {
    const ms = Date.parse(String(to));
    if (Number.isNaN(ms)) throw badRequest('Invalid "to" date filter', { to: 'invalid' });
    conditions.push(`t.occurred_at <= ?`);
    params.push(new Date(ms).toISOString());
  }

  const whereClause = `WHERE ${conditions.join(' AND ')}`;
  const cap = Math.min(250, Math.max(1, Number(limit) || 100));

  return db
    .prepare(
      `SELECT
         t.id,
         t.type,
         t.amount_paise AS amountPaise,
         t.category,
         t.customer_id AS customerId,
         c.name AS customerName,
         t.note,
         t.occurred_at AS occurredAt,
         t.created_at AS createdAt,
         t.status,
         t.reverses_id AS reversesId
       FROM transactions t
       LEFT JOIN customers c ON c.id = t.customer_id
       ${whereClause}
       ORDER BY t.occurred_at DESC, t.id DESC
       LIMIT ?`,
    )
    .all(...params, cap);
}

export function reverseTransaction(shopId, transactionId, reason = 'Manual reversal') {
  const id = parseId(transactionId, 'transactionId');
  const original = db.prepare(`SELECT * FROM transactions WHERE id = ? AND shop_id = ?`).get(id, shopId);
  if (!original) throw notFound('Transaction not found');
  if (original.type === 'reversal') {
    throw badRequest('Cannot reverse a reversal entry.');
  }
  if (original.status === 'reversed') {
    throw conflict('This transaction has already been reversed.', 'already_reversed');
  }

  const cleanReason = parseOptionalString(reason, 200) || 'Corrected / reversed';

  const runReversal = db.transaction(() => {
    db.prepare(`UPDATE transactions SET status = 'reversed' WHERE id = ? AND shop_id = ?`).run(id, shopId);

    const revRes = db
      .prepare(
        `INSERT INTO transactions (shop_id, type, amount_paise, category, customer_id, note, occurred_at, created_at, status, reverses_id)
         VALUES (?, 'reversal', ?, ?, ?, ?, ?, ?, 'posted', ?)`,
      )
      .run(
        shopId,
        original.amount_paise,
        original.category || 'Reversal',
        original.customer_id,
        `Reversal of #${id}: ${cleanReason}`,
        nowIso(),
        nowIso(),
        id,
      );

    const reversalId = revRes.lastInsertRowid;

    const movements = db
      .prepare(`SELECT product_id, quantity_delta FROM stock_movements WHERE transaction_id = ?`)
      .all(id);
    for (const mv of movements) {
      const restoreDelta = -mv.quantity_delta;
      if (restoreDelta !== 0) {
        db.prepare(`UPDATE products SET stock_qty = MAX(0, stock_qty + ?) WHERE id = ? AND shop_id = ?`).run(
          restoreDelta,
          mv.product_id,
          shopId,
        );
        db.prepare(
          `INSERT INTO stock_movements (product_id, quantity_delta, reason, transaction_id, occurred_at)
           VALUES (?, ?, 'adjustment', ?, ?)`,
        ).run(mv.product_id, restoreDelta, reversalId, nowIso());
      }
    }

    return reversalId;
  });

  const reversalId = runReversal();
  return {
    reversedTransactionId: id,
    reversalId,
    status: 'reversed',
    note: `Reversal of #${id}: ${cleanReason}`,
  };
}
