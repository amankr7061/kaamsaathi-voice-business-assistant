import { db, nowIso } from './database.js';
import { hashPassword } from '../utils/security.js';

function todayWithinDay(hoursBack) {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 5, 0, 0).getTime();
  const candidate = now.getTime() - hoursBack * 3600 * 1000;
  return new Date(Math.max(startOfToday, candidate)).toISOString();
}

function daysAgo(days, hour = 11) {
  const dt = new Date();
  dt.setDate(dt.getDate() - days);
  dt.setHours(hour, 15, 0, 0);
  return dt.toISOString();
}

function hoursAhead(hours) {
  return new Date(Date.now() + hours * 3600 * 1000).toISOString();
}

/**
 * Seed fictional demo shop data ("Sharma Kirana Store") and demo account (9800000000 / demo1234)
 * only when no shops or users exist yet. Never commits real customer data.
 */
export function seedIfEmpty() {
  const existingUsers = db.prepare(`SELECT COUNT(*) AS count FROM users`).get().count;
  const existingShops = db.prepare(`SELECT COUNT(*) AS count FROM shops`).get().count;
  const existingCustomers = db.prepare(`SELECT COUNT(*) AS count FROM customers`).get().count;

  const insertSetting = db.prepare(`INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)`);
  const insertCustomer = db.prepare(
    `INSERT INTO customers (shop_id, name, phone, locality, notes, due_date, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );
  const insertProduct = db.prepare(
    `INSERT INTO products (shop_id, name, unit, selling_price_paise, cost_price_paise, stock_qty, low_stock_threshold, active)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1)`,
  );
  const insertTx = db.prepare(
    `INSERT INTO transactions (shop_id, type, amount_paise, category, customer_id, note, occurred_at, created_at, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'posted')`,
  );
  const insertItem = db.prepare(
    `INSERT INTO transaction_items (transaction_id, product_id, quantity, unit_price_paise, cost_price_paise)
     VALUES (?, ?, ?, ?, ?)`,
  );
  const insertLedger = db.prepare(
    `INSERT INTO ledger_entries (customer_id, transaction_id, direction, amount_paise, occurred_at, note)
     VALUES (?, ?, ?, ?, ?, ?)`,
  );
  const insertMovement = db.prepare(
    `INSERT INTO stock_movements (product_id, quantity_delta, reason, transaction_id, occurred_at)
     VALUES (?, ?, ?, ?, ?)`,
  );
  const insertReminder = db.prepare(
    `INSERT INTO reminders (shop_id, title, due_at, created_at) VALUES (?, ?, ?, ?)`,
  );

  let didSeed = false;

  const runSeed = db.transaction(() => {
    const now = nowIso();
    let demoShopId = 1;

    if (existingShops === 0) {
      const shopRes = db
        .prepare(
          `INSERT INTO shops (name, preferred_language, auto_detect_language, voice_reply, is_demo_data, created_at)
           VALUES ('Sharma Kirana Store', 'hi', 1, 1, 1, ?)`,
        )
        .run(now);
      demoShopId = Number(shopRes.lastInsertRowid);
    } else {
      const firstShop = db.prepare(`SELECT id FROM shops ORDER BY id ASC LIMIT 1`).get();
      demoShopId = firstShop.id;
    }

    if (existingUsers === 0) {
      const userRes = db
        .prepare(
          `INSERT INTO users (name, username, password_hash, created_at)
           VALUES ('Rajesh Sharma (Demo)', '9800000000', ?, ?)`,
        )
        .run(hashPassword('demo1234'), now);
      db.prepare(
        `INSERT OR IGNORE INTO memberships (user_id, shop_id, role, created_at)
         VALUES (?, ?, 'owner', ?)`,
      ).run(userRes.lastInsertRowid, demoShopId, now);
    }

    if (existingCustomers > 0) return;

    didSeed = true;
    insertSetting.run('shop_name', 'Sharma Kirana Store');
    insertSetting.run('preferred_language', 'hi');
    insertSetting.run('auto_detect_language', 'true');
    insertSetting.run('voice_reply', 'true');
    insertSetting.run('is_demo_data', 'true');

    const rameshId = insertCustomer.run(demoShopId, 'Ramesh Kumar', '9800000101', 'Station Road', 'Monthly grocery', null, daysAgo(10)).lastInsertRowid;
    const sunitaId = insertCustomer.run(demoShopId, 'Sunita Devi', '9800000102', 'Gandhi Nagar', 'Daily milk & bread', null, daysAgo(8)).lastInsertRowid;
    insertCustomer.run(demoShopId, 'Manoj Verma', '9800000103', 'Old Market', null, null, daysAgo(6));
    const priyaId = insertCustomer.run(demoShopId, 'Priya Sharma', '9800000104', 'Park Lane', 'Paid in full', null, daysAgo(5)).lastInsertRowid;

    const riceId = insertProduct.run(demoShopId, 'Basmati Chawal', 'kg', 6500, 5200, 24, 8).lastInsertRowid;
    const dalId = insertProduct.run(demoShopId, 'Toor Dal', 'kg', 14000, 11800, 12, 5).lastInsertRowid;
    const milkId = insertProduct.run(demoShopId, 'Full Cream Doodh', 'packet', 3200, 2900, 4, 10).lastInsertRowid;
    const oilId = insertProduct.run(demoShopId, 'Mustard Oil', 'litre', 16500, 14500, 9, 4).lastInsertRowid;
    const breadId = insertProduct.run(demoShopId, 'Brown Bread', 'pcs', 4500, 3600, 3, 6).lastInsertRowid;
    const sugarId = insertProduct.run(demoShopId, 'Chini (Sugar)', 'kg', 4800, 4100, 18, 5).lastInsertRowid;

    for (const [prodId, qty] of [
      [riceId, 24],
      [dalId, 12],
      [milkId, 4],
      [oilId, 9],
      [breadId, 3],
      [sugarId, 18],
    ]) {
      insertMovement.run(prodId, qty, 'opening_stock', null, daysAgo(7));
    }

    const pastSales = [
      [daysAgo(6, 12), 145000, 'Counter Sales'],
      [daysAgo(5, 14), 198000, 'Counter Sales'],
      [daysAgo(4, 16), 162000, 'Counter Sales'],
      [daysAgo(3, 13), 234000, 'Counter Sales'],
      [daysAgo(2, 17), 210000, 'Counter Sales'],
      [daysAgo(1, 18), 255000, 'Counter Sales'],
    ];
    for (const [when, amount, category] of pastSales) {
      insertTx.run(demoShopId, 'sale', amount, category, null, 'Daily counter bill', when, when);
    }

    insertTx.run(demoShopId, 'expense', 42000, 'Transport', null, 'Wholesale tempo bhada', daysAgo(3, 10), daysAgo(3, 10));
    insertTx.run(demoShopId, 'expense', 35000, 'Electricity', null, 'Shop electricity bill', daysAgo(1, 10), daysAgo(1, 10));

    const sale1Id = insertTx.run(demoShopId, 'sale', 165000, 'Counter Sales', null, 'Morning cash billing', todayWithinDay(3), now).lastInsertRowid;
    insertItem.run(sale1Id, riceId, 5, 6500, 5200);
    insertMovement.run(riceId, -5, 'sale', sale1Id, todayWithinDay(3));

    const sale2Id = insertTx.run(demoShopId, 'sale', 50000, 'Counter Sales', null, 'Walk-in customer oil & sugar', todayWithinDay(2), now).lastInsertRowid;
    insertItem.run(sale2Id, oilId, 2, 16500, 14500);
    insertMovement.run(oilId, -2, 'sale', sale2Id, todayWithinDay(2));

    const cr1Id = insertTx.run(demoShopId, 'credit', 70000, 'Udhaar', rameshId, 'Grocery udhaar', todayWithinDay(4), now).lastInsertRowid;
    insertLedger.run(rameshId, cr1Id, 'credit', 70000, todayWithinDay(4), 'Grocery udhaar');

    const cr2Id = insertTx.run(demoShopId, 'credit', 20000, 'Udhaar', rameshId, 'Atta & dal udhaar', daysAgo(2, 15), daysAgo(2, 15)).lastInsertRowid;
    insertLedger.run(rameshId, cr2Id, 'credit', 20000, daysAgo(2, 15), 'Atta & dal udhaar');

    const pay1Id = insertTx.run(demoShopId, 'payment', 20000, 'Udhaar Payment', rameshId, 'Cash received from Ramesh', todayWithinDay(1), now).lastInsertRowid;
    insertLedger.run(rameshId, pay1Id, 'payment', 20000, todayWithinDay(1), 'Cash received');

    const cr3Id = insertTx.run(demoShopId, 'credit', 50000, 'Udhaar', sunitaId, 'Weekly dairy & ration', daysAgo(1, 16), daysAgo(1, 16)).lastInsertRowid;
    insertLedger.run(sunitaId, cr3Id, 'credit', 50000, daysAgo(1, 16), 'Weekly dairy & ration');

    const cr4Id = insertTx.run(demoShopId, 'credit', 30000, 'Udhaar', priyaId, 'Tea & biscuits', daysAgo(4, 12), daysAgo(4, 12)).lastInsertRowid;
    insertLedger.run(priyaId, cr4Id, 'credit', 30000, daysAgo(4, 12), 'Tea & biscuits');
    const pay2Id = insertTx.run(demoShopId, 'payment', 30000, 'Udhaar Payment', priyaId, 'UPI payment', daysAgo(3, 18), daysAgo(3, 18)).lastInsertRowid;
    insertLedger.run(priyaId, pay2Id, 'payment', 30000, daysAgo(3, 18), 'UPI payment');

    insertTx.run(demoShopId, 'expense', 30000, 'Transport', null, 'Auto delivery charge', todayWithinDay(2), now);

    insertReminder.run(demoShopId, 'Morning doodh supplier ko call karna hai', hoursAhead(10), now);
    insertReminder.run(demoShopId, 'Ramesh ji se ₹700 udhaar follow-up', hoursAhead(24), now);
    insertReminder.run(demoShopId, 'Brown bread & milk stock order karo', hoursAhead(4), now);
  });

  runSeed();
  return didSeed;
}
