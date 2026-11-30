import {
  ALLOWED_UNITS,
  ApiError,
  calculateUnitPrice,
  convertQty,
  detectLanguage,
  generateTokenHex,
  hashPasswordWeb,
  jsonResponse,
  LANGUAGE_MAP,
  parseCookies,
  SESSION_COOKIE,
  sha256Hex,
  SUPPORTED_LANGUAGES,
  verifyPasswordWeb,
} from '../lib/helpers.js';
import { processD1AgentMessage, translateWithD1Env } from '../lib/agent.js';

let schemaEnsured = false;

async function ensureSchemaAndSeed(db) {
  if (schemaEnsured) return;

  const statements = [
    `CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, username TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL, created_at TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS shops (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, preferred_language TEXT NOT NULL DEFAULT 'hi', auto_detect_language INTEGER NOT NULL DEFAULT 1, voice_reply INTEGER NOT NULL DEFAULT 1, is_demo_data INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS memberships (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, shop_id INTEGER NOT NULL, role TEXT NOT NULL DEFAULT 'owner', created_at TEXT NOT NULL, UNIQUE(user_id, shop_id))`,
    `CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL, shop_id INTEGER NOT NULL, expires_at TEXT NOT NULL, created_at TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS customers (id INTEGER PRIMARY KEY AUTOINCREMENT, shop_id INTEGER NOT NULL, name TEXT NOT NULL, phone TEXT, locality TEXT, notes TEXT, due_date TEXT, created_at TEXT NOT NULL, archived_at TEXT)`,
    `CREATE TABLE IF NOT EXISTS products (id INTEGER PRIMARY KEY AUTOINCREMENT, shop_id INTEGER NOT NULL, name TEXT NOT NULL, unit TEXT NOT NULL DEFAULT 'pcs', selling_price_paise INTEGER NOT NULL DEFAULT 0, cost_price_paise INTEGER, stock_qty INTEGER NOT NULL DEFAULT 0, low_stock_threshold INTEGER NOT NULL DEFAULT 5, active INTEGER NOT NULL DEFAULT 1)`,
    `CREATE TABLE IF NOT EXISTS transactions (id INTEGER PRIMARY KEY AUTOINCREMENT, shop_id INTEGER NOT NULL, type TEXT NOT NULL, amount_paise INTEGER NOT NULL, category TEXT, customer_id INTEGER, note TEXT, occurred_at TEXT NOT NULL, created_at TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'posted', reverses_id INTEGER, client_request_id TEXT)`,
    `CREATE TABLE IF NOT EXISTS transaction_items (id INTEGER PRIMARY KEY AUTOINCREMENT, transaction_id INTEGER NOT NULL, product_id INTEGER, quantity INTEGER NOT NULL, unit_price_paise INTEGER NOT NULL, cost_price_paise INTEGER)`,
    `CREATE TABLE IF NOT EXISTS ledger_entries (id INTEGER PRIMARY KEY AUTOINCREMENT, customer_id INTEGER NOT NULL, transaction_id INTEGER NOT NULL, direction TEXT NOT NULL, amount_paise INTEGER NOT NULL, occurred_at TEXT NOT NULL, note TEXT)`,
    `CREATE TABLE IF NOT EXISTS stock_movements (id INTEGER PRIMARY KEY AUTOINCREMENT, product_id INTEGER NOT NULL, quantity_delta INTEGER NOT NULL, reason TEXT NOT NULL, transaction_id INTEGER, occurred_at TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS reminders (id INTEGER PRIMARY KEY AUTOINCREMENT, shop_id INTEGER NOT NULL, title TEXT NOT NULL, due_at TEXT, completed_at TEXT, created_at TEXT NOT NULL)`,
  ];

  await db.batch(statements.map((s) => db.prepare(s)));

  const existing = await db.prepare(`SELECT COUNT(*) AS count FROM users`).first();
  if ((existing?.count || 0) === 0) {
    const now = new Date().toISOString();
    const demoPass = await hashPasswordWeb('demo1234');
    const shopRes = await db
      .prepare(`INSERT INTO shops (name, preferred_language, auto_detect_language, voice_reply, is_demo_data, created_at) VALUES ('Sharma Kirana Store', 'hi', 1, 1, 1, ?)`)
      .bind(now)
      .run();
    const shopId = shopRes.meta.last_row_id;

    const userRes = await db
      .prepare(`INSERT INTO users (name, username, password_hash, created_at) VALUES ('Rajesh Sharma (Demo)', '9800000000', ?, ?)`)
      .bind(demoPass, now)
      .run();
    await db
      .prepare(`INSERT INTO memberships (user_id, shop_id, role, created_at) VALUES (?, ?, 'owner', ?)`)
      .bind(userRes.meta.last_row_id, shopId, now)
      .run();

    const ramesh = (await db.prepare(`INSERT INTO customers (shop_id, name, phone, locality, notes, created_at) VALUES (?, 'Ramesh Kumar', '9800000101', 'Station Road', 'Monthly grocery', ?)`).bind(shopId, now).run()).meta.last_row_id;
    const sunita = (await db.prepare(`INSERT INTO customers (shop_id, name, phone, locality, notes, created_at) VALUES (?, 'Sunita Devi', '9800000102', 'Gandhi Nagar', 'Daily milk & bread', ?)`).bind(shopId, now).run()).meta.last_row_id;
    await db.prepare(`INSERT INTO customers (shop_id, name, phone, locality, created_at) VALUES (?, 'Manoj Verma', '9800000103', 'Old Market', ?)`).bind(shopId, now).run();

    const rice = (await db.prepare(`INSERT INTO products (shop_id, name, unit, selling_price_paise, cost_price_paise, stock_qty, low_stock_threshold) VALUES (?, 'Basmati Chawal', 'kg', 6500, 5200, 24, 8)`).bind(shopId).run()).meta.last_row_id;
    await db.prepare(`INSERT INTO products (shop_id, name, unit, selling_price_paise, cost_price_paise, stock_qty, low_stock_threshold) VALUES (?, 'Toor Dal', 'kg', 14000, 11800, 12, 5)`).bind(shopId).run();
    await db.prepare(`INSERT INTO products (shop_id, name, unit, selling_price_paise, cost_price_paise, stock_qty, low_stock_threshold) VALUES (?, 'Full Cream Doodh', 'packet', 3200, 2900, 4, 10)`).bind(shopId).run();
    const oil = (await db.prepare(`INSERT INTO products (shop_id, name, unit, selling_price_paise, cost_price_paise, stock_qty, low_stock_threshold) VALUES (?, 'Mustard Oil', 'litre', 16500, 14500, 9, 4)`).bind(shopId).run()).meta.last_row_id;
    await db.prepare(`INSERT INTO products (shop_id, name, unit, selling_price_paise, cost_price_paise, stock_qty, low_stock_threshold) VALUES (?, 'Brown Bread', 'pcs', 4500, 3600, 3, 6)`).bind(shopId).run();
    await db.prepare(`INSERT INTO products (shop_id, name, unit, selling_price_paise, cost_price_paise, stock_qty, low_stock_threshold) VALUES (?, 'Chini (Sugar)', 'kg', 4800, 4100, 18, 5)`).bind(shopId).run();

    const s1 = (await db.prepare(`INSERT INTO transactions (shop_id, type, amount_paise, category, note, occurred_at, created_at) VALUES (?, 'sale', 165000, 'Counter Sales', 'Morning cash billing', ?, ?)`).bind(shopId, now, now).run()).meta.last_row_id;
    await db.prepare(`INSERT INTO transaction_items (transaction_id, product_id, quantity, unit_price_paise, cost_price_paise) VALUES (?, ?, 5, 6500, 5200)`).bind(s1, rice).run();
    await db.prepare(`INSERT INTO stock_movements (product_id, quantity_delta, reason, transaction_id, occurred_at) VALUES (?, -5, 'sale', ?, ?)`).bind(rice, s1, now).run();

    const s2 = (await db.prepare(`INSERT INTO transactions (shop_id, type, amount_paise, category, note, occurred_at, created_at) VALUES (?, 'sale', 50000, 'Counter Sales', 'Oil & sugar billing', ?, ?)`).bind(shopId, now, now).run()).meta.last_row_id;
    await db.prepare(`INSERT INTO transaction_items (transaction_id, product_id, quantity, unit_price_paise, cost_price_paise) VALUES (?, ?, 2, 16500, 14500)`).bind(s2, oil).run();

    const c1 = (await db.prepare(`INSERT INTO transactions (shop_id, type, amount_paise, category, customer_id, note, occurred_at, created_at) VALUES (?, 'credit', 90000, 'Udhaar', ?, 'Grocery udhaar', ?, ?)`).bind(shopId, ramesh, now, now).run()).meta.last_row_id;
    await db.prepare(`INSERT INTO ledger_entries (customer_id, transaction_id, direction, amount_paise, occurred_at, note) VALUES (?, ?, 'credit', 90000, ?, 'Grocery udhaar')`).bind(ramesh, c1, now).run();

    const p1 = (await db.prepare(`INSERT INTO transactions (shop_id, type, amount_paise, category, customer_id, note, occurred_at, created_at) VALUES (?, 'payment', 20000, 'Udhaar Payment', ?, 'Cash received', ?, ?)`).bind(shopId, ramesh, now, now).run()).meta.last_row_id;
    await db.prepare(`INSERT INTO ledger_entries (customer_id, transaction_id, direction, amount_paise, occurred_at, note) VALUES (?, ?, 'payment', 20000, ?, 'Cash received')`).bind(ramesh, p1, now).run();

    const c2 = (await db.prepare(`INSERT INTO transactions (shop_id, type, amount_paise, category, customer_id, note, occurred_at, created_at) VALUES (?, 'credit', 50000, 'Udhaar', ?, 'Weekly dairy & ration', ?, ?)`).bind(shopId, sunita, now, now).run()).meta.last_row_id;
    await db.prepare(`INSERT INTO ledger_entries (customer_id, transaction_id, direction, amount_paise, occurred_at, note) VALUES (?, ?, 'credit', 50000, ?, 'Weekly dairy & ration')`).bind(sunita, c2, now).run();

    await db.prepare(`INSERT INTO transactions (shop_id, type, amount_paise, category, note, occurred_at, created_at) VALUES (?, 'expense', 30000, 'Transport', 'Auto delivery charge', ?, ?)`).bind(shopId, now, now).run();
    await db.prepare(`INSERT INTO reminders (shop_id, title, due_at, created_at) VALUES (?, 'Morning doodh supplier ko call karna hai', ?, ?)`).bind(shopId, now, now).run();
    await db.prepare(`INSERT INTO reminders (shop_id, title, due_at, created_at) VALUES (?, 'Ramesh ji se ₹700 udhaar follow-up', ?, ?)`).bind(shopId, now, now).run();
  }

  schemaEnsured = true;
}

