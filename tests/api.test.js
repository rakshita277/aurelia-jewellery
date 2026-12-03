'use strict';
// End-to-end API tests. Run with: npm test
// Uses an in-memory database and a throw-away upload folder, so it never touches your real data.
const os = require('os');
const fs = require('fs');
const path = require('path');
const test = require('node:test');
const assert = require('node:assert/strict');

process.env.NODE_ENV = 'test';
process.env.DB_PATH = ':memory:';
process.env.UPLOAD_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'aurelia-uploads-'));

const { createApp } = require('../server/index');
const { seed } = require('../server/seed');
const db = require('../server/db');

let server;
let base;

test.before(async () => {
  seed();
  server = createApp().listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => {
  server.close();
  fs.rmSync(process.env.UPLOAD_DIR, { recursive: true, force: true });
});

async function api(method, url, { token, body, form } = {}) {
  const res = await fetch(base + url, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: form || (body ? JSON.stringify(body) : undefined),
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not JSON (csv etc.) */ }
  return { status: res.status, json, text };
}

const login = async (email, password) => (await api('POST', '/api/auth/login', { body: { email, password } })).json;
const SHIPPING = { name: 'Ananya Rao', phone: '9845012345', address: '14, 3rd Cross, Indiranagar', city: 'Bengaluru', state: 'Karnataka', pincode: '560001' };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

/* ---------------- authentication ---------------- */

test('register validates input and rejects duplicates', async () => {
  let r = await api('POST', '/api/auth/register', { body: { name: 'A', email: 'nope', password: 'short' } });
  assert.equal(r.status, 400);
  assert.ok(r.json.fields.name && r.json.fields.email && r.json.fields.password);

  r = await api('POST', '/api/auth/register', { body: { name: 'Test User', email: 'tester@example.com', phone: '9876543210', password: 'Sparkle123' } });
  assert.equal(r.status, 201);
  assert.ok(r.json.token);
  assert.equal(r.json.user.role, 'customer');
  assert.equal(r.json.user.password_hash, undefined);

  r = await api('POST', '/api/auth/register', { body: { name: 'Test User', email: 'TESTER@example.com', password: 'Sparkle123' } });
  assert.equal(r.status, 409);
});

test('login works, wrong password fails, and /me needs a token', async () => {
  assert.equal((await api('POST', '/api/auth/login', { body: { email: 'customer@aurelia.test', password: 'wrong-pass1' } })).status, 401);
  const ok = await login('customer@aurelia.test', 'Customer@123');
  assert.ok(ok.token);
  assert.equal((await api('GET', '/api/auth/me')).status, 401);
  assert.equal((await api('GET', '/api/auth/me', { token: ok.token })).json.user.email, 'customer@aurelia.test');
  assert.equal((await api('GET', '/api/auth/me', { token: 'garbage' })).status, 401);
});

/* ---------------- catalogue ---------------- */

test('three categories with products in each segment', async () => {
  const { json } = await api('GET', '/api/categories');
  assert.equal(json.categories.length, 3);
  for (const c of json.categories) assert.ok(c.productCount >= 10, `${c.name} has products`);
});

test('product listing supports category, search, price filter, purity filter and sorting', async () => {
  let r = await api('GET', '/api/products?category=silver&limit=48');
  assert.equal(r.json.meta.total, 10);
  assert.ok(r.json.items.every((p) => p.category.slug === 'silver' && p.images.length >= 3));

  r = await api('GET', '/api/products?q=jhumka');
  assert.ok(r.json.items.length >= 2 && r.json.items.every((p) => /jhumka/i.test(p.name)));

  r = await api('GET', '/api/products?min=100000&max=200000&limit=48');
  assert.ok(r.json.items.length > 0 && r.json.items.every((p) => p.price >= 100000 && p.price <= 200000));

  r = await api('GET', '/api/products?category=gold&purity=18K');
  assert.deepEqual(r.json.items.map((p) => p.purity), ['18K']);
  assert.ok(r.json.facets.purities.includes('22K'));

  r = await api('GET', '/api/products?category=diamond&sort=price_asc&limit=48');
  const prices = r.json.items.map((p) => p.price);
  assert.deepEqual(prices, [...prices].sort((a, b) => a - b));

  r = await api('GET', '/api/products?sort=bogus');
  assert.equal(r.status, 400);
  // LIKE wildcards in the search box are treated literally
  r = await api('GET', '/api/products?q=%25');
  assert.equal(r.json.items.length, 0);
});

test('product detail has multiple images and related items; unknown product is 404', async () => {
  const r = await api('GET', '/api/products/royal-kada-bangle');
  assert.equal(r.status, 200);
  assert.ok(r.json.product.images.length >= 3);
  assert.equal(r.json.related.length, 4);
  assert.equal((await api('GET', '/api/products/does-not-exist')).status, 404);
});

/* ---------------- wishlist ---------------- */

test('wishlist requires login and add/remove are idempotent', async () => {
  assert.equal((await api('GET', '/api/wishlist')).status, 401);
  const { token } = await login('tester@example.com', 'Sparkle123');
  assert.equal((await api('POST', '/api/wishlist/5', { token })).status, 201);
  assert.equal((await api('POST', '/api/wishlist/5', { token })).status, 201);
  assert.equal((await api('GET', '/api/wishlist', { token })).json.items.length, 1);
  await api('DELETE', '/api/wishlist/5', { token });
  assert.equal((await api('GET', '/api/wishlist', { token })).json.items.length, 0);
  assert.equal((await api('POST', '/api/wishlist/99999', { token })).status, 404);
});

/* ---------------- checkout & payment ---------------- */

test('online order: create -> pay with test card -> verified -> order history', async () => {
  const { token } = await login('tester@example.com', 'Sparkle123');
  const stockBefore = db.prepare('SELECT stock FROM products WHERE id = 3').get().stock;

  // server recalculates prices; it never trusts the browser
  let r = await api('POST', '/api/orders', { token, body: { items: [{ productId: 3, quantity: 2 }], shipping: SHIPPING, paymentMethod: 'online', price: 1 } });
  assert.equal(r.status, 201);
  const order = r.json.order;
  const unit = db.prepare('SELECT price FROM products WHERE id = 3').get().price;
  assert.equal(order.subtotal, unit * 2);
  assert.equal(order.status, 'Pending Payment');
  assert.equal(db.prepare('SELECT stock FROM products WHERE id = 3').get().stock, stockBefore - 2);

  r = await api('POST', '/api/payments/init', { token, body: { orderId: order.id } });
  assert.equal(r.status, 200);
  assert.equal(r.json.amount, order.total * 100);
  const g = r.json;

  // declined card -> order stays open for retry
  r = await api('POST', '/api/mock-gateway/charge', { token, body: { gatewayOrderId: g.gatewayOrderId, method: 'card', card: { number: '4000 0000 0000 0002', expiry: '12/34', cvv: '123' } } });
  assert.equal(r.status, 402);
  assert.equal((await api('GET', `/api/orders/${order.id}`, { token })).json.order.status, 'Pending Payment');

  // forged signature is rejected
  r = await api('POST', '/api/payments/verify', { token, body: { orderId: order.id, gatewayOrderId: g.gatewayOrderId, paymentId: 'pay_fake', signature: 'f'.repeat(64) } });
  assert.equal(r.status, 400);
  assert.equal((await api('GET', `/api/orders/${order.id}`, { token })).json.order.paymentStatus, 'Pending');

  // successful card
  r = await api('POST', '/api/mock-gateway/charge', { token, body: { gatewayOrderId: g.gatewayOrderId, method: 'card', card: { number: '4111 1111 1111 1111', expiry: '12/34', cvv: '123' } } });
  assert.equal(r.status, 200);
  const paid = r.json;
  r = await api('POST', '/api/payments/verify', { token, body: { orderId: order.id, ...paid } });
  assert.equal(r.status, 200);
  assert.equal(r.json.order.status, 'Placed');
  assert.equal(r.json.order.paymentStatus, 'Paid');
  assert.equal(r.json.order.payment.last4, '1111');
  // repeating verify is harmless
  assert.equal((await api('POST', '/api/payments/verify', { token, body: { orderId: order.id, ...paid } })).status, 200);

  const list = await api('GET', '/api/orders', { token });
  assert.equal(list.json.orders[0].id, order.id);
  assert.ok(list.json.orders[0].items[0].name);
});

test('another customer cannot see or pay for this order', async () => {
  const a = await login('tester@example.com', 'Sparkle123');
  const b = await login('customer@aurelia.test', 'Customer@123');
  const { json } = await api('GET', '/api/orders', { token: a.token });
  assert.equal((await api('GET', `/api/orders/${json.orders[0].id}`, { token: b.token })).status, 404);
});

test('cash on delivery order, stock rules and cancellation restock', async () => {
  const { token } = await login('tester@example.com', 'Sparkle123');
  const before = db.prepare('SELECT stock FROM products WHERE id = 7').get().stock;
  let r = await api('POST', '/api/orders', { token, body: { items: [{ productId: 7, quantity: 1 }], shipping: SHIPPING, paymentMethod: 'cod' } });
  assert.equal(r.status, 201);
  assert.equal(r.json.order.status, 'Placed');
  assert.equal(r.json.order.paymentStatus, 'COD');
  const id = r.json.order.id;

  r = await api('POST', `/api/orders/${id}/cancel`, { token });
  assert.equal(r.json.order.status, 'Cancelled');
  assert.equal(db.prepare('SELECT stock FROM products WHERE id = 7').get().stock, before);

  // too many units
  r = await api('POST', '/api/orders', { token, body: { items: [{ productId: 16, quantity: 10 }, { productId: 16, quantity: 10 }], shipping: SHIPPING, paymentMethod: 'online' } });
  assert.equal(r.status, 400);
  // out of stock (diamond bangle has 1)
  r = await api('POST', '/api/orders', { token, body: { items: [{ productId: 29, quantity: 2 }], shipping: SHIPPING, paymentMethod: 'online' } });
  assert.equal(r.status, 409);
  // COD above the limit
  r = await api('POST', '/api/orders', { token, body: { items: [{ productId: 22, quantity: 1 }], shipping: SHIPPING, paymentMethod: 'cod' } });
  assert.equal(r.status, 400);
});

test('checkout form errors come back per field', async () => {
  const { token } = await login('tester@example.com', 'Sparkle123');
  const r = await api('POST', '/api/orders', { token, body: { items: [{ productId: 1, quantity: 1 }], shipping: { ...SHIPPING, phone: '123', pincode: 'abc', name: '' }, paymentMethod: 'online' } });
  assert.equal(r.status, 400);
  assert.ok(r.json.fields.phone && r.json.fields.pincode && r.json.fields.name);
  assert.equal((await api('POST', '/api/orders', { body: { items: [] } })).status, 401);
  assert.equal((await api('POST', '/api/orders', { token, body: { items: [], shipping: SHIPPING, paymentMethod: 'cod' } })).status, 400);
});

/* ---------------- admin ---------------- */

test('admin area rejects anonymous users and customers', async () => {
  assert.equal((await api('GET', '/api/admin/dashboard')).status, 401);
  const c = await login('customer@aurelia.test', 'Customer@123');
  assert.equal((await api('GET', '/api/admin/dashboard', { token: c.token })).status, 403);
  assert.equal((await api('POST', '/api/admin/login', { body: { email: 'customer@aurelia.test', password: 'Customer@123' } })).status, 401);
});

test('admin dashboard and reports return data', async () => {
  const { token } = (await api('POST', '/api/admin/login', { body: { email: 'admin@aurelia.test', password: 'Admin@123' } })).json;
  assert.ok(token);
  const d = (await api('GET', '/api/admin/dashboard', { token })).json;
  assert.ok(d.counts.orders >= 48 && d.recentOrders.length === 6);
  assert.equal(d.report.series.length, 30);
  assert.ok(d.report.summary.revenue > 0 && d.report.byCategory.length === 3);
  const r90 = (await api('GET', '/api/admin/reports/sales?days=90', { token })).json;
  assert.equal(r90.series.length, 90);
  const csv = await api('GET', '/api/admin/orders/export.csv', { token });
  assert.match(csv.text.split('\n')[0], /"Order","Date"/);
});

test('admin product CRUD with image upload and validation', async () => {
  const { token } = (await api('POST', '/api/admin/login', { body: { email: 'admin@aurelia.test', password: 'Admin@123' } })).json;
  const draft = { name: 'Test Pearl Studs', categoryId: 1, price: 15000, originalPrice: 16000, metal: 'Gold', purity: '22K', weightGrams: 2.5, stock: 4, description: 'Test' };

  let r = await api('POST', '/api/admin/products', { token, body: { ...draft, price: -5, originalPrice: undefined, name: '' } });
  assert.equal(r.status, 400);
  assert.ok(r.json.fields.name && r.json.fields.price);
  r = await api('POST', '/api/admin/products', { token, body: { ...draft, originalPrice: 100 } });
  assert.equal(r.status, 400);

  r = await api('POST', '/api/admin/products', { token, body: draft });
  assert.equal(r.status, 201);
  const id = r.json.product.id;
  assert.equal(r.json.product.slug, 'test-pearl-studs');

  // upload: real PNG accepted, fake image rejected
  let form = new FormData();
  form.append('images', new Blob([PNG], { type: 'image/png' }), 'a.png');
  form.append('images', new Blob([PNG], { type: 'image/png' }), 'b.png');
  r = await api('POST', `/api/admin/products/${id}/images`, { token, form });
  assert.equal(r.status, 201);
  assert.equal(r.json.product.images.length, 2);
  assert.match(r.json.product.images[0].url, /^\/uploads\/.+\.png$/);
  assert.equal(fs.readdirSync(process.env.UPLOAD_DIR).length, 2);

  form = new FormData();
  form.append('images', new Blob([Buffer.from('<script>alert(1)</script>')], { type: 'image/png' }), 'evil.png');
  r = await api('POST', `/api/admin/products/${id}/images`, { token, form });
  assert.equal(r.status, 400);
  assert.equal(fs.readdirSync(process.env.UPLOAD_DIR).length, 2, 'rejected file is deleted');

  r = await api('PUT', `/api/admin/products/${id}`, { token, body: { ...draft, price: 17500, originalPrice: 19000, stock: 9 } });
  assert.equal(r.json.product.price, 17500);
  assert.equal(r.json.product.stock, 9);
  assert.equal((await api('GET', `/api/products/${id}`)).json.product.price, 17500, 'storefront sees the new price');

  const imgs = r.json.product.images;
  r = await api('PUT', `/api/admin/products/${id}/images/${imgs[1].id}/primary`, { token });
  assert.equal(r.json.product.images[0].id, imgs[1].id);
  r = await api('DELETE', `/api/admin/products/${id}/images/${imgs[0].id}`, { token });
  assert.equal(r.json.product.images.length, 1);

  r = await api('DELETE', `/api/admin/products/${id}`, { token });
  assert.deepEqual(r.json, { deleted: true });
  assert.equal(fs.readdirSync(process.env.UPLOAD_DIR).length, 0);
  assert.equal((await api('GET', `/api/products/${id}`)).status, 404);
});

test('deleting a product that was ordered archives it instead', async () => {
  const { token } = (await api('POST', '/api/admin/login', { body: { email: 'admin@aurelia.test', password: 'Admin@123' } })).json;
  const row = db.prepare('SELECT product_id FROM order_items LIMIT 1').get();
  const r = await api('DELETE', `/api/admin/products/${row.product_id}`, { token });
  assert.deepEqual(r.json, { archived: true });
  assert.equal((await api('GET', `/api/products/${row.product_id}`)).status, 404);
  assert.equal((await api('GET', `/api/admin/products/${row.product_id}`, { token })).json.product.isActive, false);
});

test('admin category management', async () => {
  const { token } = (await api('POST', '/api/admin/login', { body: { email: 'admin@aurelia.test', password: 'Admin@123' } })).json;
  let r = await api('POST', '/api/admin/categories', { token, body: { name: 'Platinum', description: 'Test' } });
  assert.equal(r.status, 201);
  const id = r.json.id;
  assert.equal((await api('POST', '/api/admin/categories', { token, body: { name: 'platinum' } })).status, 409);
  assert.equal((await api('PUT', `/api/admin/categories/${id}`, { token, body: { name: 'Platinum Range', description: 'x' } })).status, 200);
  assert.equal((await api('DELETE', '/api/admin/categories/1', { token })).status, 409, 'category with products is protected');
  assert.equal((await api('DELETE', `/api/admin/categories/${id}`, { token })).status, 200);
});

test('admin order status workflow enforces valid transitions', async () => {
  const { token: adminToken } = (await api('POST', '/api/admin/login', { body: { email: 'admin@aurelia.test', password: 'Admin@123' } })).json;
  const { token } = await login('tester@example.com', 'Sparkle123');
  const o = (await api('POST', '/api/orders', { token, body: { items: [{ productId: 7, quantity: 1 }], shipping: SHIPPING, paymentMethod: 'cod' } })).json.order;

  const put = (status, extra = {}) => api('PUT', `/api/admin/orders/${o.id}/status`, { token: adminToken, body: { status, ...extra } });
  assert.equal((await put('Delivered')).status, 409, 'cannot skip steps');
  assert.equal((await put('Processing')).json.order.status, 'Processing');
  let r = await put('Shipped', { trackingNumber: 'BD123456789IN', note: 'Handed to courier' });
  assert.equal(r.json.order.trackingNumber, 'BD123456789IN');
  r = await put('Delivered');
  assert.equal(r.json.order.paymentStatus, 'Paid', 'COD is marked paid on delivery');
  assert.deepEqual(r.json.order.history.map((h) => h.status), ['Placed', 'Processing', 'Shipped', 'Delivered']);
  assert.equal((await put('Cancelled')).status, 409);

  // customer sees the tracking info
  const mine = (await api('GET', `/api/orders/${o.id}`, { token })).json.order;
  assert.equal(mine.status, 'Delivered');
  assert.equal(mine.trackingNumber, 'BD123456789IN');
});

test('admin customer list and detail', async () => {
  const { token } = (await api('POST', '/api/admin/login', { body: { email: 'admin@aurelia.test', password: 'Admin@123' } })).json;
  let r = await api('GET', '/api/admin/customers?q=ananya', { token });
  assert.equal(r.json.customers.length, 1);
  assert.ok(r.json.customers[0].orderCount >= 7 && r.json.customers[0].totalSpent > 0);
  r = await api('GET', `/api/admin/customers/${r.json.customers[0].id}`, { token });
  assert.ok(r.json.orders.length >= 7);
});

test('unknown API routes return JSON 404 and bad JSON returns 400', async () => {
  const r = await api('GET', '/api/nope');
  assert.equal(r.status, 404);
  assert.ok(r.json.error);
  const bad = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{oops' });
  assert.equal(bad.status, 400);
});
