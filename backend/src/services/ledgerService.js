import { db, nowIso } from '../db/database.js';
import { badRequest, conflict, notFound } from '../utils/http.js';
import {
  convertQuantityIfCompatible,
  MAX_QUANTITY,
  parseId,
  parseIsoDateOrNow,
  parseNonNegativeInt,
  parseOptionalString,
  parsePositiveInt,
} from '../utils/validate.js';
import { customerBalancePaise } from './customersService.js';

function findExistingByRequestId(shopId, clientRequestId) {
  if (!clientRequestId) return null;
  return db
    .prepare(
      `SELECT id, type, amount_paise AS amountPaise, customer_id AS customerId, note, occurred_at AS occurredAt, status
       FROM transactions WHERE shop_id = ? AND client_request_id = ?`,
    )
    .get(shopId, clientRequestId);
}

export function recordCreditSale(shopId, { customerId, amountPaise, note, occurredAt, clientRequestId }) {
  const cleanCustomerId = parseId(customerId, 'customerId');
  const cleanAmount = parsePositiveInt(amountPaise, 'amountPaise');
  const cleanNote = parseOptionalString(note, 240) || 'Credit sale (Udhaar)';
  const when = parseIsoDateOrNow(occurredAt);
  const reqId = parseOptionalString(clientRequestId, 120);

  const duplicate = findExistingByRequestId(shopId, reqId);
  if (duplicate) {
    return {
      ...duplicate,
      balancePaise: customerBalancePaise(shopId, cleanCustomerId),
      deduplicated: true,
    };
  }

  const customer = db
    .prepare(`SELECT id, name FROM customers WHERE id = ? AND shop_id = ? AND archived_at IS NULL`)
    .get(cleanCustomerId, shopId);
  if (!customer) throw notFound('Customer not found');

  const write = db.transaction(() => {
    const createdAt = nowIso();
    const txRes = db
      .prepare(
        `INSERT INTO transactions (shop_id, type, amount_paise, category, customer_id, note, occurred_at, created_at, status, client_request_id)
         VALUES (?, 'credit', ?, 'Udhaar', ?, ?, ?, ?, 'posted', ?)`,
      )
      .run(shopId, cleanAmount, cleanCustomerId, cleanNote, when, createdAt, reqId);

    const txId = txRes.lastInsertRowid;
    db.prepare(
      `INSERT INTO ledger_entries (customer_id, transaction_id, direction, amount_paise, occurred_at, note)
       VALUES (?, ?, 'credit', ?, ?, ?)`,
    ).run(cleanCustomerId, txId, cleanAmount, when, cleanNote);

    return txId;
  });

  const transactionId = write();
  return {
    id: transactionId,
    type: 'credit',
    customerId: cleanCustomerId,
    customerName: customer.name,
    amountPaise: cleanAmount,
    note: cleanNote,
    occurredAt: when,
    balancePaise: customerBalancePaise(shopId, cleanCustomerId),
    deduplicated: false,
  };
}

export function recordCustomerPayment(
  shopId,
  { customerId, amountPaise, note, occurredAt, allowOverpayment = false, clientRequestId },
) {
  const cleanCustomerId = parseId(customerId, 'customerId');
  const cleanAmount = parsePositiveInt(amountPaise, 'amountPaise');
  const cleanNote = parseOptionalString(note, 240) || 'Udhaar payment received';
  const when = parseIsoDateOrNow(occurredAt);
  const reqId = parseOptionalString(clientRequestId, 120);

  const duplicate = findExistingByRequestId(shopId, reqId);
  if (duplicate) {
    return {
      ...duplicate,
      balancePaise: customerBalancePaise(shopId, cleanCustomerId),
      deduplicated: true,
    };
  }

  const customer = db
    .prepare(`SELECT id, name FROM customers WHERE id = ? AND shop_id = ? AND archived_at IS NULL`)
    .get(cleanCustomerId, shopId);
  if (!customer) throw notFound('Customer not found');

  const currentBalancePaise = customerBalancePaise(shopId, cleanCustomerId);
  if (cleanAmount > currentBalancePaise && !allowOverpayment) {
    const excessPaise = cleanAmount - currentBalancePaise;
    throw conflict(
      `Payment exceeds ${customer.name}'s outstanding balance of ₹${(currentBalancePaise / 100).toFixed(2)} by ₹${(excessPaise / 100).toFixed(2)}. Confirm overpayment explicitly to proceed.`,
      'overpayment_confirmation_required',
      {
        currentBalancePaise,
        excessPaise,
      },
    );
  }

  const noteWithOverpayment =
    cleanAmount > currentBalancePaise
      ? `${cleanNote} (Advance/overpayment recorded)`
      : cleanNote;

  const write = db.transaction(() => {
    const createdAt = nowIso();
    const txRes = db
      .prepare(
        `INSERT INTO transactions (shop_id, type, amount_paise, category, customer_id, note, occurred_at, created_at, status, client_request_id)
         VALUES (?, 'payment', ?, 'Udhaar Payment', ?, ?, ?, ?, 'posted', ?)`,
      )
      .run(shopId, cleanAmount, cleanCustomerId, noteWithOverpayment, when, createdAt, reqId);

    const txId = txRes.lastInsertRowid;
    db.prepare(
      `INSERT INTO ledger_entries (customer_id, transaction_id, direction, amount_paise, occurred_at, note)
       VALUES (?, ?, 'payment', ?, ?, ?)`,
    ).run(cleanCustomerId, txId, cleanAmount, when, noteWithOverpayment);

    return txId;
  });

  const transactionId = write();
  return {
    id: transactionId,
    type: 'payment',
    customerId: cleanCustomerId,
    customerName: customer.name,
    amountPaise: cleanAmount,
    note: noteWithOverpayment,
    occurredAt: when,
    previousBalancePaise: currentBalancePaise,
    balancePaise: customerBalancePaise(shopId, cleanCustomerId),
    overpaymentRecorded: cleanAmount > currentBalancePaise,
    deduplicated: false,
  };
}

