import { db } from '../db.js';

const RANGE_DAYS = { today: 1, '7d': 7, '30d': 30 };

function rangeClause(days) {
  return days === 1
    ? `date(t.occurred_at, 'localtime') = date('now', 'localtime')`
    : `date(t.occurred_at, 'localtime') >= date('now', 'localtime', '-${days - 1} days')`;
}

function lastDays(count) {
  const out = [];
  const base = new Date();
  base.setHours(12, 0, 0, 0);
  for (let i = count - 1; i >= 0; i -= 1) {
    const day = new Date(base);
    day.setDate(base.getDate() - i);
    out.push(day.toISOString().slice(0, 10));
  }
  return out;
}

export function getDashboard(range = 'today') {
  const days = RANGE_DAYS[range] ?? 1;
  const clause = rangeClause(days);

  const totals = db
    .prepare(
      `SELECT
         COALESCE(SUM(CASE WHEN t.type IN ('sale', 'credit') THEN t.amount_paise ELSE 0 END), 0) AS sales,
         COALESCE(SUM(CASE WHEN t.type = 'expense' THEN t.amount_paise ELSE 0 END), 0) AS expenses
       FROM transactions t
       WHERE t.status = 'posted' AND ${clause}`,
    )
    .get();

  const cogs = db
    .prepare(
      `SELECT COALESCE(SUM(ti.quantity * ti.cost_price_paise), 0) AS cogs
       FROM transaction_items ti
       JOIN transactions t ON t.id = ti.transaction_id
       WHERE t.status = 'posted'
         AND t.type IN ('sale', 'credit')
         AND ti.cost_price_paise IS NOT NULL
         AND ${clause}`,
    )
    .get().cogs;

  const pendingCredit = db
    .prepare(
      `SELECT COALESCE(SUM(CASE WHEN direction = 'credit' THEN amount_paise ELSE -amount_paise END), 0) AS total
       FROM ledger_entries`,
    )
    .get().total;

  const lowStock = db
    .prepare(
      `SELECT * FROM products
       WHERE active = 1 AND stock_qty <= low_stock_threshold
       ORDER BY stock_qty ASC, name COLLATE NOCASE
       LIMIT 6`,
    )
    .all()
    .map((row) => ({
      id: row.id,
      name: row.name,
      unit: row.unit,
      stockQty: row.stock_qty,
      lowStockThreshold: row.low_stock_threshold,
    }));

  const dues = db
    .prepare(
      `SELECT c.id, c.name,
              COALESCE(SUM(CASE WHEN le.direction = 'credit' THEN le.amount_paise ELSE -le.amount_paise END), 0) AS balance
       FROM customers c
       LEFT JOIN ledger_entries le ON le.customer_id = c.id
       WHERE c.archived_at IS NULL
       GROUP BY c.id
       HAVING balance > 0
       ORDER BY balance DESC
       LIMIT 5`,
    )
    .all()
    .map((row) => ({ customerId: row.id, name: row.name, balancePaise: row.balance }));

  const recent = db
    .prepare(
      `SELECT t.*, c.name AS customer_name
       FROM transactions t
       LEFT JOIN customers c ON c.id = t.customer_id
       WHERE t.type <> 'reversal'
       ORDER BY t.occurred_at DESC, t.id DESC
       LIMIT 6`,
    )
    .all()
    .map((row) => ({
      id: row.id,
      type: row.type,
      amountPaise: row.amount_paise,
      category: row.category,
      customerName: row.customer_name,
      note: row.note,
      occurredAt: row.occurred_at,
      status: row.status,
    }));

  const trendDays = days === 30 ? 30 : 7;
  const trendRows = db
    .prepare(
      `SELECT date(t.occurred_at, 'localtime') AS day,
              COALESCE(SUM(CASE WHEN t.type IN ('sale', 'credit') THEN t.amount_paise ELSE 0 END), 0) AS sales,
              COALESCE(SUM(CASE WHEN t.type = 'expense' THEN t.amount_paise ELSE 0 END), 0) AS expenses
       FROM transactions t
       WHERE t.status = 'posted' AND ${rangeClause(trendDays)}
       GROUP BY day`,
    )
    .all();

  const byDay = new Map(trendRows.map((row) => [row.day, row]));
  const trend = lastDays(trendDays).map((day) => {
    const row = byDay.get(day);
    return {
      date: day,
      salesPaise: row ? row.sales : 0,
      expensesPaise: row ? row.expenses : 0,
    };
  });

  const upcoming = db
    .prepare(
      `SELECT * FROM reminders
       WHERE completed_at IS NULL
       ORDER BY (due_at IS NULL), due_at ASC, id DESC
       LIMIT 3`,
    )
    .all()
    .map((row) => ({
      id: row.id,
      title: row.title,
      dueAt: row.due_at,
      completed: false,
    }));

  const pendingReminders = db
    .prepare('SELECT COUNT(*) AS count FROM reminders WHERE completed_at IS NULL')
    .get().count;

  const shopName =
    db.prepare(`SELECT value FROM settings WHERE key = 'shop_name'`).get()?.value ?? 'My Shop';

  return {
    range,
    shopName,
    salesPaise: totals.sales,
    expensesPaise: totals.expenses,
    cogsPaise: cogs,
    profitPaise: totals.sales - totals.expenses - cogs,
    pendingCreditPaise: pendingCredit,
    lowStock,
    dues,
    recent,
    trend,
    reminders: { pendingCount: pendingReminders, upcoming },
  };
}
