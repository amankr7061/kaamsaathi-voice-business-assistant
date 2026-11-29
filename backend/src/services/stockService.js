import { db, nowIso } from '../db/database.js';
import { badRequest, conflict, notFound } from '../utils/http.js';
import {
  MAX_QUANTITY,
  parseId,
  parseIsoDateOrNow,
  parseNonNegativeInt,
  parseOptionalString,
  parsePositiveInt,
  parseUnit,
} from '../utils/validate.js';

const ALLOWED_REASONS = new Set(['opening_stock', 'purchase', 'restock', 'sale', 'wastage', 'adjustment']);

export function listProducts(shopId, { includeInactive = false, search = '' } = {}) {
  const q = `%${String(search || '').trim().toLowerCase()}%`;
  const rows = db
    .prepare(
      `SELECT
         id,
         name,
         unit,
         selling_price_paise AS sellingPricePaise,
         cost_price_paise AS costPricePaise,
         stock_qty AS stockQty,
         low_stock_threshold AS lowStockThreshold,
         active
       FROM products
       WHERE shop_id = ?
         AND (${includeInactive ? '1=1' : 'active = 1'})
         AND LOWER(name) LIKE ?
       ORDER BY (CASE WHEN stock_qty <= low_stock_threshold THEN 0 ELSE 1 END), LOWER(name) ASC`,
    )
    .all(shopId, q);

  return rows.map((item) => ({
    ...item,
    isLowStock: item.stockQty <= item.lowStockThreshold,
  }));
}

export function createProduct(
  shopId,
  { name, unit = 'pcs', sellingPricePaise, costPricePaise = null, stockQty = 0, lowStockThreshold = 5 },
) {
  const cleanName = typeof name === 'string' ? name.trim() : '';
  if (!cleanName || cleanName.length < 2) {
    throw badRequest('Product name must be at least 2 characters.', { name: 'required' });
  }
  const cleanUnit = parseUnit(unit);
  const cleanSell = parseNonNegativeInt(sellingPricePaise ?? 0, 'sellingPricePaise');
  const cleanCost =
    costPricePaise === null || costPricePaise === undefined || costPricePaise === ''
      ? null
      : parseNonNegativeInt(costPricePaise, 'costPricePaise');
  const cleanQty = parseNonNegativeInt(stockQty ?? 0, 'stockQty', MAX_QUANTITY);
  const cleanThreshold = parseNonNegativeInt(lowStockThreshold ?? 5, 'lowStockThreshold', MAX_QUANTITY);

  const create = db.transaction(() => {
    const res = db
      .prepare(
        `INSERT INTO products (shop_id, name, unit, selling_price_paise, cost_price_paise, stock_qty, low_stock_threshold, active)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1)`,
      )
      .run(shopId, cleanName, cleanUnit, cleanSell, cleanCost, cleanQty, cleanThreshold);

    const productId = res.lastInsertRowid;
    if (cleanQty > 0) {
      db.prepare(
        `INSERT INTO stock_movements (product_id, quantity_delta, reason, transaction_id, occurred_at)
         VALUES (?, ?, 'opening_stock', NULL, ?)`,
      ).run(productId, cleanQty, nowIso());
    }
    return productId;
  });

  const id = create();
  return db
    .prepare(
      `SELECT id, name, unit, selling_price_paise AS sellingPricePaise, cost_price_paise AS costPricePaise,
              stock_qty AS stockQty, low_stock_threshold AS lowStockThreshold, active
       FROM products WHERE id = ? AND shop_id = ?`,
    )
    .get(id, shopId);
}

export function updateProduct(shopId, id, payload) {
  const productId = parseId(id, 'productId');
  const existing = db.prepare(`SELECT * FROM products WHERE id = ? AND shop_id = ?`).get(productId, shopId);
  if (!existing) throw notFound('Product not found');

  const name = payload.name !== undefined ? String(payload.name).trim() : existing.name;
  if (!name || name.length < 2) {
    throw badRequest('Product name must be at least 2 characters.', { name: 'invalid' });
  }

  const unit = payload.unit !== undefined ? parseUnit(payload.unit) : existing.unit;
  const sellingPricePaise =
    payload.sellingPricePaise !== undefined
      ? parseNonNegativeInt(payload.sellingPricePaise, 'sellingPricePaise')
      : existing.selling_price_paise;
  const costPricePaise =
    payload.costPricePaise !== undefined
      ? payload.costPricePaise === null || payload.costPricePaise === ''
        ? null
        : parseNonNegativeInt(payload.costPricePaise, 'costPricePaise')
      : existing.cost_price_paise;
  const lowStockThreshold =
    payload.lowStockThreshold !== undefined
      ? parseNonNegativeInt(payload.lowStockThreshold, 'lowStockThreshold', MAX_QUANTITY)
      : existing.low_stock_threshold;
  const active = payload.active !== undefined ? (payload.active ? 1 : 0) : existing.active;

  db.prepare(
    `UPDATE products
     SET name = ?, unit = ?, selling_price_paise = ?, cost_price_paise = ?, low_stock_threshold = ?, active = ?
     WHERE id = ? AND shop_id = ?`,
  ).run(name, unit, sellingPricePaise, costPricePaise, lowStockThreshold, active, productId, shopId);

  return db
    .prepare(
      `SELECT id, name, unit, selling_price_paise AS sellingPricePaise, cost_price_paise AS costPricePaise,
              stock_qty AS stockQty, low_stock_threshold AS lowStockThreshold, active
       FROM products WHERE id = ? AND shop_id = ?`,
    )
    .get(productId, shopId);
}

