import { db } from '../db/database.js';
import { parseId } from '../utils/validate.js';

export function getProductWiseSales(shopId, days = 7) {
  const safeDays = Math.min(90, Math.max(1, Number(days) || 7));
  return db
    .prepare(
      `SELECT
         p.id AS productId,
         p.name AS productName,
         p.unit,
         COALESCE(SUM(ti.quantity), 0) AS totalQuantity,
         COALESCE(SUM(ti.quantity * ti.unit_price_paise), 0) AS totalRevenuePaise
       FROM transaction_items ti
       JOIN transactions t ON t.id = ti.transaction_id
       JOIN products p ON p.id = ti.product_id
       WHERE t.shop_id = ?
         AND t.status = 'posted'
         AND t.type IN ('sale', 'credit')
         AND date(t.occurred_at, 'localtime') >= date('now', 'localtime', ?)
       GROUP BY p.id
       ORDER BY totalRevenuePaise DESC`,
    )
    .all(shopId, `-${safeDays - 1} days`);
}

export function getCustomerPaymentsInDays(shopId, customerId, days = 7) {
  const cid = parseId(customerId, 'customerId');
  const safeDays = Math.min(90, Math.max(1, Number(days) || 7));
  const row = db
    .prepare(
      `SELECT
         COUNT(*) AS paymentCount,
         COALESCE(SUM(l.amount_paise), 0) AS totalPaidPaise
       FROM ledger_entries l
       JOIN transactions t ON t.id = l.transaction_id
       WHERE t.shop_id = ?
         AND l.customer_id = ?
         AND l.direction = 'payment'
         AND t.status = 'posted'
         AND date(l.occurred_at, 'localtime') >= date('now', 'localtime', ?)`,
    )
    .get(shopId, cid, `-${safeDays - 1} days`);

  return row || { paymentCount: 0, totalPaidPaise: 0 };
}

export function getPendingBalancesSummary(shopId) {
  return db
    .prepare(
      `SELECT
         c.id,
         c.name,
         c.phone,
         (COALESCE(SUM(CASE WHEN t.status = 'posted' AND l.direction = 'credit' THEN l.amount_paise ELSE 0 END), 0)
          - COALESCE(SUM(CASE WHEN t.status = 'posted' AND l.direction = 'payment' THEN l.amount_paise ELSE 0 END), 0)) AS balancePaise
       FROM customers c
       LEFT JOIN ledger_entries l ON l.customer_id = c.id
       LEFT JOIN transactions t ON t.id = l.transaction_id AND t.shop_id = c.shop_id
       WHERE c.shop_id = ? AND c.archived_at IS NULL
       GROUP BY c.id
       HAVING balancePaise > 0
       ORDER BY balancePaise DESC`,
    )
    .all(shopId);
}

export function getDailyPaymentsReceived(shopId, days = 1) {
  const clause =
    days <= 1
      ? `date(t.occurred_at, 'localtime') = date('now', 'localtime')`
      : `date(t.occurred_at, 'localtime') >= date('now', 'localtime', '-${Math.min(90, days) - 1} days')`;

  const totals = db
    .prepare(
      `SELECT
         COUNT(*) AS count,
         COALESCE(SUM(t.amount_paise), 0) AS totalPaidPaise
       FROM transactions t
       WHERE t.shop_id = ? AND t.status = 'posted' AND t.type = 'payment' AND ${clause}`,
    )
    .get(shopId);

  const items = db
    .prepare(
      `SELECT t.id, t.amount_paise AS amountPaise, t.occurred_at AS occurredAt, c.name AS customerName, t.note
       FROM transactions t
       LEFT JOIN customers c ON c.id = t.customer_id
       WHERE t.shop_id = ? AND t.status = 'posted' AND t.type = 'payment' AND ${clause}
       ORDER BY t.occurred_at DESC`,
    )
    .all(shopId);

  return { ...totals, items };
}
