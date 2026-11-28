import { db, nowIso } from '../db.js';
import { badRequest, notFound, unprocessable } from '../lib/http.js';
import { integer, isoDate, nonNegativePaise, optionalText, paise, text } from '../lib/validate.js';
import { applyStock } from './stock.js';
import { insertTransaction, mapTransaction } from './transaction-store.js';

function normalizeItems(rawItems) {
  if (rawItems === undefined || rawItems === null) return [];
  if (!Array.isArray(rawItems)) throw badRequest('items must be a list');
  if (rawItems.length > 50) throw badRequest('A sale can have at most 50 item lines');

  return rawItems.map((raw, index) => {
    const productId = integer(raw.productId, `items[${index}].productId`, { min: 1 });
    const product = db.prepare('SELECT * FROM products WHERE id = ? AND active = 1').get(productId);
    if (!product) throw notFound(`Product ${productId} not found`);

    const quantity = integer(raw.quantity, `items[${index}].quantity`, { min: 1, max: 100_000 });
    const unitPricePaise = nonNegativePaise(
      raw.unitPricePaise === undefined ? product.selling_price_paise : raw.unitPricePaise,
      `items[${index}].unitPricePaise`,
    );

    return { productId, quantity, unitPricePaise, costPricePaise: product.cost_price_paise };
  });
}

export function recordSale(body) {
  const occurredAt = isoDate(body.occurredAt, 'occurredAt');
  const note = optionalText(body.note, 'note', { max: 300 });
  const items = normalizeItems(body.items);

  let amountPaise;
  if (items.length > 0) {
    const computed = items.reduce((sum, item) => sum + item.quantity * item.unitPricePaise, 0);
    if (body.amountPaise !== undefined && body.amountPaise !== computed) {
      throw badRequest('amountPaise does not match the item lines', {
        amountPaise: 'must equal the item total',
      });
    }
    amountPaise = computed;
    if (amountPaise <= 0) throw badRequest('Sale total must be greater than zero');
  } else {
    amountPaise = paise(body.amountPaise, 'amountPaise');
  }

  const save = db.transaction(() => {
    const transactionId = insertTransaction({ type: 'sale', amountPaise, note, occurredAt });
    for (const item of items) {
      db.prepare(
        `INSERT INTO transaction_items
           (transaction_id, product_id, quantity, unit_price_paise, cost_price_paise)
         VALUES (?, ?, ?, ?, ?)`,
      ).run(transactionId, item.productId, item.quantity, item.unitPricePaise, item.costPricePaise);
      applyStock(item.productId, -item.quantity, 'sale', transactionId, occurredAt);
    }
    return transactionId;
  });

  return { transactionId: save(), amountPaise };
}

export function recordExpense(body) {
  const amountPaise = paise(body.amountPaise, 'amountPaise');
  const category = text(body.category ?? 'General', 'category', { max: 60 });
  const occurredAt = isoDate(body.occurredAt, 'occurredAt');
  const note = optionalText(body.note, 'note', { max: 300 });

  const save = db.transaction(() =>
    insertTransaction({ type: 'expense', amountPaise, category, note, occurredAt }),
  );

  return { transactionId: save(), amountPaise };
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TYPES = new Set(['sale', 'expense', 'credit', 'payment', 'reversal']);

export function listTransactions({ from, to, type } = {}) {
  const where = [];
  const params = {};

  if (from) {
    if (!DATE_RE.test(from)) throw badRequest('from must be YYYY-MM-DD');
    where.push(`date(t.occurred_at, 'localtime') >= date(@from)`);
    params.from = from;
  }
  if (to) {
    if (!DATE_RE.test(to)) throw badRequest('to must be YYYY-MM-DD');
    where.push(`date(t.occurred_at, 'localtime') <= date(@to)`);
    params.to = to;
  }
  if (type) {
    if (!TYPES.has(type)) throw badRequest('Unknown transaction type');
    where.push('t.type = @type');
    params.type = type;
  }

  const sql = `
    SELECT t.*, c.name AS customer_name
    FROM transactions t
    LEFT JOIN customers c ON c.id = t.customer_id
    ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
    ORDER BY t.occurred_at DESC, t.id DESC
    LIMIT 200`;

  return db.prepare(sql).all(params).map(mapTransaction);
}

export function reverseTransaction(id) {
  const transaction = db.prepare('SELECT * FROM transactions WHERE id = ?').get(id);
  if (!transaction) throw notFound('Transaction not found');
  if (transaction.status !== 'posted') throw unprocessable('This transaction was already reversed');
  if (transaction.type === 'reversal') throw unprocessable('A reversal cannot be reversed');

  const save = db.transaction(() => {
    const reversalId = insertTransaction({
      type: 'reversal',
      amountPaise: transaction.amount_paise,
      category: transaction.category,
      customerId: transaction.customer_id,
      note: `Reversal of #${transaction.id}`,
      occurredAt: nowIso(),
      reversesId: transaction.id,
    });

    db.prepare(`UPDATE transactions SET status = 'reversed' WHERE id = ?`).run(transaction.id);

    const entry = db.prepare('SELECT * FROM ledger_entries WHERE transaction_id = ?').get(transaction.id);
    if (entry) {
      db.prepare(
        `INSERT INTO ledger_entries (customer_id, transaction_id, direction, amount_paise, occurred_at, note)
         VALUES (?, ?, ?, ?, ?, ?)`,
      ).run(
        entry.customer_id,
        reversalId,
        entry.direction === 'credit' ? 'payment' : 'credit',
        entry.amount_paise,
        nowIso(),
        `Reversal of #${transaction.id}`,
      );
    }

    const movements = db
      .prepare('SELECT * FROM stock_movements WHERE transaction_id = ?')
      .all(transaction.id);
    for (const movement of movements) {
      applyStock(
        movement.product_id,
        -movement.quantity_delta,
        'reversal',
        reversalId,
        nowIso(),
      );
    }

    return reversalId;
  });

  return { reversalId: save() };
}
