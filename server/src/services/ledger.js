import { db } from '../db.js';
import { unprocessable } from '../lib/http.js';
import { integer, isoDate, optionalText, paise } from '../lib/validate.js';
import { balanceOf, getCustomer } from './customers.js';
import { insertTransaction } from './transaction-store.js';

export function creditSale(body) {
  const customerId = integer(body.customerId, 'customerId', { min: 1 });
  const amountPaise = paise(body.amountPaise, 'amountPaise');
  const occurredAt = isoDate(body.occurredAt, 'occurredAt');
  const note = optionalText(body.note, 'note', { max: 300 });

  const customer = getCustomer(customerId);

  const save = db.transaction(() => {
    const transactionId = insertTransaction({
      type: 'credit',
      amountPaise,
      customerId,
      note,
      occurredAt,
    });
    db.prepare(
      `INSERT INTO ledger_entries (customer_id, transaction_id, direction, amount_paise, occurred_at, note)
       VALUES (?, ?, 'credit', ?, ?, ?)`,
    ).run(customerId, transactionId, amountPaise, occurredAt, note);
    return transactionId;
  });

  const transactionId = save();
  return { transactionId, customer, balancePaise: balanceOf(customerId) };
}

export function payment(body) {
  const customerId = integer(body.customerId, 'customerId', { min: 1 });
  const amountPaise = paise(body.amountPaise, 'amountPaise');
  const occurredAt = isoDate(body.occurredAt, 'occurredAt');
  const note = optionalText(body.note, 'note', { max: 300 });

  const customer = getCustomer(customerId);
  const balance = balanceOf(customerId);

  if (balance <= 0) {
    throw unprocessable('This customer has no pending balance to pay.', {
      customerId: 'no outstanding balance',
    });
  }

  if (amountPaise > balance && body.allowOverpay !== true) {
    throw unprocessable(
      `Payment is more than the outstanding balance of ₹${(balance / 100).toFixed(2)}.`,
      { amountPaise: 'exceeds outstanding balance', balancePaise: balance },
    );
  }

  const save = db.transaction(() => {
    const transactionId = insertTransaction({
      type: 'payment',
      amountPaise,
      customerId,
      note,
      occurredAt,
    });
    db.prepare(
      `INSERT INTO ledger_entries (customer_id, transaction_id, direction, amount_paise, occurred_at, note)
       VALUES (?, ?, 'payment', ?, ?, ?)`,
    ).run(customerId, transactionId, amountPaise, occurredAt, note);
    return transactionId;
  });

  const transactionId = save();
  return { transactionId, customer, balancePaise: balanceOf(customerId) };
}