function cookieHeader(token, maxAgeSeconds = 7 * 86400) {
  return `${SESSION_COOKIE}=${token}; HttpOnly; SameSite=Lax; Secure; Path=/; Max-Age=${maxAgeSeconds}`;
}

async function getAuth(db, request) {
  const cookies = parseCookies(request.headers.get('Cookie') || '');
  const rawToken = cookies[SESSION_COOKIE] || '';
  if (!rawToken) return null;
  const hash = await sha256Hex(rawToken);
  const row = await db
    .prepare(
      `SELECT s.user_id AS userId, s.shop_id AS shopId, s.expires_at AS expiresAt,
              u.name AS userName, u.username, sh.name AS shopName, sh.is_demo_data AS isDemoData, m.role
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       JOIN shops sh ON sh.id = s.shop_id
       JOIN memberships m ON m.user_id = s.user_id AND m.shop_id = s.shop_id
       WHERE s.token_hash = ?`,
    )
    .bind(hash)
    .first();
  if (!row) return null;
  if (Date.parse(row.expiresAt) <= Date.now()) {
    await db.prepare(`DELETE FROM sessions WHERE token_hash = ?`).bind(hash).run();
    return null;
  }
  return {
    tokenHash: hash,
    userId: row.userId,
    shopId: row.shopId,
    user: { id: row.userId, name: row.userName, username: row.username },
    shop: { id: row.shopId, name: row.shopName, role: row.role, isDemoData: Boolean(row.isDemoData) },
  };
}

async function readBody(request) {
  try {
    return await request.json();
  } catch {
    return {};
  }
}

