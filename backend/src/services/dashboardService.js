import { db } from '../db/database.js';
import { getPublicSettings } from './settingsService.js';

const RANGE_DAYS = { today: 1, '7d': 7, '30d': 30 };

function localDayKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function buildDaySeries(daysCount) {
  const list = [];
  const base = new Date();
  base.setHours(12, 0, 0, 0);
  for (let i = daysCount - 1; i >= 0; i -= 1) {
    const dt = new Date(base);
    dt.setDate(base.getDate() - i);
    list.push({
      day: localDayKey(dt),
      label: dt.toLocaleDateString('en-IN', { weekday: 'short' }),
      salesPaise: 0,
      expensesPaise: 0,
      cashCollectedPaise: 0,
    });
  }
  return list;
}

export function getDashboard(shopId, range = 'today') {
  const days = RANGE_DAYS[range] ?? 1;
  const dateClause =
    days === 1
      ? `date(t.occurred_at, 'localtime') = date('now', 'localtime')`
      : `date(t.occurred_at, 'localtime') >= date('now', 'localtime', '-${days - 1} days')`;

  const totals = db
    .prepare(
      `SELECT
         COALESCE(SUM(CASE WHEN t.type IN ('sale', 'credit') THEN t.amount_paise ELSE 0 END), 0) AS salesPaise,
         COALESCE(SUM(CASE WHEN t.type = 'sale' THEN t.amount_paise ELSE 0 END), 0) AS cashSalesPaise,
         COALESCE(SUM(CASE WHEN t.type = 'credit' THEN t.amount_paise ELSE 0 END), 0) AS creditSalesPaise,
         COALESCE(SUM(CASE WHEN t.type IN ('sale', 'payment') THEN t.amount_paise ELSE 0 END), 0) AS cashCollectedPaise,
         COALESCE(SUM(CASE WHEN t.type = 'expense' THEN t.amount_paise ELSE 0 END), 0) AS expensesPaise
       FROM transactions t
       WHERE t.shop_id = ? AND t.status = 'posted' AND ${dateClause}`,
    )
    .get(shopId);

  const todayVsYesterday = db
    .prepare(
      `SELECT
         COALESCE(SUM(CASE WHEN date(occurred_at, 'localtime') = date('now', 'localtime') AND type IN ('sale', 'credit') THEN amount_paise ELSE 0 END), 0) AS todaySales,
         COALESCE(SUM(CASE WHEN date(occurred_at, 'localtime') = date('now', 'localtime', '-1 days') AND type IN ('sale', 'credit') THEN amount_paise ELSE 0 END), 0) AS yesterdaySales
       FROM transactions
       WHERE shop_id = ? AND status = 'posted'`,
    )
    .get(shopId);

  const salesTrendPct =
    todayVsYesterday.yesterdaySales > 0
      ? Math.round(
          ((todayVsYesterday.todaySales - todayVsYesterday.yesterdaySales) /
            todayVsYesterday.yesterdaySales) *
            100,
        )
      : null;

  const cogsStats = db
    .prepare(
      `SELECT
         COALESCE(SUM(CASE WHEN ti.cost_price_paise IS NOT NULL THEN ti.quantity * ti.cost_price_paise ELSE 0 END), 0) AS cogsPaise,
         COUNT(ti.id) AS itemLines,
         COUNT(CASE WHEN ti.cost_price_paise IS NOT NULL THEN 1 END) AS itemLinesWithCost
       FROM transaction_items ti
       JOIN transactions t ON t.id = ti.transaction_id
       WHERE t.shop_id = ? AND t.status = 'posted' AND t.type IN ('sale', 'credit') AND ${dateClause}`,
    )
    .get(shopId);

  const operatingSurplusPaise = totals.salesPaise - totals.expensesPaise;
  const hasFullCogs = cogsStats.itemLines > 0 && cogsStats.itemLines === cogsStats.itemLinesWithCost;
  const estimatedNetPaise = hasFullCogs
    ? totals.salesPaise - cogsStats.cogsPaise - totals.expensesPaise
    : operatingSurplusPaise;

  const profitSummary = {
    amountPaise: estimatedNetPaise,
    operatingSurplusPaise,
    cogsPaise: cogsStats.cogsPaise,
    isEstimate: !hasFullCogs,
    label: hasFullCogs ? 'Estimated Profit (Sales - COGS - Expenses)' : 'Estimated Operating Surplus (Sales - Expenses)',
    formulaExplanation: hasFullCogs
      ? 'Sales minus recorded item cost of goods sold and shop expenses.'
      : 'Total sales minus shop expenses. Cost of goods (COGS) is not recorded for every sale, so this is an operating surplus estimate rather than true net profit.',
  };

  const outstandingRow = db
    .prepare(
      `SELECT COALESCE(SUM(balance), 0) AS totalDuePaise
       FROM (
         SELECT
           COALESCE(SUM(CASE WHEN l.direction = 'credit' THEN l.amount_paise ELSE 0 END), 0)
           - COALESCE(SUM(CASE WHEN l.direction = 'payment' THEN l.amount_paise ELSE 0 END), 0) AS balance
         FROM ledger_entries l
         JOIN transactions t ON t.id = l.transaction_id
         WHERE t.shop_id = ? AND t.status = 'posted'
         GROUP BY l.customer_id
       )
       WHERE balance > 0`,
    )
    .get(shopId);

  const weekUdhaarRow = db
    .prepare(
      `SELECT COALESCE(SUM(l.amount_paise), 0) AS weekCreditPaise
       FROM ledger_entries l
       JOIN transactions t ON t.id = l.transaction_id
       WHERE t.shop_id = ?
         AND t.status = 'posted'
         AND l.direction = 'credit'
         AND date(l.occurred_at, 'localtime') >= date('now', 'localtime', '-6 days')`,
    )
    .get(shopId);

  const productStats = db
    .prepare(
      `SELECT
         COUNT(*) AS totalProducts,
         SUM(CASE WHEN stock_qty <= low_stock_threshold THEN 1 ELSE 0 END) AS lowStockCount
       FROM products
       WHERE shop_id = ? AND active = 1`,
    )
    .get(shopId);

  const lowStockProducts = db
    .prepare(
      `SELECT id, name, unit, stock_qty AS stockQty, low_stock_threshold AS lowStockThreshold,
              selling_price_paise AS sellingPricePaise
       FROM products
       WHERE shop_id = ? AND active = 1 AND stock_qty <= low_stock_threshold
       ORDER BY stock_qty ASC, LOWER(name) ASC
       LIMIT 8`,
    )
    .all(shopId);

  const pendingReminders = db
    .prepare(
      `SELECT id, title, due_at AS dueAt, completed_at AS completedAt, created_at AS createdAt
       FROM reminders
       WHERE shop_id = ? AND completed_at IS NULL
       ORDER BY CASE WHEN due_at IS NULL THEN 1 ELSE 0 END, due_at ASC, id DESC`,
    )
    .all(shopId);

  const trendDaysCount = range === '30d' ? 30 : 7;
  const series = buildDaySeries(trendDaysCount);
  const seriesMap = new Map(series.map((d) => [d.day, d]));

  const dailyRows = db
    .prepare(
      `SELECT
         date(occurred_at, 'localtime') AS day,
         COALESCE(SUM(CASE WHEN type IN ('sale', 'credit') THEN amount_paise ELSE 0 END), 0) AS salesPaise,
         COALESCE(SUM(CASE WHEN type = 'expense' THEN amount_paise ELSE 0 END), 0) AS expensesPaise,
         COALESCE(SUM(CASE WHEN type IN ('sale', 'payment') THEN amount_paise ELSE 0 END), 0) AS cashCollectedPaise
       FROM transactions
       WHERE shop_id = ?
         AND status = 'posted'
         AND date(occurred_at, 'localtime') >= date('now', 'localtime', '-${trendDaysCount - 1} days')
       GROUP BY date(occurred_at, 'localtime')`,
    )
    .all(shopId);

  for (const row of dailyRows) {
    const slot = seriesMap.get(row.day);
    if (slot) {
      slot.salesPaise = row.salesPaise;
      slot.expensesPaise = row.expensesPaise;
      slot.cashCollectedPaise = row.cashCollectedPaise;
    }
  }

  const recentTransactions = db
    .prepare(
      `SELECT t.id, t.type, t.amount_paise AS amountPaise, t.category,
              t.customer_id AS customerId, c.name AS customerName,
              t.note, t.occurred_at AS occurredAt, t.status
       FROM transactions t
       LEFT JOIN customers c ON c.id = t.customer_id
       WHERE t.shop_id = ?
       ORDER BY t.occurred_at DESC, t.id DESC
       LIMIT 8`,
    )
    .all(shopId);

  const settings = getPublicSettings(shopId);

  return {
    range,
    shopName: settings.shopName,
    isDemoData: settings.isDemoData,
    todaySalesPaise: todayVsYesterday.todaySales,
    salesTrendPct,
    salesPaise: totals.salesPaise,
    cashSalesPaise: totals.cashSalesPaise,
    creditSalesPaise: totals.creditSalesPaise,
    cashCollectedPaise: totals.cashCollectedPaise,
    expensesPaise: totals.expensesPaise,
    profitSummary,
    outstandingUdhaarPaise: outstandingRow.totalDuePaise,
    thisWeekUdhaarPaise: weekUdhaarRow.weekCreditPaise,
    totalProducts: productStats.totalProducts || 0,
    lowStockCount: productStats.lowStockCount || 0,
    lowStockProducts,
    pendingRemindersCount: pendingReminders.length,
    pendingReminders,
    dailyTrend: series,
    recentTransactions,
  };
}
