import { db, nowIso } from '../db.js';
import { badRequest, notFound } from '../lib/http.js';
import { integer, isoDate, nonNegativePaise, text } from '../lib/validate.js';

export function mapProduct(row) {
  return {
    id: row.id,
    name: row.name,
    unit: row.unit,
    sellingPricePaise: row.selling_price_paise,
    costPricePaise: row.cost_price_paise,
    stockQty: row.stock_qty,
    lowStockThreshold: row.low_stock_threshold,
    active: Boolean(row.active),
    lowStock: row.stock_qty <= row.low_stock_threshold,
  };
}

export function listProducts({ query = '', lowStockOnly = false } = {}) {
  const where = ['active = 1'];
  const params = [];
  if (query) {
    where.push('name LIKE ?');
    params.push(`%${query}%`);
  }
  if (lowStockOnly) where.push('stock_qty <= low_stock_threshold');

  return db
    .prepare(`SELECT * FROM products WHERE ${where.join(' AND ')} ORDER BY name COLLATE NOCASE`)
    .all(...params)
    .map(mapProduct);
}

export function getProduct(id) {
  const row = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
  if (!row) throw notFound('Product not found');
  return mapProduct(row);
}

export function applyStock(productId, delta, reason, transactionId, occurredAt) {
  db.prepare('UPDATE products SET stock_qty = stock_qty + ? WHERE id = ?').run(delta, productId);
  db.prepare(
    `INSERT INTO stock_movements (product_id, quantity_delta, reason, transaction_id, occurred_at)
     VALUES (?, ?, ?, ?, ?)`,
  ).run(productId, delta, reason, transactionId ?? null, occurredAt);
}

export function createProduct(body) {
  const name = text(body.name, 'name', { max: 80 });
  const unit = text(body.unit ?? 'pcs', 'unit', { max: 20 });
  const sellingPricePaise = nonNegativePaise(body.sellingPricePaise ?? 0, 'sellingPricePaise');
  const costPricePaise =
    body.costPricePaise === undefined || body.costPricePaise === null
      ? null
      : nonNegativePaise(body.costPricePaise, 'costPricePaise');
  const openingQty =
    body.stockQty === undefined || body.stockQty === null
      ? 0
      : integer(body.stockQty, 'stockQty', { min: 0, max: 1_000_000 });
  const lowStockThreshold =
    body.lowStockThreshold === undefined || body.lowStockThreshold === null
      ? 5
      : integer(body.lowStockThreshold, 'lowStockThreshold', { min: 0, max: 1_000_000 });

  const save = db.transaction(() => {
    const info = db
      .prepare(
        `INSERT INTO products
           (name, unit, selling_price_paise, cost_price_paise, stock_qty, low_stock_threshold)
         VALUES (?, ?, ?, ?, 0, ?)`,
      )
      .run(name, unit, sellingPricePaise, costPricePaise, lowStockThreshold);

    const id = Number(info.lastInsertRowid);
    if (openingQty > 0) applyStock(id, openingQty, 'opening', null, nowIso());
    return id;
  });

  return getProduct(save());
}

export function updateProduct(id, body) {
  const current = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
  if (!current) throw notFound('Product not found');

  const next = {
    name: body.name === undefined ? current.name : text(body.name, 'name', { max: 80 }),
    unit: body.unit === undefined ? current.unit : text(body.unit, 'unit', { max: 20 }),
    sellingPricePaise:
      body.sellingPricePaise === undefined
        ? current.selling_price_paise
        : nonNegativePaise(body.sellingPricePaise, 'sellingPricePaise'),
    costPricePaise:
      body.costPricePaise === undefined
        ? current.cost_price_paise
        : body.costPricePaise === null
          ? null
          : nonNegativePaise(body.costPricePaise, 'costPricePaise'),
    lowStockThreshold:
      body.lowStockThreshold === undefined
        ? current.low_stock_threshold
        : integer(body.lowStockThreshold, 'lowStockThreshold', { min: 0, max: 1_000_000 }),
    active: body.active === undefined ? current.active : body.active ? 1 : 0,
  };

  db.prepare(
    `UPDATE products
     SET name = ?, unit = ?, selling_price_paise = ?, cost_price_paise = ?,
         low_stock_threshold = ?, active = ?
     WHERE id = ?`,
  ).run(
    next.name,
    next.unit,
    next.sellingPricePaise,
    next.costPricePaise,
    next.lowStockThreshold,
    next.active,
    id,
  );

  return getProduct(id);
}

export function addStockMovement(body) {
  const productId = integer(body.productId, 'productId', { min: 1 });
  const quantityDelta = integer(body.quantityDelta, 'quantityDelta', {
    min: -1_000_000,
    max: 1_000_000,
  });
  if (quantityDelta === 0) {
    throw badRequest('Quantity change cannot be zero', { quantityDelta: 'must not be 0' });
  }
  const reason = text(body.reason ?? 'adjustment', 'reason', { max: 120 });
  const occurredAt = isoDate(body.occurredAt, 'occurredAt');

  const product = db.prepare('SELECT * FROM products WHERE id = ?').get(productId);
  if (!product) throw notFound('Product not found');

  const save = db.transaction(() => {
    applyStock(productId, quantityDelta, reason, null, occurredAt);
  });
  save();

  return getProduct(productId);
}

export function stockHistory(productId) {
  return db
    .prepare(
      `SELECT * FROM stock_movements WHERE product_id = ? ORDER BY occurred_at DESC, id DESC LIMIT 100`,
    )
    .all(productId)
    .map((row) => ({
      id: row.id,
      productId: row.product_id,
      quantityDelta: row.quantity_delta,
      reason: row.reason,
      transactionId: row.transaction_id,
      occurredAt: row.occurred_at,
    }));
}