function istDaySeries(daysCount) {
  const istNow = new Date(Date.now() + 330 * 60_000);
  const out = [];
  for (let i = daysCount - 1; i >= 0; i -= 1) {
    const dt = new Date(istNow);
    dt.setUTCDate(istNow.getUTCDate() - i);
    const day = dt.toISOString().slice(0, 10);
    const label = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][dt.getUTCDay()];
    out.push({ day, label, salesPaise: 0, expensesPaise: 0, cashCollectedPaise: 0 });
  }
  return out;
}

async function getCustomerBal(db, shopId, customerId) {
  const row = await db
    .prepare(
      `SELECT COALESCE(SUM(CASE WHEN l.direction='credit' THEN l.amount_paise ELSE 0 END),0)
            - COALESCE(SUM(CASE WHEN l.direction='payment' THEN l.amount_paise ELSE 0 END),0) AS balance
       FROM ledger_entries l JOIN transactions t ON t.id = l.transaction_id
       WHERE l.customer_id = ? AND t.shop_id = ? AND t.status = 'posted'`,
    )
    .bind(customerId, shopId)
    .first();
  return row?.balance || 0;
}

function statusLabel(bal, credit, paid) {
  if (bal <= 0) return 'Paid';
  if (paid > 0 && credit > bal) return 'Partly paid';
  return 'Outstanding';
}

