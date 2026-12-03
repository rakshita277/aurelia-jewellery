'use strict';
/**
 * Demo data: categories, 30 products with images, an admin, five customers and ~48 sample orders.
 *   npm run seed    -> fills an empty database (does nothing if data already exists)
 *   npm run reset   -> wipes everything and seeds again
 */
const bcrypt = require('bcryptjs');
const config = require('./config');
const db = require('./db');
const { categories, products } = require('./seed-data');
const { addHistory } = require('./services/orders');

const CUSTOMER_PASSWORD = 'Customer@123';

const CUSTOMERS = [
  { name: 'Ananya Rao', email: 'customer@aurelia.test', phone: '9845012345', city: 'Bengaluru', state: 'Karnataka', pincode: '560001', address: '14, 3rd Cross, Indiranagar' },
  { name: 'Meera Iyer', email: 'meera.iyer@example.com', phone: '9444098765', city: 'Chennai', state: 'Tamil Nadu', pincode: '600017', address: '22, Usman Road, T. Nagar' },
  { name: 'Kavya Nair', email: 'kavya.nair@example.com', phone: '9847011223', city: 'Kochi', state: 'Kerala', pincode: '682016', address: 'Flat 5B, Marine Drive Apartments' },
  { name: 'Rohan Mehta', email: 'rohan.mehta@example.com', phone: '9820034567', city: 'Mumbai', state: 'Maharashtra', pincode: '400050', address: '8, Hill Road, Bandra West' },
  { name: 'Priya Sharma', email: 'priya.sharma@example.com', phone: '9810076543', city: 'New Delhi', state: 'Delhi', pincode: '110017', address: 'C-41, Malviya Nagar' },
];

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const iso = (d) => `${d.toISOString().slice(0, 19)}Z`;

function wipe() {
  db.exec(`
    DELETE FROM payments; DELETE FROM order_status_history; DELETE FROM order_items; DELETE FROM orders;
    DELETE FROM wishlist_items; DELETE FROM product_images; DELETE FROM products; DELETE FROM categories; DELETE FROM users;
    DELETE FROM sqlite_sequence;
  `);
}

function seedOrders(customerRows, productRows) {
  const rand = rng(42);
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const insertOrder = db.prepare(`INSERT INTO orders (user_id, status, payment_method, payment_status, subtotal, shipping_fee, total,
      ship_name, ship_phone, ship_address, ship_city, ship_state, ship_pincode, tracking_number, created_at, updated_at)
    VALUES (@user_id, @status, @payment_method, @payment_status, @subtotal, @shipping_fee, @total,
      @ship_name, @ship_phone, @ship_address, @ship_city, @ship_state, @ship_pincode, @tracking_number, @created_at, @created_at)`);
  const insertItem = db.prepare('INSERT INTO order_items (order_id, product_id, name, sku, image, price, quantity) VALUES (?, ?, ?, ?, ?, ?, ?)');
  const insertHistory = db.prepare('INSERT INTO order_status_history (order_id, status, note, created_at) VALUES (?, ?, ?, ?)');
  const insertPayment = db.prepare(`INSERT INTO payments (order_id, provider, gateway_order_id, gateway_payment_id, status, amount, method, card_last4, created_at, updated_at)
    VALUES (?, 'mock', ?, ?, 'paid', ?, ?, ?, ?, ?)`);

  const sellable = productRows.filter((p) => p.price < 300000);
  const FLOW = ['Placed', 'Processing', 'Shipped', 'Delivered'];

  for (let i = 0; i < 48; i++) {
    const daysAgo = Math.floor(Math.pow(rand(), 1.35) * 60);
    const created = new Date(Date.now() - daysAgo * 864e5 - rand() * 36e5 * 10);
    const customer = i < 7 ? customerRows[0] : pick(customerRows);

    const count = 1 + Math.floor(rand() * 3);
    const lines = [];
    while (lines.length < count) {
      const p = pick(sellable);
      if (!lines.some((l) => l.p.id === p.id)) lines.push({ p, quantity: rand() < 0.2 ? 2 : 1 });
    }
    const subtotal = lines.reduce((s, l) => s + l.p.price * l.quantity, 0);
    const fee = subtotal >= config.shipping.freeAbove ? 0 : config.shipping.fee;
    const total = subtotal + fee;
    const cod = total <= config.shipping.codLimit && rand() < 0.3;

    // older orders are mostly delivered; recent ones are still moving
    let status;
    const r = rand();
    if (daysAgo > 12) status = r < 0.86 ? 'Delivered' : r < 0.93 ? 'Cancelled' : 'Shipped';
    else if (daysAgo > 4) status = r < 0.45 ? 'Delivered' : r < 0.8 ? 'Shipped' : r < 0.9 ? 'Processing' : 'Cancelled';
    else status = r < 0.45 ? 'Placed' : r < 0.8 ? 'Processing' : r < 0.9 ? 'Shipped' : 'Pending Payment';

    let paymentStatus;
    if (status === 'Pending Payment') paymentStatus = 'Pending';
    else if (cod) paymentStatus = status === 'Delivered' ? 'Paid' : 'COD';
    else paymentStatus = status === 'Cancelled' ? 'Refund Initiated' : 'Paid';

    const tracking = ['Shipped', 'Delivered'].includes(status) ? `BD${String(Math.floor(rand() * 1e9)).padStart(9, '0')}IN` : '';
    const { lastInsertRowid } = insertOrder.run({
      user_id: customer.id, status, payment_method: cod ? 'cod' : 'online', payment_status: paymentStatus,
      subtotal, shipping_fee: fee, total, ship_name: customer.name, ship_phone: customer.phone,
      ship_address: customer.address, ship_city: customer.city, ship_state: customer.state, ship_pincode: customer.pincode,
      tracking_number: tracking, created_at: iso(created),
    });
    const id = Number(lastInsertRowid);
    db.prepare('UPDATE orders SET order_number = ? WHERE id = ?').run(`AUR-${1000 + id}`, id);
    for (const { p, quantity } of lines) insertItem.run(id, p.id, p.name, p.sku, p.image, p.price, quantity);

    // status timeline, a few hours apart
    let t = created.getTime();
    const step = (s, note) => { insertHistory.run(id, s, note, iso(new Date(t))); t += 6 * 36e5 + rand() * 20 * 36e5; };
    if (status === 'Pending Payment') {
      step('Pending Payment', 'Waiting for payment.');
    } else {
      step('Placed', cod ? 'Order placed, pay on delivery.' : 'Payment received.');
      if (status === 'Cancelled') step('Cancelled', cod ? 'Order cancelled.' : 'Cancelled. Refund initiated.');
      else for (const s of FLOW.slice(1, FLOW.indexOf(status) + 1)) step(s, s === 'Shipped' ? `Tracking number ${tracking}` : '');
    }
    if (!cod && status !== 'Pending Payment') {
      insertPayment.run(id, `order_seed_${id}`, `pay_seed_${id}`, total * 100, rand() < 0.35 ? 'upi' : 'card', rand() < 0.35 ? null : '1111', iso(created), iso(created));
    }
  }
}

