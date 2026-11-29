import { db, nowIso } from '../db/database.js';
import { conflict, notFound } from '../utils/http.js';
import {
  parseId,
  parseIsoDateOrNow,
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
