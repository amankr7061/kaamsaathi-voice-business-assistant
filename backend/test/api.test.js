import test from 'node:test';
import assert from 'node:assert/strict';

process.env.DB_PATH = ':memory:';
process.env.GEMINI_API_KEY = '';

const { migrate } = await import('../src/db/database.js');
const { seedIfEmpty } = await import('../src/db/seed.js');
const { createApp } = await import('../src/app.js');

migrate();
seedIfEmpty();

const app = createApp();
let server;
let baseUrl;
let demoCookie = '';

test.before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}/api`;
      resolve();
    });
  });
});

test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

async function api(path, { cookie = '', ...options } = {}) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  if (cookie) headers.Cookie = cookie;

  const res = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const body = await res.json();
  const setCookie = res.headers.get('set-cookie') || '';
  const extractedCookie = setCookie ? setCookie.split(';')[0] : '';
  return { status: res.status, body, cookie: extractedCookie, rawSetCookie: setCookie };
}

test('unauthenticated requests to business endpoints are blocked with 401 while health stays public', async () => {
  const health = await api('/health');
  assert.equal(health.status, 200);
  assert.equal(health.body.ok, true);
  assert.equal(health.body.authRequired, true);
  assert.equal(health.body.aiConfigured, false);
  assert.deepEqual(health.body.supportedLanguages, ['hi', 'en', 'bn', 'or', 'te', 'ta', 'mr']);

  for (const endpoint of ['/dashboard?range=today', '/customers', '/products', '/transactions', '/settings', '/auth/me']) {
    const blocked = await api(endpoint);
    assert.equal(blocked.status, 401, `Expected 401 for unauthenticated ${endpoint}`);
  }
});

test('demo login returns HttpOnly session cookie and loads Sharma Kirana Store dashboard', async () => {
  const badLogin = await api('/auth/login', {
    method: 'POST',
    body: { username: '9800000000', password: 'wrongpassword' },
  });
  assert.equal(badLogin.status, 401);

  const login = await api('/auth/login', {
    method: 'POST',
    body: { username: '9800000000', password: 'demo1234' },
  });
  assert.equal(login.status, 200);
  assert.equal(login.body.authenticated, true);
  assert.ok(login.rawSetCookie.includes('HttpOnly'));
  demoCookie = login.cookie;
  assert.ok(demoCookie.startsWith('ks_session='));

  const dash = await api('/dashboard?range=today', { cookie: demoCookie });
  assert.equal(dash.status, 200);
  assert.equal(dash.body.shopName, 'Sharma Kirana Store');
  assert.equal(dash.body.isDemoData, true);
  assert.ok(dash.body.salesPaise > 0);
  assert.ok(dash.body.cashCollectedPaise > 0);
  assert.ok(dash.body.outstandingUdhaarPaise > 0);
  assert.equal(dash.body.dailyTrend.length, 7);
});

test('register creates an isolated shop and enforces strict cross-shop isolation and logout invalidation', async () => {
  const reg = await api('/auth/register', {
    method: 'POST',
    body: {
      name: 'Meera Patel',
      username: '9876543210',
      shopName: 'Patel Provision Store',
      password: 'password123',
    },
  });
  assert.equal(reg.status, 201);
  assert.equal(reg.body.shop.name, 'Patel Provision Store');
  const shop2Cookie = reg.cookie;

  // Shop 2 starts completely empty and cannot see Shop 1's customers or products
  const shop2Customers = await api('/customers', { cookie: shop2Cookie });
  assert.equal(shop2Customers.status, 200);
  assert.equal(shop2Customers.body.length, 0);

  // Attempting to read or mutate Shop 1's customer id=1 from Shop 2 must fail with 404
  const crossRead = await api('/customers/1/ledger', { cookie: shop2Cookie });
  assert.equal(crossRead.status, 404);

  const crossWrite = await api('/ledger/credit-sale', {
    cookie: shop2Cookie,
    method: 'POST',
    body: { customerId: 1, amountPaise: 10000 },
  });
  assert.equal(crossWrite.status, 404);

  // Logout must invalidate the server session immediately
  const out = await api('/auth/logout', { method: 'POST', cookie: shop2Cookie });
  assert.equal(out.status, 200);
  assert.equal(out.body.authenticated, false);

  const afterLogout = await api('/auth/me', { cookie: shop2Cookie });
  assert.equal(afterLogout.status, 401);
});

test('credit sale increases balance once, deduplicates double-taps, and payment enforces overpayment policy', async () => {
  const created = await api('/customers', {
    cookie: demoCookie,
    method: 'POST',
    body: { name: 'Karan Test', phone: '9990001112', locality: 'Main Bazaar' },
  });
  assert.equal(created.status, 201);
  const cid = created.body.id;

  const reqKey = 'req-credit-1';
  const credit1 = await api('/ledger/credit-sale', {
    cookie: demoCookie,
    method: 'POST',
    body: { customerId: cid, amountPaise: 50000, note: 'Rice udhaar', clientRequestId: reqKey },
  });
  assert.equal(credit1.status, 201);
  assert.equal(credit1.body.balancePaise, 50000);

  const creditDup = await api('/ledger/credit-sale', {
    cookie: demoCookie,
    method: 'POST',
    body: { customerId: cid, amountPaise: 50000, note: 'Rice udhaar', clientRequestId: reqKey },
  });
  assert.equal(creditDup.status, 200);
  assert.equal(creditDup.body.deduplicated, true);
  assert.equal(creditDup.body.balancePaise, 50000);

  const overpayBlocked = await api('/ledger/payment', {
    cookie: demoCookie,
    method: 'POST',
    body: { customerId: cid, amountPaise: 70000 },
  });
  assert.equal(overpayBlocked.status, 409);
  assert.equal(overpayBlocked.body.error.code, 'overpayment_confirmation_required');

  const pay = await api('/ledger/payment', {
    cookie: demoCookie,
    method: 'POST',
    body: { customerId: cid, amountPaise: 20000, note: 'Cash partial' },
  });
  assert.equal(pay.status, 201);
  assert.equal(pay.body.balancePaise, 30000);

  const ledger = await api(`/customers/${cid}/ledger`, { cookie: demoCookie });
  assert.equal(ledger.status, 200);
  assert.equal(ledger.body.customer.statusLabel, 'Partly paid');
  assert.equal(ledger.body.entries.length, 2);
});

test('stock movements track stock-in, stock-out with sale, and prevent negative stock', async () => {
  const prod = await api('/products', {
    cookie: demoCookie,
    method: 'POST',
    body: { name: 'Atta Bag', unit: 'kg', sellingPricePaise: 4200, costPricePaise: 3500, stockQty: 10, lowStockThreshold: 3 },
  });
  assert.equal(prod.status, 201);
  const pid = prod.body.id;

  const stockIn = await api('/stock-movements', {
    cookie: demoCookie,
    method: 'POST',
    body: { productId: pid, quantityDelta: 5, reason: 'purchase' },
  });
  assert.equal(stockIn.status, 201);
  assert.equal(stockIn.body.stockQty, 15);

  const stockOutSale = await api('/stock-movements', {
    cookie: demoCookie,
    method: 'POST',
    body: { productId: pid, quantityDelta: -4, reason: 'sale', recordSale: true },
  });
  assert.equal(stockOutSale.status, 201);
  assert.equal(stockOutSale.body.stockQty, 11);
  assert.ok(stockOutSale.body.transactionId > 0);

  const tooMuch = await api('/stock-movements', {
    cookie: demoCookie,
    method: 'POST',
    body: { productId: pid, quantityDelta: -50, reason: 'sale' },
  });
  assert.equal(tooMuch.status, 409);
  assert.equal(tooMuch.body.error.code, 'insufficient_stock');
});

test('transactions reject invalid amounts and preserve history on reversal', async () => {
  const bad = await api('/transactions/expenses', {
    cookie: demoCookie,
    method: 'POST',
    body: { amountPaise: -100, category: 'Transport' },
  });
  assert.equal(bad.status, 400);

  const sale = await api('/transactions/sales', {
    cookie: demoCookie,
    method: 'POST',
    body: { amountPaise: 120000, category: 'Counter Sales', note: 'Evening cash sale' },
  });
  assert.equal(sale.status, 201);

  const rev = await api(`/transactions/${sale.body.id}/reverse`, {
    cookie: demoCookie,
    method: 'POST',
    body: { reason: 'Wrong entry amount' },
  });
  assert.equal(rev.status, 201);
  assert.equal(rev.body.status, 'reversed');

  const list = await api('/transactions', { cookie: demoCookie });
  const reversedItem = list.body.find((t) => t.id === sale.body.id);
  const reversalEntry = list.body.find((t) => t.id === rev.body.reversalId);
  assert.equal(reversedItem.status, 'reversed');
  assert.equal(reversalEntry.type, 'reversal');
});

test('auto language detection, offline assistant interpret, and isolated translation work without AI key', async () => {
  const langDetectMr = await api('/assistant/detect-language', {
    cookie: demoCookie,
    method: 'POST',
    body: { text: 'मला ५ किलो तांदूळ हवे आहे' },
  });
  assert.equal(langDetectMr.status, 200);
  assert.equal(langDetectMr.body.code, 'mr');

  const interpret = await api('/assistant/interpret', {
    cookie: demoCookie,
    method: 'POST',
    body: { text: 'Doodh ke 10 packet add karo' },
  });
  assert.equal(interpret.status, 200);
  assert.equal(interpret.body.intent, 'stock_in');
  assert.equal(interpret.body.fields.quantity, 10);

  const beforeDashboard = await api('/dashboard?range=today', { cookie: demoCookie });
  const translation = await api('/translation', {
    cookie: demoCookie,
    method: 'POST',
    body: { text: '5 kilo chawal ka daam bataye?', sourceLanguage: 'auto', targetLanguage: 'mr' },
  });
  assert.equal(translation.status, 200);
  assert.equal(translation.body.targetLanguage, 'mr');
  const afterDashboard = await api('/dashboard?range=today', { cookie: demoCookie });
  assert.equal(afterDashboard.body.salesPaise, beforeDashboard.body.salesPaise);
});

test('settings update persists preferred language and auto-detect preference per shop', async () => {
  const updated = await api('/settings', {
    cookie: demoCookie,
    method: 'PATCH',
    body: { preferredLanguage: 'mr', autoDetectLanguage: true },
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.body.preferredLanguage, 'mr');
  assert.equal(updated.body.autoDetectLanguage, true);
});

test('AI shop agent handles calculator, compound sale+payment, multi-turn context, and report queries', async () => {
  // 1. Unit-price calculator deterministic arithmetic
  const calc1 = await api('/agent/message', {
    cookie: demoCookie,
    method: 'POST',
    body: { text: 'Ek kilo cheeni 45 rupaye ki hai, toh 250 gram kitne ka hoga?' },
  });
  assert.equal(calc1.status, 200);
  assert.equal(calc1.body.intent, 'calculator');
  assert.equal(calc1.body.calculation.totalPaise, 1125);

  const calc2 = await api('/agent/message', {
    cookie: demoCookie,
    method: 'POST',
    body: { text: '50 gram ka rate kitna hoga agar ek kilo ka 200 rupaye hai?' },
  });
  assert.equal(calc2.status, 200);
  assert.equal(calc2.body.intent, 'calculator');
  assert.equal(calc2.body.calculation.totalPaise, 1000);

  // 2. Compound purchase with explicit spoken rate + partial payment
  const compoundMsg = await api('/agent/message', {
    cookie: demoCookie,
    method: 'POST',
    body: { text: 'Ramesh ne 5 kilo chawal liya, rate 50 rupaye kilo hai aur 100 rupaye de diye.' },
  });
  assert.equal(compoundMsg.status, 200);
  assert.equal(compoundMsg.body.intent, 'compound_sale');
  assert.equal(compoundMsg.body.formDraft.totalRupees, '250');
  assert.equal(compoundMsg.body.formDraft.paidRupees, '100');

  const beforeRamesh = await api('/customers/1/ledger', { cookie: demoCookie });
  const prevBalance = beforeRamesh.body.customer.balancePaise;

  const execCompound = await api('/ledger/compound-sale', {
    cookie: demoCookie,
    method: 'POST',
    body: {
      customerId: 1,
      items: [{ productId: 1, productName: 'Basmati Chawal', quantity: 5, unit: 'kg', unitPricePaise: 5000 }],
      totalAmountPaise: 25000,
      paidAmountPaise: 10000,
      clientRequestId: 'compound-test-1',
    },
  });
  assert.equal(execCompound.status, 201);
  assert.equal(execCompound.body.remainingAddedPaise, 15000);
  assert.equal(execCompound.body.customerBalancePaise, prevBalance + 15000);

  // 3. Conversational context memory across turns ("Ramesh..." -> "Usne..." -> "Haan")
  const turn1 = await api('/agent/message', {
    cookie: demoCookie,
    method: 'POST',
    body: { text: 'Ramesh ke khate mein kitna udhaar hai?' },
  });
  assert.equal(turn1.status, 200);
  assert.equal(turn1.body.intent, 'balance_query');
  assert.equal(turn1.body.context.activeCustomerId, 1);

  const turn2 = await api('/agent/message', {
    cookie: demoCookie,
    method: 'POST',
    body: { text: 'Usne abhi 200 rupaye diye hain.', context: turn1.body.context },
  });
  assert.equal(turn2.status, 200);
  assert.equal(turn2.body.intent, 'payment_received');
  assert.equal(turn2.body.formDraft.customerId, '1');
  assert.equal(turn2.body.formDraft.amountRupees, '200');

  const turn3 = await api('/agent/message', {
    cookie: demoCookie,
    method: 'POST',
    body: { text: 'Haan', context: turn2.body.context },
  });
  assert.equal(turn3.status, 200);
  assert.equal(turn3.body.actionType, 'confirm_pending');

  // 4. Report & navigation queries
  const pending = await api('/agent/message', {
    cookie: demoCookie,
    method: 'POST',
    body: { text: 'Show customers with pending balances' },
  });
  assert.equal(pending.status, 200);
  assert.equal(pending.body.intent, 'pending_balances_query');
  assert.ok(pending.body.reportData.pending.length >= 1);

  const prodSales = await api('/agent/message', {
    cookie: demoCookie,
    method: 'POST',
    body: { text: 'Display product-wise sales' },
  });
  assert.equal(prodSales.status, 200);
  assert.equal(prodSales.body.intent, 'product_sales_query');
  assert.ok(prodSales.body.reportData.products.length >= 1);

  const openKhata = await api('/agent/message', {
    cookie: demoCookie,
    method: 'POST',
    body: { text: 'Ramesh ka khata kholo' },
  });
  assert.equal(openKhata.status, 200);
  assert.equal(openKhata.body.actionType, 'navigate');
  assert.equal(openKhata.body.navigateTo, 'khata');
});