export async function onRequest(context) {
  const { request, env } = context;
  const db = env.DB;
  if (!db) {
    return jsonResponse({ error: { code: 'db_unconfigured', message: 'Cloudflare D1 binding DB is missing.' } }, 500);
  }

  try {
    await ensureSchemaAndSeed(db);
    const url = new URL(request.url);
    const subPath = url.pathname.replace(/^\/api/, '') || '/';
    const method = request.method.toUpperCase();

    if (method === 'GET' && subPath === '/health') {
      const aiConfigured = Boolean((env.GEMINI_API_KEY || '').trim() && env.GEMINI_API_KEY !== 'your_api_key_here');
      return jsonResponse({
        ok: true,
        service: 'kaamsaathi-cloudflare-pages',
        authRequired: true,
        aiConfigured,
        supportedLanguages: SUPPORTED_LANGUAGES.map((l) => l.code),
        time: new Date().toISOString(),
      });
    }

    if (method === 'GET' && subPath === '/languages') {
      return jsonResponse(SUPPORTED_LANGUAGES);
    }

    if (method === 'POST' && subPath === '/auth/register') {
      const body = await readBody(request);
      const name = String(body.name || '').trim();
      const username = String(body.username || '').trim().toLowerCase();
      const shopName = String(body.shopName || '').trim();
      const password = String(body.password || '');
      if (name.length < 2) throw new ApiError(400, 'validation_error', 'Your name must be at least 2 characters.');
      if (username.length < 3) throw new ApiError(400, 'validation_error', 'Phone or username must be at least 3 characters.');
      if (shopName.length < 2) throw new ApiError(400, 'validation_error', 'Shop name must be at least 2 characters.');
      if (password.length < 6) throw new ApiError(400, 'validation_error', 'Password must be at least 6 characters.');

      const dup = await db.prepare(`SELECT id FROM users WHERE username = ?`).bind(username).first();
      if (dup) throw new ApiError(409, 'username_taken', 'An account with this phone/username already exists.');

      const now = new Date().toISOString();
      const passHash = await hashPasswordWeb(password);
      const userId = (await db.prepare(`INSERT INTO users (name, username, password_hash, created_at) VALUES (?, ?, ?, ?)`).bind(name, username, passHash, now).run()).meta.last_row_id;
      const shopId = (await db.prepare(`INSERT INTO shops (name, preferred_language, auto_detect_language, voice_reply, is_demo_data, created_at) VALUES (?, 'hi', 1, 1, 0, ?)`).bind(shopName, now).run()).meta.last_row_id;
      await db.prepare(`INSERT INTO memberships (user_id, shop_id, role, created_at) VALUES (?, ?, 'owner', ?)`).bind(userId, shopId, now).run();

      const rawToken = generateTokenHex();
      const tokenHash = await sha256Hex(rawToken);
      const exp = new Date(Date.now() + 7 * 86400_000).toISOString();
      await db.prepare(`INSERT INTO sessions (token_hash, user_id, shop_id, expires_at, created_at) VALUES (?, ?, ?, ?, ?)`).bind(tokenHash, userId, shopId, exp, now).run();

      return jsonResponse(
        { authenticated: true, user: { id: userId, name, username }, shop: { id: shopId, name: shopName, role: 'owner', isDemoData: false } },
        201,
        { 'Set-Cookie': cookieHeader(rawToken) },
      );
    }

    if (method === 'POST' && subPath === '/auth/login') {
      const body = await readBody(request);
      const username = String(body.username || '').trim().toLowerCase();
      const password = String(body.password || '');
      const user = await db.prepare(`SELECT id, name, username, password_hash AS passwordHash FROM users WHERE username = ?`).bind(username).first();
      if (!user || !(await verifyPasswordWeb(password, user.passwordHash))) {
        throw new ApiError(401, 'unauthorized', 'Invalid phone/username or password.');
      }
      const mem = await db
        .prepare(`SELECT m.role, s.id AS shopId, s.name AS shopName, s.is_demo_data AS isDemoData FROM memberships m JOIN shops s ON s.id = m.shop_id WHERE m.user_id = ? LIMIT 1`)
        .bind(user.id)
        .first();
      if (!mem) throw new ApiError(401, 'unauthorized', 'No shop membership found.');

      const rawToken = generateTokenHex();
      const tokenHash = await sha256Hex(rawToken);
      const now = new Date().toISOString();
      const exp = new Date(Date.now() + 7 * 86400_000).toISOString();
      await db.prepare(`INSERT INTO sessions (token_hash, user_id, shop_id, expires_at, created_at) VALUES (?, ?, ?, ?, ?)`).bind(tokenHash, user.id, mem.shopId, exp, now).run();

      return jsonResponse(
        { authenticated: true, user: { id: user.id, name: user.name, username: user.username }, shop: { id: mem.shopId, name: mem.shopName, role: mem.role, isDemoData: Boolean(mem.isDemoData) } },
        200,
        { 'Set-Cookie': cookieHeader(rawToken) },
      );
    }

    if (method === 'POST' && subPath === '/auth/logout') {
      const cookies = parseCookies(request.headers.get('Cookie') || '');
      if (cookies[SESSION_COOKIE]) {
        await db.prepare(`DELETE FROM sessions WHERE token_hash = ?`).bind(await sha256Hex(cookies[SESSION_COOKIE])).run();
      }
      return jsonResponse({ authenticated: false }, 200, { 'Set-Cookie': cookieHeader('', 0) });
    }

    if (method === 'GET' && subPath === '/auth/me') {
      const auth = await getAuth(db, request);
      if (!auth) throw new ApiError(401, 'unauthorized', 'Not signed in.');
      return jsonResponse({ authenticated: true, user: auth.user, shop: auth.shop });
    }

    const auth = await getAuth(db, request);
    if (!auth) throw new ApiError(401, 'unauthorized', 'Please sign in to access your shop database.');
    const shopId = auth.shopId;

    if (subPath === '/settings') {
      if (method === 'GET') {
        const s = await db.prepare(`SELECT id, name, preferred_language AS preferredLanguage, auto_detect_language AS autoDetectLanguage, voice_reply AS voiceReply, is_demo_data AS isDemoData FROM shops WHERE id = ?`).bind(shopId).first();
        return jsonResponse({
          shopId: s.id,
          shopName: s.name,
          preferredLanguage: s.preferredLanguage,
          autoDetectLanguage: Boolean(s.autoDetectLanguage),
          voiceReply: Boolean(s.voiceReply),
          isDemoData: Boolean(s.isDemoData),
          supportedLanguages: SUPPORTED_LANGUAGES,
        });
      }
      if (method === 'PATCH') {
        const body = await readBody(request);
        const s = await db.prepare(`SELECT * FROM shops WHERE id = ?`).bind(shopId).first();
        const nextName = body.shopName ? String(body.shopName).trim().slice(0, 80) : s.name;
        const nextLang = body.preferredLanguage && LANGUAGE_MAP.has(body.preferredLanguage) ? body.preferredLanguage : s.preferred_language;
        const nextAuto = body.autoDetectLanguage !== undefined ? (body.autoDetectLanguage ? 1 : 0) : s.auto_detect_language;
        const nextVoice = body.voiceReply !== undefined ? (body.voiceReply ? 1 : 0) : s.voice_reply;
        await db.prepare(`UPDATE shops SET name = ?, preferred_language = ?, auto_detect_language = ?, voice_reply = ? WHERE id = ?`).bind(nextName, nextLang, nextAuto, nextVoice, shopId).run();
        return jsonResponse({
          shopId: s.id,
          shopName: nextName,
          preferredLanguage: nextLang,
          autoDetectLanguage: Boolean(nextAuto),
          voiceReply: Boolean(nextVoice),
          isDemoData: Boolean(s.is_demo_data),
          supportedLanguages: SUPPORTED_LANGUAGES,
        });
      }
    }

    if (method === 'GET' && subPath === '/dashboard') {
      const range = ['today', '7d', '30d'].includes(url.searchParams.get('range')) ? url.searchParams.get('range') : 'today';
      const days = range === '30d' ? 30 : range === '7d' ? 7 : 1;
      const dateClause = days === 1
        ? `date(occurred_at, '+330 minutes') = date('now', '+330 minutes')`
        : `date(occurred_at, '+330 minutes') >= date('now', '+330 minutes', '-${days - 1} days')`;

      const totals = await db.prepare(
        `SELECT
           COALESCE(SUM(CASE WHEN type IN ('sale','credit') THEN amount_paise ELSE 0 END), 0) AS salesPaise,
           COALESCE(SUM(CASE WHEN type = 'sale' THEN amount_paise ELSE 0 END), 0) AS cashSalesPaise,
           COALESCE(SUM(CASE WHEN type = 'credit' THEN amount_paise ELSE 0 END), 0) AS creditSalesPaise,
           COALESCE(SUM(CASE WHEN type IN ('sale','payment') THEN amount_paise ELSE 0 END), 0) AS cashCollectedPaise,
           COALESCE(SUM(CASE WHEN type = 'expense' THEN amount_paise ELSE 0 END), 0) AS expensesPaise
         FROM transactions WHERE shop_id = ? AND status = 'posted' AND ${dateClause}`,
      ).bind(shopId).first();

      const todayYest = await db.prepare(
        `SELECT
           COALESCE(SUM(CASE WHEN date(occurred_at, '+330 minutes') = date('now', '+330 minutes') AND type IN ('sale','credit') THEN amount_paise ELSE 0 END), 0) AS todaySales,
           COALESCE(SUM(CASE WHEN date(occurred_at, '+330 minutes') = date('now', '+330 minutes', '-1 days') AND type IN ('sale','credit') THEN amount_paise ELSE 0 END), 0) AS yestSales
         FROM transactions WHERE shop_id = ? AND status = 'posted'`,
      ).bind(shopId).first();

      const salesTrendPct = todayYest.yestSales > 0 ? Math.round(((todayYest.todaySales - todayYest.yestSales) / todayYest.yestSales) * 100) : null;
      const opSurplus = totals.salesPaise - totals.expensesPaise;

      const outstanding = await db.prepare(
        `SELECT COALESCE(SUM(bal), 0) AS totalDue FROM (
           SELECT COALESCE(SUM(CASE WHEN l.direction='credit' THEN l.amount_paise ELSE 0 END),0)
                - COALESCE(SUM(CASE WHEN l.direction='payment' THEN l.amount_paise ELSE 0 END),0) AS bal
           FROM ledger_entries l JOIN transactions t ON t.id = l.transaction_id
           WHERE t.shop_id = ? AND t.status = 'posted' GROUP BY l.customer_id
         ) WHERE bal > 0`,
      ).bind(shopId).first();

      const weekUdhaar = await db.prepare(
        `SELECT COALESCE(SUM(l.amount_paise), 0) AS weekCredit FROM ledger_entries l JOIN transactions t ON t.id = l.transaction_id
         WHERE t.shop_id = ? AND t.status = 'posted' AND l.direction = 'credit' AND date(l.occurred_at, '+330 minutes') >= date('now', '+330 minutes', '-6 days')`,
      ).bind(shopId).first();

      const prodStats = await db.prepare(`SELECT COUNT(*) AS totalProducts, SUM(CASE WHEN stock_qty <= low_stock_threshold THEN 1 ELSE 0 END) AS lowStockCount FROM products WHERE shop_id = ? AND active = 1`).bind(shopId).first();
      const pendingRem = (await db.prepare(`SELECT id, title, due_at AS dueAt, completed_at AS completedAt, created_at AS createdAt FROM reminders WHERE shop_id = ? AND completed_at IS NULL ORDER BY id DESC`).bind(shopId).all()).results || [];

      const trendDays = range === '30d' ? 30 : 7;
      const series = istDaySeries(trendDays);
      const map = new Map(series.map((s) => [s.day, s]));
      const dailyRows = (await db.prepare(
        `SELECT date(occurred_at, '+330 minutes') AS day,
                COALESCE(SUM(CASE WHEN type IN ('sale','credit') THEN amount_paise ELSE 0 END), 0) AS salesPaise,
                COALESCE(SUM(CASE WHEN type = 'expense' THEN amount_paise ELSE 0 END), 0) AS expensesPaise,
                COALESCE(SUM(CASE WHEN type IN ('sale','payment') THEN amount_paise ELSE 0 END), 0) AS cashCollectedPaise
         FROM transactions WHERE shop_id = ? AND status = 'posted'
           AND date(occurred_at, '+330 minutes') >= date('now', '+330 minutes', '-${trendDays - 1} days')
         GROUP BY date(occurred_at, '+330 minutes')`,
      ).bind(shopId).all()).results || [];
      for (const r of dailyRows) {
        const slot = map.get(r.day);
        if (slot) Object.assign(slot, { salesPaise: r.salesPaise, expensesPaise: r.expensesPaise, cashCollectedPaise: r.cashCollectedPaise });
      }

      const shop = await db.prepare(`SELECT name, is_demo_data AS isDemoData FROM shops WHERE id = ?`).bind(shopId).first();
      return jsonResponse({
        range,
        shopName: shop.name,
        isDemoData: Boolean(shop.isDemoData),
        todaySalesPaise: todayYest.todaySales,
        salesTrendPct,
        salesPaise: totals.salesPaise,
        cashSalesPaise: totals.cashSalesPaise,
        creditSalesPaise: totals.creditSalesPaise,
        cashCollectedPaise: totals.cashCollectedPaise,
        expensesPaise: totals.expensesPaise,
        profitSummary: {
          amountPaise: opSurplus,
          operatingSurplusPaise: opSurplus,
          isEstimate: true,
          label: 'Estimated Operating Surplus (Sales - Expenses)',
          formulaExplanation: 'Total sales minus shop expenses. Cost of goods (COGS) is not recorded for every sale, so this is an operating surplus estimate.',
        },
        outstandingUdhaarPaise: outstanding?.totalDue || 0,
        thisWeekUdhaarPaise: weekUdhaar?.weekCredit || 0,
        totalProducts: prodStats?.totalProducts || 0,
        lowStockCount: prodStats?.lowStockCount || 0,
        pendingRemindersCount: pendingRem.length,
        pendingReminders: pendingRem,
        dailyTrend: series,
      });
    }

    if (subPath === '/customers') {
      if (method === 'GET') {
        const q = `%${(url.searchParams.get('q') || '').trim().toLowerCase()}%`;
        const rows = (await db.prepare(
          `SELECT c.id, c.name, c.phone, c.locality, c.notes, c.due_date AS dueDate, c.created_at AS createdAt,
                  COALESCE(SUM(CASE WHEN t.status='posted' AND l.direction='credit' THEN l.amount_paise ELSE 0 END),0) AS totalCreditPaise,
                  COALESCE(SUM(CASE WHEN t.status='posted' AND l.direction='payment' THEN l.amount_paise ELSE 0 END),0) AS totalPaidPaise
           FROM customers c LEFT JOIN ledger_entries l ON l.customer_id = c.id LEFT JOIN transactions t ON t.id = l.transaction_id AND t.shop_id = c.shop_id
           WHERE c.shop_id = ? AND c.archived_at IS NULL AND (LOWER(c.name) LIKE ? OR COALESCE(c.phone,'') LIKE ? OR LOWER(COALESCE(c.locality,'')) LIKE ?)
           GROUP BY c.id ORDER BY (totalCreditPaise - totalPaidPaise) DESC, LOWER(c.name) ASC`,
        ).bind(shopId, q, q, q).all()).results || [];
        return jsonResponse(rows.map((r) => {
          const balancePaise = r.totalCreditPaise - r.totalPaidPaise;
          return { ...r, balancePaise, statusLabel: statusLabel(balancePaise, r.totalCreditPaise, r.totalPaidPaise) };
        }));
      }
      if (method === 'POST') {
        const b = await readBody(request);
        const name = String(b.name || '').trim();
        if (name.length < 2) throw new ApiError(400, 'validation_error', 'Customer name must be at least 2 characters.');
        const now = new Date().toISOString();
        const res = await db.prepare(`INSERT INTO customers (shop_id, name, phone, locality, notes, due_date, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`)
          .bind(shopId, name.slice(0, 80), b.phone || null, b.locality || null, b.notes || null, b.dueDate || null, now).run();
        return jsonResponse({ id: res.meta.last_row_id, name, balancePaise: 0, statusLabel: 'Paid' }, 201);
      }
    }

    const custLedgerMatch = subPath.match(/^\/customers\/(\d+)\/ledger$/);
    if (method === 'GET' && custLedgerMatch) {
      const cid = Number(custLedgerMatch[1]);
      const customer = await db.prepare(`SELECT id, name, phone, locality, notes, due_date AS dueDate, created_at AS createdAt FROM customers WHERE id = ? AND shop_id = ? AND archived_at IS NULL`).bind(cid, shopId).first();
      if (!customer) throw new ApiError(404, 'not_found', 'Customer not found');
      const entries = (await db.prepare(
        `SELECT l.id, l.transaction_id AS transactionId, l.direction, l.amount_paise AS amountPaise, l.occurred_at AS occurredAt, l.note, t.status
         FROM ledger_entries l JOIN transactions t ON t.id = l.transaction_id WHERE l.customer_id = ? AND t.shop_id = ? ORDER BY l.occurred_at ASC, l.id ASC`,
      ).bind(cid, shopId).all()).results || [];
      let run = 0; let tc = 0; let tp = 0;
      const mapped = entries.map((e) => {
        if (e.status === 'posted') {
          if (e.direction === 'credit') { run += e.amountPaise; tc += e.amountPaise; } else { run -= e.amountPaise; tp += e.amountPaise; }
        }
        return { ...e, runningBalancePaise: run };
      }).reverse();
      return jsonResponse({ customer: { ...customer, balancePaise: run, totalCreditPaise: tc, totalPaidPaise: tp, statusLabel: statusLabel(run, tc, tp) }, entries: mapped });
    }

    const custPatchMatch = subPath.match(/^\/customers\/(\d+)$/);
    if (method === 'PATCH' && custPatchMatch) {
      const cid = Number(custPatchMatch[1]);
      const ex = await db.prepare(`SELECT * FROM customers WHERE id = ? AND shop_id = ?`).bind(cid, shopId).first();
      if (!ex) throw new ApiError(404, 'not_found', 'Customer not found');
      const b = await readBody(request);
      const nextName = b.name ? String(b.name).trim() : ex.name;
      await db.prepare(`UPDATE customers SET name = ?, phone = ?, locality = ?, notes = ? WHERE id = ? AND shop_id = ?`)
        .bind(nextName, b.phone ?? ex.phone, b.locality ?? ex.locality, b.notes ?? ex.notes, cid, shopId).run();
      return jsonResponse({ id: cid, name: nextName });
    }

    if (method === 'POST' && subPath === '/ledger/credit-sale') {
      const b = await readBody(request);
      const cid = Number(b.customerId);
      const amt = Number(b.amountPaise);
      if (!Number.isInteger(cid) || cid < 1 || !Number.isInteger(amt) || amt <= 0) throw new ApiError(400, 'validation_error', 'Valid customerId and amountPaise > 0 required.');
      const cust = await db.prepare(`SELECT id, name FROM customers WHERE id = ? AND shop_id = ?`).bind(cid, shopId).first();
      if (!cust) throw new ApiError(404, 'not_found', 'Customer not found');
      const now = new Date().toISOString();
      const txId = (await db.prepare(`INSERT INTO transactions (shop_id, type, amount_paise, category, customer_id, note, occurred_at, created_at, client_request_id) VALUES (?, 'credit', ?, 'Udhaar', ?, ?, ?, ?, ?)`).bind(shopId, amt, cid, b.note || 'Credit sale', now, now, b.clientRequestId || null).run()).meta.last_row_id;
      await db.prepare(`INSERT INTO ledger_entries (customer_id, transaction_id, direction, amount_paise, occurred_at, note) VALUES (?, ?, 'credit', ?, ?, ?)`).bind(cid, txId, amt, now, b.note || 'Credit sale').run();
      return jsonResponse({ id: txId, customerId: cid, customerName: cust.name, amountPaise: amt, balancePaise: await getCustomerBal(db, shopId, cid) }, 201);
    }

    if (method === 'POST' && subPath === '/ledger/payment') {
      const b = await readBody(request);
      const cid = Number(b.customerId);
      const amt = Number(b.amountPaise);
      if (!Number.isInteger(cid) || cid < 1 || !Number.isInteger(amt) || amt <= 0) throw new ApiError(400, 'validation_error', 'Valid customerId and amountPaise > 0 required.');
      const cust = await db.prepare(`SELECT id, name FROM customers WHERE id = ? AND shop_id = ?`).bind(cid, shopId).first();
      if (!cust) throw new ApiError(404, 'not_found', 'Customer not found');
      const curBal = await getCustomerBal(db, shopId, cid);
      if (amt > curBal && !b.allowOverpayment) {
        throw new ApiError(409, 'overpayment_confirmation_required', `Payment exceeds ${cust.name}'s balance of ₹${(curBal / 100).toFixed(2)}. Confirm overpayment explicitly.`);
      }
      const now = new Date().toISOString();
      const txId = (await db.prepare(`INSERT INTO transactions (shop_id, type, amount_paise, category, customer_id, note, occurred_at, created_at, client_request_id) VALUES (?, 'payment', ?, 'Udhaar Payment', ?, ?, ?, ?, ?)`).bind(shopId, amt, cid, b.note || 'Payment received', now, now, b.clientRequestId || null).run()).meta.last_row_id;
      await db.prepare(`INSERT INTO ledger_entries (customer_id, transaction_id, direction, amount_paise, occurred_at, note) VALUES (?, ?, 'payment', ?, ?, ?)`).bind(cid, txId, amt, now, b.note || 'Payment received').run();
      return jsonResponse({ id: txId, customerId: cid, customerName: cust.name, amountPaise: amt, balancePaise: await getCustomerBal(db, shopId, cid) }, 201);
    }

    if (method === 'POST' && subPath === '/ledger/compound-sale') {
      const b = await readBody(request);
      const cid = b.customerId ? Number(b.customerId) : null;
      const total = Number(b.totalAmountPaise);
      const paid = Number(b.paidAmountPaise || 0);
      if (!Number.isInteger(total) || total <= 0) throw new ApiError(400, 'validation_error', 'Total amount must be positive.');
      if (!cid && paid < total) throw new ApiError(400, 'validation_error', 'Customer is required for unpaid udhaar.');
      const cust = cid ? await db.prepare(`SELECT id, name FROM customers WHERE id = ? AND shop_id = ?`).bind(cid, shopId).first() : null;
      if (cid && !cust) throw new ApiError(404, 'not_found', 'Customer not found');

      const now = new Date().toISOString();
      const txType = cid && paid < total ? 'credit' : 'sale';
      const txId = (await db.prepare(`INSERT INTO transactions (shop_id, type, amount_paise, category, customer_id, note, occurred_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).bind(shopId, txType, total, txType === 'credit' ? 'Udhaar' : 'Counter Sales', cid, b.note || 'Shop purchase', now, now).run()).meta.last_row_id;

      for (const it of b.items || []) {
        const q = Math.max(1, Math.round(Number(it.quantity || 1)));
        const up = Math.round(Number(it.unitPricePaise || 0));
        await db.prepare(`INSERT INTO transaction_items (transaction_id, product_id, quantity, unit_price_paise) VALUES (?, ?, ?, ?)`).bind(txId, it.productId || null, q, up).run();
        if (it.productId) {
          const prod = await db.prepare(`SELECT * FROM products WHERE id = ? AND shop_id = ?`).bind(Number(it.productId), shopId).first();
          if (prod) {
            const conv = convertQty(Number(it.quantity || 1), it.unit || prod.unit, prod.unit);
            const ded = conv.ok ? Math.round(conv.quantity) : 0;
            if (ded > 0 && prod.stock_qty >= ded) {
              await db.prepare(`UPDATE products SET stock_qty = stock_qty - ? WHERE id = ? AND shop_id = ?`).bind(ded, prod.id, shopId).run();
              await db.prepare(`INSERT INTO stock_movements (product_id, quantity_delta, reason, transaction_id, occurred_at) VALUES (?, ?, 'sale', ?, ?)`).bind(prod.id, -ded, txId, now).run();
            }
          }
        }
      }

      if (cid && txType === 'credit') {
        await db.prepare(`INSERT INTO ledger_entries (customer_id, transaction_id, direction, amount_paise, occurred_at, note) VALUES (?, ?, 'credit', ?, ?, ?)`).bind(cid, txId, total, now, b.note || 'Credit purchase').run();
        if (paid > 0) {
          const pTx = (await db.prepare(`INSERT INTO transactions (shop_id, type, amount_paise, category, customer_id, note, occurred_at, created_at) VALUES (?, 'payment', ?, 'Udhaar Payment', ?, ?, ?, ?)`).bind(shopId, paid, cid, 'Initial payment', now, now).run()).meta.last_row_id;
          await db.prepare(`INSERT INTO ledger_entries (customer_id, transaction_id, direction, amount_paise, occurred_at, note) VALUES (?, ?, 'payment', ?, ?, ?)`).bind(cid, pTx, paid, now, 'Initial payment').run();
        }
      }

      return jsonResponse({
        transactionId: txId,
        customerId: cid,
        customerName: cust?.name || null,
        totalPaise: total,
        paidPaise: paid,
        customerBalancePaise: cid ? await getCustomerBal(db, shopId, cid) : 0,
      }, 201);
    }

    if (subPath === '/products') {
      if (method === 'GET') {
        const q = `%${(url.searchParams.get('q') || '').trim().toLowerCase()}%`;
        const rows = (await db.prepare(
          `SELECT id, name, unit, selling_price_paise AS sellingPricePaise, cost_price_paise AS costPricePaise, stock_qty AS stockQty, low_stock_threshold AS lowStockThreshold, active
           FROM products WHERE shop_id = ? AND active = 1 AND LOWER(name) LIKE ? ORDER BY LOWER(name) ASC`,
        ).bind(shopId, q).all()).results || [];
        return jsonResponse(rows.map((p) => ({ ...p, isLowStock: p.stockQty <= p.lowStockThreshold })));
      }
      if (method === 'POST') {
        const b = await readBody(request);
        const name = String(b.name || '').trim();
        const unit = ALLOWED_UNITS.includes(b.unit) ? b.unit : 'pcs';
        const sell = Number(b.sellingPricePaise || 0);
        const qty = Number(b.stockQty || 0);
        if (name.length < 2) throw new ApiError(400, 'validation_error', 'Product name required.');
        const res = await db.prepare(`INSERT INTO products (shop_id, name, unit, selling_price_paise, cost_price_paise, stock_qty, low_stock_threshold) VALUES (?, ?, ?, ?, ?, ?, ?)`)
          .bind(shopId, name, unit, sell, b.costPricePaise ?? null, qty, Number(b.lowStockThreshold || 5)).run();
        return jsonResponse({ id: res.meta.last_row_id, name, unit, sellingPricePaise: sell, stockQty: qty }, 201);
      }
    }

    if (method === 'GET' && subPath === '/stock-movements') {
      const rows = (await db.prepare(
        `SELECT sm.id, sm.product_id AS productId, p.name AS productName, p.unit, sm.quantity_delta AS quantityDelta, sm.reason, sm.occurred_at AS occurredAt
         FROM stock_movements sm JOIN products p ON p.id = sm.product_id WHERE p.shop_id = ? ORDER BY sm.occurred_at DESC, sm.id DESC LIMIT 60`,
      ).bind(shopId).all()).results || [];
      return jsonResponse(rows);
    }

    if (method === 'POST' && subPath === '/stock-movements') {
      const b = await readBody(request);
      const pid = Number(b.productId);
      const delta = Number(b.quantityDelta);
      const prod = await db.prepare(`SELECT * FROM products WHERE id = ? AND shop_id = ?`).bind(pid, shopId).first();
      if (!prod) throw new ApiError(404, 'not_found', 'Product not found');
      const nextQty = prod.stock_qty + delta;
      if (nextQty < 0) throw new ApiError(409, 'insufficient_stock', `Insufficient stock for ${prod.name}.`);
      const now = new Date().toISOString();
      let txId = null;
      if (delta < 0 && b.recordSale) {
        const amt = Number(b.saleAmountPaise || Math.abs(delta) * prod.selling_price_paise);
        txId = (await db.prepare(`INSERT INTO transactions (shop_id, type, amount_paise, category, note, occurred_at, created_at) VALUES (?, 'sale', ?, 'Counter Sales', ?, ?, ?)`).bind(shopId, amt, b.note || prod.name, now, now).run()).meta.last_row_id;
      }
      await db.prepare(`UPDATE products SET stock_qty = ? WHERE id = ? AND shop_id = ?`).bind(nextQty, pid, shopId).run();
      await db.prepare(`INSERT INTO stock_movements (product_id, quantity_delta, reason, transaction_id, occurred_at) VALUES (?, ?, ?, ?, ?)`).bind(pid, delta, b.reason || 'adjustment', txId, now).run();
      return jsonResponse({ productId: pid, productName: prod.name, unit: prod.unit, stockQty: nextQty, transactionId: txId }, 201);
    }

    if (method === 'GET' && subPath === '/transactions') {
      const type = url.searchParams.get('type');
      const conds = [`t.shop_id = ?`];
      const params = [shopId];
      if (type) { conds.push(`t.type = ?`); params.push(type); }
      const rows = (await db.prepare(
        `SELECT t.id, t.type, t.amount_paise AS amountPaise, t.category, t.customer_id AS customerId, c.name AS customerName, t.note, t.occurred_at AS occurredAt, t.status
         FROM transactions t LEFT JOIN customers c ON c.id = t.customer_id WHERE ${conds.join(' AND ')} ORDER BY t.occurred_at DESC, t.id DESC LIMIT 100`,
      ).bind(...params).all()).results || [];
      return jsonResponse(rows);
    }

    if (method === 'POST' && subPath === '/transactions/sales') {
      const b = await readBody(request);
      const amt = Number(b.amountPaise);
      if (!Number.isInteger(amt) || amt <= 0) throw new ApiError(400, 'validation_error', 'Sale amount must be positive.');
      const now = new Date().toISOString();
      const txId = (await db.prepare(`INSERT INTO transactions (shop_id, type, amount_paise, category, note, occurred_at, created_at) VALUES (?, 'sale', ?, ?, ?, ?, ?)`).bind(shopId, amt, b.category || 'Counter Sales', b.note || null, now, now).run()).meta.last_row_id;
      return jsonResponse({ id: txId, type: 'sale', amountPaise: amt }, 201);
    }

    if (method === 'POST' && subPath === '/transactions/expenses') {
      const b = await readBody(request);
      const amt = Number(b.amountPaise);
      if (!Number.isInteger(amt) || amt <= 0) throw new ApiError(400, 'validation_error', 'Expense amount must be positive.');
      const now = new Date().toISOString();
      const txId = (await db.prepare(`INSERT INTO transactions (shop_id, type, amount_paise, category, note, occurred_at, created_at) VALUES (?, 'expense', ?, ?, ?, ?, ?)`).bind(shopId, amt, b.category || 'General', b.note || null, now, now).run()).meta.last_row_id;
      return jsonResponse({ id: txId, type: 'expense', amountPaise: amt }, 201);
    }

    const revMatch = subPath.match(/^\/transactions\/(\d+)\/reverse$/);
    if (method === 'POST' && revMatch) {
      const tid = Number(revMatch[1]);
      const orig = await db.prepare(`SELECT * FROM transactions WHERE id = ? AND shop_id = ?`).bind(tid, shopId).first();
      if (!orig) throw new ApiError(404, 'not_found', 'Transaction not found');
      if (orig.status === 'reversed') throw new ApiError(409, 'already_reversed', 'Already reversed');
      const now = new Date().toISOString();
      await db.prepare(`UPDATE transactions SET status = 'reversed' WHERE id = ? AND shop_id = ?`).bind(tid, shopId).run();
      const revId = (await db.prepare(`INSERT INTO transactions (shop_id, type, amount_paise, category, customer_id, note, occurred_at, created_at, reverses_id) VALUES (?, 'reversal', ?, 'Reversal', ?, ?, ?, ?, ?)`).bind(shopId, orig.amount_paise, orig.customer_id, `Reversal of #${tid}`, now, now, tid).run()).meta.last_row_id;
      return jsonResponse({ reversedTransactionId: tid, reversalId: revId, status: 'reversed' }, 201);
    }

    if (subPath === '/reminders') {
      if (method === 'GET') {
        const inc = url.searchParams.get('includeCompleted') !== 'false';
        const rows = (await db.prepare(`SELECT id, title, due_at AS dueAt, completed_at AS completedAt, created_at AS createdAt FROM reminders WHERE shop_id = ? ${inc ? '' : 'AND completed_at IS NULL'} ORDER BY id DESC`).bind(shopId).all()).results || [];
        return jsonResponse(rows);
      }
      if (method === 'POST') {
        const b = await readBody(request);
        const title = String(b.title || '').trim();
        if (title.length < 2) throw new ApiError(400, 'validation_error', 'Reminder title required.');
        const now = new Date().toISOString();
        const res = await db.prepare(`INSERT INTO reminders (shop_id, title, due_at, created_at) VALUES (?, ?, ?, ?)`).bind(shopId, title, b.dueAt || null, now).run();
        return jsonResponse({ id: res.meta.last_row_id, title, dueAt: b.dueAt || null, completedAt: null, createdAt: now }, 201);
      }
    }

    const remPatch = subPath.match(/^\/reminders\/(\d+)$/);
    if (method === 'PATCH' && remPatch) {
      const rid = Number(remPatch[1]);
      const ex = await db.prepare(`SELECT * FROM reminders WHERE id = ? AND shop_id = ?`).bind(rid, shopId).first();
      if (!ex) throw new ApiError(404, 'not_found', 'Reminder not found');
      const b = await readBody(request);
      const comp = b.completed === undefined ? ex.completed_at : b.completed ? new Date().toISOString() : null;
      await db.prepare(`UPDATE reminders SET completed_at = ? WHERE id = ? AND shop_id = ?`).bind(comp, rid, shopId).run();
      return jsonResponse({ id: rid, title: ex.title, completedAt: comp });
    }

    if (method === 'POST' && subPath === '/assistant/detect-language') {
      const b = await readBody(request);
      return jsonResponse(detectLanguage(b.text, b.hint));
    }

    if (method === 'POST' && subPath === '/agent/calculate') {
      const calc = calculateUnitPrice(await readBody(request));
      if (!calc.ok) throw new ApiError(400, 'calculation_error', calc.error);
      return jsonResponse(calc);
    }

    if (method === 'POST' && subPath === '/agent/message') {
      const b = await readBody(request);
      return jsonResponse(await processD1AgentMessage({ db, env, shopId, text: b.text, responseLanguage: b.responseLanguage || 'auto', context: b.context || {} }));
    }

    if (method === 'POST' && subPath === '/translation') {
      const b = await readBody(request);
      return jsonResponse(await translateWithD1Env(env, b));
    }

    return jsonResponse({ error: { code: 'not_found', message: 'Unknown API route' } }, 404);
  } catch (err) {
    if (err instanceof ApiError) {
      return jsonResponse({ error: { code: err.code, message: err.message, fields: err.fields } }, err.status);
    }
    return jsonResponse({ error: { code: 'internal', message: err.message || 'Server error' } }, 500);
  }
}
