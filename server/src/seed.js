import { db, nowIso } from './db.js';

function iso(daysAgo, hour = 11, minute = 0) {
  const date = new Date();
  date.setDate(date.getDate() - daysAgo);
  date.setHours(hour, minute, 0, 0);
  return date.toISOString();
}

/**
 * Inserts clearly-labelled fictional demo data (a kirana shop) once.
 * Returns true when seeding happened.
 */
export function seedIfEmpty() {
  const { count } = db.prepare('SELECT COUNT(*) AS count FROM customers').get();
  if (count > 0) return false;

  const run = db.transaction(() => {
    db.prepare(`INSERT INTO settings (key, value) VALUES ('shop_name', ?)`).run(
      'Sharma Kirana Store',
    );
    db.prepare(`INSERT INTO settings (key, value) VALUES ('demo_seeded_at', ?)`).run(nowIso());

    const addCustomer = db.prepare(
      'INSERT INTO customers (name, phone, created_at) VALUES (?, ?, ?)',
    );
    const ramesh = Number(addCustomer.run('Ramesh Kumar', '98765 43210', iso(20)).lastInsertRowid);
    const sunita = Number(addCustomer.run('Sunita Sharma', '98111 22334', iso(18)).lastInsertRowid);
    const imran = Number(addCustomer.run('Imran Khan', '99000 11223', iso(15)).lastInsertRowid);
    addCustomer.run('Meena Devi', '97654 88990', iso(9));

    const addProduct = db.prepare(
      `INSERT INTO products
         (name, unit, selling_price_paise, cost_price_paise, stock_qty, low_stock_threshold)
       VALUES (?, ?, ?, ?, 0, ?)`,
    );
    const product = (name, unit, sell, cost, opening, threshold) => {
      const id = Number(addProduct.run(name, unit, sell, cost, threshold).lastInsertRowid);
      db.prepare(
        `INSERT INTO stock_movements (product_id, quantity_delta, reason, occurred_at)
         VALUES (?, ?, 'opening', ?)`,
      ).run(id, opening, iso(25));
      db.prepare('UPDATE products SET stock_qty = stock_qty + ? WHERE id = ?').run(opening, id);
      return id;
    };

    const doodh = product('Doodh (500 ml)', 'packet', 3000, 2600, 24, 10);
    const bread = product('Bread', 'packet', 4000, 3400, 12, 5);
    const chai = product('Chai Patti', 'packet', 12000, 10000, 15, 5);
    const sugar = product('Sugar', 'kg', 4500, 3900, 30, 8);
    const rice = product('Rice', 'kg', 6000, 5200, 40, 10);
    const biscuit = product('Biscuit', 'packet', 2000, 1600, 6, 10);

    const addTransaction = db.prepare(
      `INSERT INTO transactions
         (type, amount_paise, category, customer_id, note, occurred_at, created_at, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'posted')`,
    );
    const addItem = db.prepare(
      `INSERT INTO transaction_items
         (transaction_id, product_id, quantity, unit_price_paise, cost_price_paise)
       VALUES (?, ?, ?, ?, ?)`,
    );
    const addMovement = db.prepare(
      `INSERT INTO stock_movements (product_id, quantity_delta, reason, transaction_id, occurred_at)
       VALUES (?, ?, ?, ?, ?)`,
    );
    const addLedger = db.prepare(
      `INSERT INTO ledger_entries (customer_id, transaction_id, direction, amount_paise, occurred_at, note)
       VALUES (?, ?, ?, ?, ?, ?)`,
    );

    const sale = (daysAgo, lines, note) => {
      const at = iso(daysAgo, 12);
      const total = lines.reduce((sum, [, qty, price]) => sum + qty * price, 0);
      const id = Number(
        addTransaction.run('sale', total, null, null, note ?? null, at, at).lastInsertRowid,
      );
      for (const [productId, qty, price, cost] of lines) {
        addItem.run(id, productId, qty, price, cost);
        db.prepare('UPDATE products SET stock_qty = stock_qty - ? WHERE id = ?').run(qty, productId);
        addMovement.run(productId, -qty, 'sale', id, at);
      }
    };

    const expense = (daysAgo, amount, category, note) => {
      const at = iso(daysAgo, 18);
      addTransaction.run('expense', amount, category, null, note ?? null, at, at);
    };

    const credit = (daysAgo, customerId, amount, note) => {
      const at = iso(daysAgo, 10);
      const id = Number(
        addTransaction.run('credit', amount, null, customerId, note, at, at).lastInsertRowid,
      );
      addLedger.run(customerId, id, 'credit', amount, at, note);
    };

    const payment = (daysAgo, customerId, amount, note) => {
      const at = iso(daysAgo, 16);
      const id = Number(
        addTransaction.run('payment', amount, null, customerId, note, at, at).lastInsertRowid,
      );
      addLedger.run(customerId, id, 'payment', amount, at, note);
    };

    sale(6, [
      [rice, 5, 6000, 5200],
      [sugar, 2, 4500, 3900],
    ]);
    sale(3, [
      [doodh, 10, 3000, 2600],
      [bread, 5, 4000, 3400],
    ]);
    sale(2, [
      [chai, 2, 12000, 10000],
      [biscuit, 3, 2000, 1600],
    ]);
    sale(1, [
      [rice, 3, 6000, 5200],
      [sugar, 1, 4500, 3900],
    ]);
    sale(0, [
      [doodh, 4, 3000, 2600],
      [bread, 2, 4000, 3400],
    ]);

    expense(5, 30000, 'Transport', 'Tempo se maal aaya');
    expense(2, 15000, 'Bijli', 'Electricity bill');
    expense(0, 8000, 'Chai-nashta');

    credit(5, sunita, 30000, 'Monthly grocery udhaar');
    credit(4, ramesh, 50000, 'Grocery udhaar');
    credit(1, imran, 35000, 'Biscuit carton udhaar');
    payment(3, sunita, 20000, 'Part payment');

    const addReminder = db.prepare(
      'INSERT INTO reminders (title, due_at, created_at) VALUES (?, ?, ?)',
    );
    addReminder.run('Supplier ko call karna', iso(0, 18), nowIso());
    addReminder.run('Doodh ka payment dena', iso(-1, 10), nowIso());
  });

  run();
  return true;
}