/**
 * Record an itemized or lump-sum purchase with optional partial/full payment in one atomic DB transaction.
 * Keeps credit purchases (`credit` + `ledger_entries('credit')`) and payments (`payment` + `ledger_entries('payment')`)
 * strictly separate in history while computing remaining udhaar accurately.
 */
export function recordCompoundSaleAndPayment(
  shopId,
  {
    customerId = null,
    items = [],
    totalAmountPaise = null,
    paidAmountPaise = 0,
    discountPaise = 0,
    note = '',
    occurredAt = null,
    clientRequestId = null,
  },
) {
  const reqId = parseOptionalString(clientRequestId, 120);
  const existingDup = findExistingByRequestId(shopId, reqId);
  if (existingDup) {
    return {
      transactionId: existingDup.id,
      totalPaise: existingDup.amountPaise,
      paidPaise: 0,
      remainingBalancePaise: customerId ? customerBalancePaise(shopId, Number(customerId)) : 0,
      deduplicated: true,
    };
  }

  const cleanCustomerId = customerId ? parseId(customerId, 'customerId') : null;
  let customer = null;
  if (cleanCustomerId) {
    customer = db
      .prepare(`SELECT id, name FROM customers WHERE id = ? AND shop_id = ? AND archived_at IS NULL`)
      .get(cleanCustomerId, shopId);
    if (!customer) throw notFound('Customer not found');
  }

  const when = parseIsoDateOrNow(occurredAt);
  const cleanPaid = parseNonNegativeInt(paidAmountPaise ?? 0, 'paidAmountPaise');
  const cleanDiscount = parseNonNegativeInt(discountPaise ?? 0, 'discountPaise');

  const rawItems = Array.isArray(items) ? items : [];
  let computedSubtotalPaise = 0;
  const resolvedItems = [];

  for (const row of rawItems) {
    const qty = Number(row.quantity);
    if (!Number.isFinite(qty) || qty <= 0 || qty > MAX_QUANTITY) {
      throw badRequest('Each item quantity must be positive.', { items: 'invalid_quantity' });
    }
    const unitPricePaise = parsePositiveInt(row.unitPricePaise, 'items[].unitPricePaise');
    let product = null;
    let stockDeductQty = 0;

    if (row.productId) {
      const pid = parseId(row.productId, 'items[].productId');
      product = db.prepare(`SELECT * FROM products WHERE id = ? AND shop_id = ?`).get(pid, shopId);
      if (!product) throw notFound(`Product ${pid} not found`);

      const conv = convertQuantityIfCompatible(qty, row.unit || product.unit, product.unit);
      if (!conv.ok) {
        throw badRequest(conv.reason, { items: 'incompatible_unit' });
      }
      // Stored stock_qty is integer in product.unit; round whole-unit deduction if >0
      stockDeductQty = Math.round(conv.quantity);
      if (stockDeductQty > 0 && product.stock_qty < stockDeductQty) {
        throw conflict(
          `Insufficient stock for ${product.name}: available ${product.stock_qty} ${product.unit}, requested ${stockDeductQty}.`,
          'insufficient_stock',
        );
      }
    }

    const lineTotalPaise = Math.round(qty * unitPricePaise);
    computedSubtotalPaise += lineTotalPaise;
    resolvedItems.push({
      product,
      productName: product?.name || parseOptionalString(row.productName, 80) || 'Item',
      quantity: Math.max(1, Math.round(qty)),
      rawQty: qty,
      unit: row.unit || product?.unit || 'pcs',
      unitPricePaise,
      stockDeductQty,
    });
  }

  const netFromItems = Math.max(0, computedSubtotalPaise - cleanDiscount);
  const finalTotalPaise =
    totalAmountPaise !== null && totalAmountPaise !== undefined && totalAmountPaise !== ''
      ? parsePositiveInt(totalAmountPaise, 'totalAmountPaise')
      : parsePositiveInt(netFromItems, 'totalAmountPaise');

  if (!cleanCustomerId && cleanPaid < finalTotalPaise) {
    throw badRequest('Select a customer account to record unpaid/credit balance.', {
      customerId: 'required_for_credit',
    });
  }

  const cleanNote =
    parseOptionalString(note, 240) ||
    (resolvedItems.length > 0
      ? resolvedItems.map((i) => `${i.productName} ${i.rawQty} ${i.unit}`).join(', ')
      : 'Shop purchase');

  const writeAll = db.transaction(() => {
    const createdAt = nowIso();
    const isFullCashWithoutCredit = !cleanCustomerId || cleanPaid >= finalTotalPaise;
    const txType = cleanCustomerId && !isFullCashWithoutCredit ? 'credit' : 'sale';

    const saleRes = db
      .prepare(
        `INSERT INTO transactions (shop_id, type, amount_paise, category, customer_id, note, occurred_at, created_at, status, client_request_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'posted', ?)`,
      )
      .run(
        shopId,
        txType,
        finalTotalPaise,
        txType === 'credit' ? 'Udhaar' : 'Counter Sales',
        cleanCustomerId,
        cleanNote,
        when,
        createdAt,
        reqId,
      );

    const saleTxId = saleRes.lastInsertRowid;

    for (const item of resolvedItems) {
      db.prepare(
        `INSERT INTO transaction_items (transaction_id, product_id, quantity, unit_price_paise, cost_price_paise)
         VALUES (?, ?, ?, ?, ?)`,
      ).run(
        saleTxId,
        item.product?.id ?? null,
        item.quantity,
        item.unitPricePaise,
        item.product?.cost_price_paise ?? null,
      );

      if (item.product && item.stockDeductQty > 0) {
        db.prepare(`UPDATE products SET stock_qty = stock_qty - ? WHERE id = ? AND shop_id = ?`).run(
          item.stockDeductQty,
          item.product.id,
          shopId,
        );
        db.prepare(
          `INSERT INTO stock_movements (product_id, quantity_delta, reason, transaction_id, occurred_at)
           VALUES (?, ?, 'sale', ?, ?)`,
        ).run(item.product.id, -item.stockDeductQty, saleTxId, when);
      }
    }

    let paymentTxId = null;

    if (cleanCustomerId && txType === 'credit') {
      db.prepare(
        `INSERT INTO ledger_entries (customer_id, transaction_id, direction, amount_paise, occurred_at, note)
         VALUES (?, ?, 'credit', ?, ?, ?)`,
      ).run(cleanCustomerId, saleTxId, finalTotalPaise, when, cleanNote);

      if (cleanPaid > 0) {
        const payRes = db
          .prepare(
            `INSERT INTO transactions (shop_id, type, amount_paise, category, customer_id, note, occurred_at, created_at, status)
             VALUES (?, 'payment', ?, 'Udhaar Payment', ?, ?, ?, ?, 'posted')`,
          )
          .run(shopId, cleanPaid, cleanCustomerId, `Initial payment for: ${cleanNote}`, when, createdAt);
        paymentTxId = payRes.lastInsertRowid;
        db.prepare(
          `INSERT INTO ledger_entries (customer_id, transaction_id, direction, amount_paise, occurred_at, note)
           VALUES (?, ?, 'payment', ?, ?, ?)`,
        ).run(cleanCustomerId, paymentTxId, cleanPaid, when, `Initial payment for: ${cleanNote}`);
      }
    }

    return { saleTxId, paymentTxId, txType };
  });

  const saved = writeAll();
  const nextBalance = cleanCustomerId ? customerBalancePaise(shopId, cleanCustomerId) : 0;

  return {
    transactionId: saved.saleTxId,
    paymentTransactionId: saved.paymentTxId,
    type: saved.txType,
    customerId: cleanCustomerId,
    customerName: customer?.name || null,
    totalPaise: finalTotalPaise,
    paidPaise: cleanPaid,
    remainingAddedPaise: Math.max(0, finalTotalPaise - cleanPaid),
    customerBalancePaise: nextBalance,
    deduplicated: false,
  };
}