function seed({ reset = false } = {}) {
  if (reset) wipe();
  if (db.prepare('SELECT COUNT(*) AS n FROM categories').get().n > 0) return false;

  db.transaction(() => {
    const addUser = db.prepare('INSERT INTO users (name, email, phone, password_hash, role) VALUES (?, ?, ?, ?, ?)');
    addUser.run('Store Admin', config.admin.email, null, bcrypt.hashSync(config.admin.password, 10), 'admin');
    const customerHash = bcrypt.hashSync(CUSTOMER_PASSWORD, 10);
    const customerRows = CUSTOMERS.map((c) => ({ ...c, id: Number(addUser.run(c.name, c.email, c.phone, customerHash, 'customer').lastInsertRowid) }));

    const catIds = {};
    for (const c of categories) {
      const info = db.prepare('INSERT INTO categories (name, slug, description, image, sort_order) VALUES (?, ?, ?, ?, ?)')
        .run(c.name, c.slug, c.description, `/images/categories/${c.slug}.svg`, c.sort_order);
      catIds[c.slug] = Number(info.lastInsertRowid);
    }

    const insertProduct = db.prepare(`INSERT INTO products (category_id, sku, name, slug, description, price, original_price, metal, purity, weight_grams, gem_details, stock, is_featured)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    const insertImage = db.prepare('INSERT INTO product_images (product_id, url, position) VALUES (?, ?, ?)');
    const productRows = products.map((p) => {
      const id = Number(insertProduct.run(catIds[p.category], p.sku, p.name, p.slug, p.description, p.price, p.originalPrice,
        p.metal, p.purity, p.weight, p.gem || '', p.stock, p.featured ? 1 : 0).lastInsertRowid);
      p.images.forEach((url, i) => insertImage.run(id, url, i));
      return { id, name: p.name, sku: p.sku, price: p.price, image: p.images[0] };
    });

    for (const id of [1, 4, 8]) db.prepare('INSERT INTO wishlist_items (user_id, product_id) VALUES (?, ?)').run(customerRows[0].id, productRows[id].id);
    seedOrders(customerRows, productRows);
  })();
  return true;
}

module.exports = { seed, CUSTOMER_PASSWORD };

if (require.main === module) {
  const did = seed({ reset: process.argv.includes('--reset') });
  console.log(did ? 'Database seeded with demo data.' : 'Database already has data. Use "npm run reset" to start over.');
  if (did) {
    console.log(`  Admin:    ${config.admin.email} / ${config.admin.password}`);
    console.log(`  Customer: ${CUSTOMERS[0].email} / ${CUSTOMER_PASSWORD}`);
  }
}