export function listStockMovements(shopId, productId = null, limit = 60) {
  const cap = Math.min(200, Math.max(1, Number(limit) || 60));
  if (productId) {
    const pid = parseId(productId, 'productId');
    return db
      .prepare(
        `SELECT sm.id, sm.product_id AS productId, p.name AS productName, p.unit,
                sm.quantity_delta AS quantityDelta, sm.reason, sm.transaction_id AS transactionId,
                sm.occurred_at AS occurredAt
         FROM stock_movements sm
         JOIN products p ON p.id = sm.product_id
         WHERE p.shop_id = ? AND sm.product_id = ?
         ORDER BY sm.occurred_at DESC, sm.id DESC
         LIMIT ?`,
      )
      .all(shopId, pid, cap);
  }

  return db
    .prepare(
      `SELECT sm.id, sm.product_id AS productId, p.name AS productName, p.unit,
              sm.quantity_delta AS quantityDelta, sm.reason, sm.transaction_id AS transactionId,
              sm.occurred_at AS occurredAt
       FROM stock_movements sm
       JOIN products p ON p.id = sm.product_id
       WHERE p.shop_id = ?
       ORDER BY sm.occurred_at DESC, sm.id DESC
       LIMIT ?`,
    )
    .all(shopId, cap);
}

export function recordStockMovement(
  shopId,
  {
    productId,
    quantityDelta,
    reason = 'adjustment',
    occurredAt,
    recordSale = false,
    saleAmountPaise = null,
    note = null,
    clientRequestId = null,
  },
) {
  const pid = parseId(productId, 'productId');
  const delta = Number(quantityDelta);
  if (!Number.isInteger(delta) || delta === 0 || Math.abs(delta) > MAX_QUANTITY) {
    throw badRequest('quantityDelta must be a non-zero integer within valid limits.', { quantityDelta: 'invalid' });
  }
  const cleanReason = ALLOWED_REASONS.has(reason) ? reason : 'adjustment';
  const when = parseIsoDateOrNow(occurredAt);
  const reqId = parseOptionalString(clientRequestId, 120);

  if (reqId) {
    const dup = db
      .prepare(`SELECT id, type, amount_paise AS amountPaise, note, occurred_at AS occurredAt FROM transactions WHERE shop_id = ? AND client_request_id = ?`)
      .get(shopId, reqId);
    if (dup) {
      const currentProd = db.prepare(`SELECT stock_qty AS stockQty FROM products WHERE id = ? AND shop_id = ?`).get(pid, shopId);
      return { transaction: dup, stockQty: currentProd?.stockQty ?? 0, deduplicated: true };
    }
  }

  const product = db.prepare(`SELECT * FROM products WHERE id = ? AND shop_id = ?`).get(pid, shopId);
  if (!product) throw notFound('Product not found');

  const nextQty = product.stock_qty + delta;
  if (nextQty < 0) {
    throw conflict(
      `Insufficient stock for ${product.name}: available ${product.stock_qty} ${product.unit}, cannot deduct ${Math.abs(delta)}.`,
      'insufficient_stock',
      { available: product.stock_qty, requested: Math.abs(delta) },
    );
  }

  const execute = db.transaction(() => {
    let txId = null;
    if (delta < 0 && recordSale) {
      const qtySold = Math.abs(delta);
      const computedPaise =
        saleAmountPaise !== null && saleAmountPaise !== undefined
          ? parsePositiveInt(saleAmountPaise, 'saleAmountPaise')
          : qtySold * product.selling_price_paise;
      if (computedPaise <= 0) {
        throw badRequest('Sale amount must be greater than zero.', { saleAmountPaise: 'required' });
      }
      const saleNote = parseOptionalString(note, 240) || `${product.name} × ${qtySold} ${product.unit}`;
      const txRes = db
        .prepare(
          `INSERT INTO transactions (shop_id, type, amount_paise, category, customer_id, note, occurred_at, created_at, status, client_request_id)
           VALUES (?, 'sale', ?, 'Counter Sales', NULL, ?, ?, ?, 'posted', ?)`,
        )
        .run(shopId, computedPaise, saleNote, when, nowIso(), reqId);
      txId = txRes.lastInsertRowid;

      db.prepare(
        `INSERT INTO transaction_items (transaction_id, product_id, quantity, unit_price_paise, cost_price_paise)
         VALUES (?, ?, ?, ?, ?)`,
      ).run(txId, pid, qtySold, Math.round(computedPaise / qtySold), product.cost_price_paise);
    }

    db.prepare(`UPDATE products SET stock_qty = ? WHERE id = ? AND shop_id = ?`).run(nextQty, pid, shopId);

    const mvRes = db
      .prepare(
        `INSERT INTO stock_movements (product_id, quantity_delta, reason, transaction_id, occurred_at)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .run(pid, delta, cleanReason, txId, when);

    return { movementId: mvRes.lastInsertRowid, transactionId: txId };
  });

  const result = execute();
  return {
    id: result.movementId,
    productId: pid,
    productName: product.name,
    unit: product.unit,
    quantityDelta: delta,
    stockQty: nextQty,
    reason: cleanReason,
    transactionId: result.transactionId,
    occurredAt: when,
    deduplicated: false,
  };
}
