import test from 'node:test';
import assert from 'node:assert/strict';

process.env.DB_PATH = ':memory:';

const { migrate } = await import('../src/db.js');
const { createApp } = await import('../src/app.js');

migrate();
const server = createApp().listen(0);
await new Promise((resolve) => server.once('listening', resolve));
const base = `http://127.0.0.1:${server.address().port}/api`;

async function api(path, { method = 'GET', body } = {}) {
  const response = await fetch(base + path, {
    method,
    headers: body ? { 'content-type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = response.status === 204 ? null : await response.json();
  return { status: response.status, body: json };
}

test.after(() => new Promise((resolve) => server.close(resolve)));

test('health endpoint responds', async () => {
  const res = await api('/health');
  assert.equal(res.status, 200);
  assert.equal(res.body.ok, true);
});

test('creates a customer and records a credit sale exactly once', async () => {
  const created = await api('/customers', {
    method: 'POST',
    body: { name: 'Test Ramesh', phone: '99999 00000' },
  });
  assert.equal(created.status, 201);

  const sale = await api('/ledger/credit-sale', {
    method: 'POST',
    body: { customerId: created.body.id, amountPaise: 50000, note: 'test' },
  });
  assert.equal(sale.status, 201);
  assert.equal(sale.body.balancePaise, 50000);

  const ledger = await api(`/customers/${created.body.id}/ledger`);
  assert.equal(ledger.status, 200);
  assert.equal(ledger.body.balancePaise, 50000);
  assert.equal(ledger.body.entries.length, 1);
  assert.equal(ledger.body.entries[0].direction, 'credit');
});

test('payment reduces the balance and overpayment is rejected', async () => {
  const created = await api('/customers', { method: 'POST', body: { name: 'Test Sunita' } });
  const customerId = created.body.id;

  await api('/ledger/credit-sale', {
    method: 'POST',
    body: { customerId, amountPaise: 30000 },
  });

  const over = await api('/ledger/payment', {
    method: 'POST',
    body: { customerId, amountPaise: 40000 },
  });
  assert.equal(over.status, 422);

  const paid = await api('/ledger/payment', {
    method: 'POST',
    body: { customerId, amountPaise: 20000 },
  });
  assert.equal(paid.status, 201);
  assert.equal(paid.body.balancePaise, 10000);
});

test('sales and expenses change dashboard totals', async () => {
  const before = await api('/dashboard?range=today');

  await api('/transactions/sales', { method: 'POST', body: { amountPaise: 10000 } });
  await api('/transactions/expenses', {
    method: 'POST',
    body: { amountPaise: 2500, category: 'Test' },
  });

  const after = await api('/dashboard?range=today');
  assert.equal(after.body.salesPaise - before.body.salesPaise, 10000);
  assert.equal(after.body.expensesPaise - before.body.expensesPaise, 2500);
});

test('stock movements update product quantity', async () => {
  const product = await api('/products', {
    method: 'POST',
    body: { name: 'Test Product', unit: 'pcs', sellingPricePaise: 1000, stockQty: 10, lowStockThreshold: 3 },
  });
  assert.equal(product.status, 201);
  assert.equal(product.body.stockQty, 10);

  const moved = await api('/stock-movements', {
    method: 'POST',
    body: { productId: product.body.id, quantityDelta: 5, reason: 'test' },
  });
  assert.equal(moved.status, 201);
  assert.equal(moved.body.stockQty, 15);

  const zero = await api('/stock-movements', {
    method: 'POST',
    body: { productId: product.body.id, quantityDelta: 0 },
  });
  assert.equal(zero.status, 400);
});

test('a sale with item lines computes the total and decrements stock', async () => {
  const product = await api('/products', {
    method: 'POST',
    body: { name: 'Test Item', unit: 'pcs', sellingPricePaise: 2500, stockQty: 8 },
  });

  const sale = await api('/transactions/sales', {
    method: 'POST',
    body: { items: [{ productId: product.body.id, quantity: 2 }] },
  });
  assert.equal(sale.status, 201);
  assert.equal(sale.body.amountPaise, 5000);

  const products = await api('/products?q=Test%20Item');
  assert.equal(products.body[0].stockQty, 6);
});

test('rejects invalid amounts and quantities', async () => {
  const zero = await api('/transactions/expenses', {
    method: 'POST',
    body: { amountPaise: 0 },
  });
  assert.equal(zero.status, 400);

  const fractional = await api('/transactions/expenses', {
    method: 'POST',
    body: { amountPaise: 12.5 },
  });
  assert.equal(fractional.status, 400);

  const negative = await api('/transactions/sales', {
    method: 'POST',
    body: { amountPaise: -500 },
  });
  assert.equal(negative.status, 400);
});

test('reversing a credit sale restores the balance and keeps both entries', async () => {
  const customer = await api('/customers', { method: 'POST', body: { name: 'Test Imran' } });
  const sale = await api('/ledger/credit-sale', {
    method: 'POST',
    body: { customerId: customer.body.id, amountPaise: 7000 },
  });
  assert.equal(sale.body.balancePaise, 7000);

  const reversal = await api(`/transactions/${sale.body.transactionId}/reverse`, {
    method: 'POST',
  });
  assert.equal(reversal.status, 201);

  const ledger = await api(`/customers/${customer.body.id}/ledger`);
  assert.equal(ledger.body.balancePaise, 0);
  assert.equal(ledger.body.entries.length, 2);
});

test('unknown customer and unknown product are rejected', async () => {
  const customer = await api('/ledger/credit-sale', {
    method: 'POST',
    body: { customerId: 99999, amountPaise: 100 },
  });
  assert.equal(customer.status, 404);

  const product = await api('/transactions/sales', {
    method: 'POST',
    body: { items: [{ productId: 99999, quantity: 1 }] },
  });
  assert.equal(product.status, 404);
});

test('creates and completes a reminder', async () => {
  const reminder = await api('/reminders', {
    method: 'POST',
    body: { title: 'Test reminder', dueAt: new Date().toISOString() },
  });
  assert.equal(reminder.status, 201);

  const done = await api(`/reminders/${reminder.body.id}`, {
    method: 'PATCH',
    body: { completed: true },
  });
  assert.equal(done.status, 200);
  assert.equal(done.body.completed, true);
});

test('unknown API routes return a JSON 404', async () => {
  const res = await api('/nope');
  assert.equal(res.status, 404);
  assert.equal(res.body.error.code, 'not_found');
});
