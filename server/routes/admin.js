'use strict';
const fs = require('fs');
const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcryptjs');
const rateLimit = require('express-rate-limit');
const config = require('../config');
const db = require('../db');
const catalog = require('../services/catalog');
const orders = require('../services/orders');
const { validate } = require('../middleware/validate');
const { requireAdmin, signToken, publicUser } = require('../middleware/auth');
const { upload, looksLikeImage, publicUrl, removeUpload } = require('../middleware/upload');
const { uniqueSlug } = require('../utils/slug');
const { HttpError, badRequest, notFound, conflict } = require('../utils/http');

const router = express.Router();

/* ---------- login (public) ---------- */

const loginLimiter = rateLimit({
  windowMs: config.rateLimit.windowMs,
  limit: config.rateLimit.authMax,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV === 'test',
  handler: (_req, _res, next) => next(new HttpError(429, 'Too many attempts. Please wait a few minutes and try again.')),
});
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);

router.post(
  '/login',
  loginLimiter,
  validate({ email: { type: 'email', required: true }, password: { required: true, max: 72, trim: false, label: 'Password' } }),
  (req, res) => {
    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(req.valid.email);
    const ok = bcrypt.compareSync(req.valid.password, user ? user.password_hash : DUMMY_HASH);
    if (!user || !ok || !user.is_active || user.role !== 'admin') throw new HttpError(401, 'Incorrect email or password.');
    res.json({ token: signToken(user), user: publicUser(user) });
  },
);

router.use(requireAdmin);

const nowSql = "strftime('%Y-%m-%dT%H:%M:%SZ','now')";
const parseId = (v) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1) throw notFound('Not found.');
  return n;
};
const paging = (q, def = 15) => {
  const limit = Math.min(Math.max(parseInt(q.limit, 10) || def, 1), 100);
  const page = Math.max(parseInt(q.page, 10) || 1, 1);
  return { limit, page, offset: (page - 1) * limit };
};
const like = (t) => `%${String(t).replace(/[\\%_]/g, (m) => `\\${m}`)}%`;

/* ---------- reports ---------- */

function salesReport(days) {
  const since = new Date(Date.now() - days * 864e5);
  const prevSince = new Date(since.getTime() - days * 864e5);
  const sinceIso = since.toISOString();
  const C = orders.CONFIRMED_SQL;

  const summary = db
    .prepare(`SELECT COUNT(*) AS orders, COALESCE(SUM(o.total), 0) AS revenue, COUNT(DISTINCT o.user_id) AS customers
              FROM orders o WHERE o.created_at >= ? AND ${C}`)
    .get(sinceIso);
  const prev = db
    .prepare(`SELECT COALESCE(SUM(o.total), 0) AS revenue, COUNT(*) AS orders FROM orders o WHERE o.created_at >= ? AND o.created_at < ? AND ${C}`)
    .get(prevSince.toISOString(), sinceIso);
  const units = db
    .prepare(`SELECT COALESCE(SUM(oi.quantity), 0) AS n FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE o.created_at >= ? AND ${C}`)
    .get(sinceIso).n;

  const perDay = new Map(
    db.prepare(`SELECT substr(o.created_at, 1, 10) AS day, COUNT(*) AS orders, SUM(o.total) AS revenue
                FROM orders o WHERE o.created_at >= ? AND ${C} GROUP BY day`)
      .all(sinceIso).map((r) => [r.day, r]),
  );
  const series = [];
  for (let i = days - 1; i >= 0; i--) {
    const day = new Date(Date.now() - i * 864e5).toISOString().slice(0, 10);
    const r = perDay.get(day);
    series.push({ day, orders: r ? r.orders : 0, revenue: r ? r.revenue : 0 });
  }

  const byCategory = db
    .prepare(`SELECT c.name, SUM(oi.price * oi.quantity) AS revenue, SUM(oi.quantity) AS units
              FROM order_items oi JOIN orders o ON o.id = oi.order_id
              JOIN products p ON p.id = oi.product_id JOIN categories c ON c.id = p.category_id
              WHERE o.created_at >= ? AND ${C} GROUP BY c.id ORDER BY revenue DESC`)
    .all(sinceIso);
  const topProducts = db
    .prepare(`SELECT oi.product_id AS id, oi.name, SUM(oi.quantity) AS units, SUM(oi.price * oi.quantity) AS revenue
              FROM order_items oi JOIN orders o ON o.id = oi.order_id
              WHERE o.created_at >= ? AND ${C} GROUP BY oi.product_id ORDER BY revenue DESC LIMIT 5`)
    .all(sinceIso);
  const byStatus = db
    .prepare('SELECT status, COUNT(*) AS n FROM orders o WHERE o.created_at >= ? GROUP BY status')
    .all(sinceIso);

  const delta = prev.revenue ? Math.round(((summary.revenue - prev.revenue) / prev.revenue) * 100) : null;
  return {
    days,
    summary: {
      revenue: summary.revenue,
      orders: summary.orders,
      customers: summary.customers,
      units,
      averageOrder: summary.orders ? Math.round(summary.revenue / summary.orders) : 0,
      revenueChangePct: delta,
    },
    series,
    byCategory,
    topProducts,
    byStatus,
  };
}

router.get('/reports/sales', validate({ days: { type: 'int', min: 7, max: 365, default: 30 } }, 'query'), (req, res) => {
  res.json(salesReport(req.valid.days));
});

router.get('/dashboard', (_req, res) => {
  const one = (sql) => db.prepare(sql).get().n;
  const counts = {
    products: one('SELECT COUNT(*) AS n FROM products WHERE is_active = 1'),
    customers: one("SELECT COUNT(*) AS n FROM users WHERE role = 'customer'"),
    orders: one('SELECT COUNT(*) AS n FROM orders'),
    toProcess: one("SELECT COUNT(*) AS n FROM orders WHERE status IN ('Placed','Processing')"),
  };
  const lowStock = db
    .prepare(`SELECT id, name, sku, stock FROM products WHERE is_active = 1 AND stock <= 3 ORDER BY stock, name LIMIT 8`)
    .all();
  const recent = db
    .prepare(`SELECT o.*, u.name AS customer_name, u.email AS customer_email FROM orders o JOIN users u ON u.id = o.user_id ORDER BY o.id DESC LIMIT 6`)
    .all();
  res.json({ counts, lowStock, recentOrders: orders.summaries(recent, { withCustomer: true }), report: salesReport(30) });
});

/* ---------- categories ---------- */

const categorySchema = {
  name: { required: true, min: 2, max: 60, label: 'Name' },
  description: { max: 300, default: '' },
};

router.get('/categories', (_req, res) => {
  res.json({
    categories: db
      .prepare(`SELECT c.*, (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id) AS product_count FROM categories c ORDER BY sort_order, id`)
      .all()
      .map((c) => ({ id: c.id, name: c.name, slug: c.slug, description: c.description, image: c.image, productCount: c.product_count })),
  });
});

router.post('/categories', validate(categorySchema), (req, res) => {
  const { name, description } = req.valid;
  if (db.prepare('SELECT 1 FROM categories WHERE name = ?').get(name)) throw conflict('A category with this name already exists.', { name: 'This name is already used.' });
  const order = db.prepare('SELECT COALESCE(MAX(sort_order), 0) + 1 AS n FROM categories').get().n;
  const info = db.prepare('INSERT INTO categories (name, slug, description, sort_order) VALUES (?, ?, ?, ?)')
    .run(name, uniqueSlug('categories', name), description || '', order);
  res.status(201).json({ id: Number(info.lastInsertRowid) });
});

router.put('/categories/:id', validate(categorySchema), (req, res) => {
  const id = parseId(req.params.id);
  const { name, description } = req.valid;
  if (!db.prepare('SELECT 1 FROM categories WHERE id = ?').get(id)) throw notFound('Category not found.');
  if (db.prepare('SELECT 1 FROM categories WHERE name = ? AND id != ?').get(name, id)) throw conflict('A category with this name already exists.', { name: 'This name is already used.' });
  // The slug is kept on rename so existing links keep working.
  db.prepare('UPDATE categories SET name = ?, description = ? WHERE id = ?').run(name, description || '', id);
  res.json({ ok: true });
});

router.post('/categories/:id/image', upload.single('image'), (req, res) => {
  const id = parseId(req.params.id);
  const cat = db.prepare('SELECT * FROM categories WHERE id = ?').get(id);
  if (!req.file) throw badRequest('Choose an image to upload.');
  if (!looksLikeImage(req.file)) { fs.rmSync(req.file.path, { force: true }); throw badRequest('That file is not a valid image.'); }
  if (!cat) { fs.rmSync(req.file.path, { force: true }); throw notFound('Category not found.'); }
  removeUpload(cat.image);
  const url = publicUrl(req.file);
  db.prepare('UPDATE categories SET image = ? WHERE id = ?').run(url, id);
  res.json({ image: url });
});

router.delete('/categories/:id', (req, res) => {
  const id = parseId(req.params.id);
  const cat = db.prepare('SELECT * FROM categories WHERE id = ?').get(id);
  if (!cat) throw notFound('Category not found.');
  const n = db.prepare('SELECT COUNT(*) AS n FROM products WHERE category_id = ?').get(id).n;
  if (n) throw conflict(`This category still has ${n} product${n === 1 ? '' : 's'}. Move or delete them first.`);
  db.prepare('DELETE FROM categories WHERE id = ?').run(id);
  removeUpload(cat.image);
  res.json({ ok: true });
});

/* ---------- products ---------- */

const productSchema = {
  name: { required: true, min: 2, max: 120, label: 'Name' },
  categoryId: { type: 'int', required: true, min: 1, label: 'Category' },
  sku: { max: 40, pattern: /^[A-Za-z0-9-]+$/, message: 'SKU can only contain letters, numbers and hyphens.', label: 'SKU' },
  description: { max: 2000, default: '' },
  price: { type: 'int', required: true, min: 1, max: 100000000, label: 'Price' },
  originalPrice: { type: 'int', min: 1, max: 100000000, label: 'Original price' },
  metal: { max: 40, default: '' },
  purity: { max: 20, default: '' },
  weightGrams: { type: 'number', min: 0, max: 100000, label: 'Weight' },
  gemDetails: { max: 300, default: '' },
  stock: { type: 'int', required: true, min: 0, max: 100000, label: 'Stock' },
  isFeatured: { type: 'boolean', default: false },
  isActive: { type: 'boolean', default: true },
};

function productRow(v, excludeId = 0) {
  if (v.originalPrice != null && v.originalPrice < v.price) {
    throw badRequest('Please correct the highlighted fields.', { originalPrice: 'Original price must be at least the selling price.' });
  }
  if (!db.prepare('SELECT 1 FROM categories WHERE id = ?').get(v.categoryId)) {
    throw badRequest('Please correct the highlighted fields.', { categoryId: 'Choose a category.' });
  }
  const sku = v.sku || `AUR-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  if (db.prepare('SELECT 1 FROM products WHERE sku = ? AND id != ?').get(sku, excludeId)) {
    throw conflict('Please correct the highlighted fields.', { sku: 'This SKU is already used by another product.' });
  }
  return {
    category_id: v.categoryId, sku, name: v.name, description: v.description || '', price: v.price,
    original_price: v.originalPrice ?? null, metal: v.metal || '', purity: v.purity || '',
    weight_grams: v.weightGrams ?? null, gem_details: v.gemDetails || '', stock: v.stock,
    is_featured: v.isFeatured ? 1 : 0, is_active: v.isActive === false ? 0 : 1,
  };
}

router.get(
  '/products',
  validate({
    q: { max: 80 },
    categoryId: { type: 'int', min: 1 },
    status: { enum: ['active', 'archived', 'low'] },
    page: { type: 'int', min: 1, default: 1 },
    limit: { type: 'int', min: 1, max: 100, default: 15 },
    sort: { enum: ['featured', 'newest', 'price_asc', 'price_desc', 'name_asc'], default: 'newest' },
  }, 'query'),
  (req, res) => res.json(catalog.listProducts({ ...req.valid, includeInactive: true })),
);

router.get('/products/:id', (req, res) => {
  const product = catalog.getProduct(parseId(req.params.id), { includeInactive: true });
  if (!product) throw notFound('Product not found.');
  res.json({ product });
});

router.post('/products', validate(productSchema), (req, res) => {
  const row = productRow(req.valid);
  const slug = uniqueSlug('products', row.name);
  const info = db
    .prepare(`INSERT INTO products (category_id, sku, name, slug, description, price, original_price, metal, purity, weight_grams, gem_details, stock, is_featured, is_active)
              VALUES (@category_id, @sku, @name, @slug, @description, @price, @original_price, @metal, @purity, @weight_grams, @gem_details, @stock, @is_featured, @is_active)`)
    .run({ ...row, slug });
  res.status(201).json({ product: catalog.getProduct(Number(info.lastInsertRowid), { includeInactive: true }) });
});

router.put('/products/:id', validate(productSchema), (req, res) => {
  const id = parseId(req.params.id);
  const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
  if (!existing) throw notFound('Product not found.');
  const row = productRow(req.valid, id);
  db.prepare(`UPDATE products SET category_id=@category_id, sku=@sku, name=@name, description=@description, price=@price,
              original_price=@original_price, metal=@metal, purity=@purity, weight_grams=@weight_grams, gem_details=@gem_details,
              stock=@stock, is_featured=@is_featured, is_active=@is_active, updated_at=${nowSql} WHERE id=@id`)
    .run({ ...row, id });
  res.json({ product: catalog.getProduct(id, { includeInactive: true }) });
});

/** Products that appear on past orders are archived instead of deleted, so order history stays intact. */
router.delete('/products/:id', (req, res) => {
  const id = parseId(req.params.id);
  if (!db.prepare('SELECT 1 FROM products WHERE id = ?').get(id)) throw notFound('Product not found.');
  const used = db.prepare('SELECT 1 FROM order_items WHERE product_id = ? LIMIT 1').get(id);
  if (used) {
    db.prepare(`UPDATE products SET is_active = 0, updated_at = ${nowSql} WHERE id = ?`).run(id);
    return res.json({ archived: true });
  }
  const imgs = db.prepare('SELECT url FROM product_images WHERE product_id = ?').all(id);
  db.prepare('DELETE FROM products WHERE id = ?').run(id);
  imgs.forEach((i) => removeUpload(i.url));
  res.json({ deleted: true });
});

const MAX_IMAGES = 8;

router.post('/products/:id/images', upload.array('images', 6), (req, res) => {
  const id = parseId(req.params.id);
  const files = req.files || [];
  const discard = () => files.forEach((f) => fs.rmSync(f.path, { force: true }));
  try {
    if (!db.prepare('SELECT 1 FROM products WHERE id = ?').get(id)) throw notFound('Product not found.');
    if (!files.length) throw badRequest('Choose at least one image to upload.');
    if (!files.every(looksLikeImage)) throw badRequest('One of the files is not a valid image.');
    const have = db.prepare('SELECT COUNT(*) AS n FROM product_images WHERE product_id = ?').get(id).n;
    if (have + files.length > MAX_IMAGES) throw badRequest(`A product can have up to ${MAX_IMAGES} images.`);
  } catch (err) {
    discard();
    throw err;
  }
  let pos = db.prepare('SELECT COALESCE(MAX(position), -1) AS p FROM product_images WHERE product_id = ?').get(id).p;
  const insert = db.prepare('INSERT INTO product_images (product_id, url, position) VALUES (?, ?, ?)');
  db.transaction(() => files.forEach((f) => insert.run(id, publicUrl(f), ++pos)))();
  res.status(201).json({ product: catalog.getProduct(id, { includeInactive: true }) });
});

router.put('/products/:id/images/:imageId/primary', (req, res) => {
  const id = parseId(req.params.id);
  const imageId = parseId(req.params.imageId);
  const img = db.prepare('SELECT * FROM product_images WHERE id = ? AND product_id = ?').get(imageId, id);
  if (!img) throw notFound('Image not found.');
  db.transaction(() => {
    db.prepare('UPDATE product_images SET position = position + 1 WHERE product_id = ?').run(id);
    db.prepare('UPDATE product_images SET position = 0 WHERE id = ?').run(imageId);
  })();
  res.json({ product: catalog.getProduct(id, { includeInactive: true }) });
});

router.delete('/products/:id/images/:imageId', (req, res) => {
  const id = parseId(req.params.id);
  const img = db.prepare('SELECT * FROM product_images WHERE id = ? AND product_id = ?').get(parseId(req.params.imageId), id);
  if (!img) throw notFound('Image not found.');
  db.prepare('DELETE FROM product_images WHERE id = ?').run(img.id);
  removeUpload(img.url);
  res.json({ product: catalog.getProduct(id, { includeInactive: true }) });
});

/* ---------- orders ---------- */

function orderQuery(q) {
  const where = [];
  const params = [];
  if (q.status) { where.push('o.status = ?'); params.push(q.status); }
  if (q.q) {
    where.push("(o.order_number LIKE ? ESCAPE '\\' OR u.name LIKE ? ESCAPE '\\' OR u.email LIKE ? ESCAPE '\\')");
    const l = like(q.q);
    params.push(l, l, l);
  }
  return { sql: where.length ? `WHERE ${where.join(' AND ')}` : '', params };
}

const orderFilters = {
  status: { enum: orders.STATUSES },
  q: { max: 60 },
  page: { type: 'int', min: 1, default: 1 },
  limit: { type: 'int', min: 1, max: 100, default: 15 },
};

router.get('/orders', validate(orderFilters, 'query'), (req, res) => {
  const { limit, page } = req.valid;
  const { sql, params } = orderQuery(req.valid);
  const from = 'FROM orders o JOIN users u ON u.id = o.user_id';
  const total = db.prepare(`SELECT COUNT(*) AS n ${from} ${sql}`).get(...params).n;
  const rows = db
    .prepare(`SELECT o.*, u.name AS customer_name, u.email AS customer_email ${from} ${sql} ORDER BY o.id DESC LIMIT ? OFFSET ?`)
    .all(...params, limit, (page - 1) * limit);
  res.json({ orders: orders.summaries(rows, { withCustomer: true }), meta: { total, page, pages: Math.max(1, Math.ceil(total / limit)), limit } });
});

// Spreadsheet formulas in text cells are neutralised so a malicious customer name can't run in Excel.
const csvCell = (v) => {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
};

router.get('/orders/export.csv', validate({ status: orderFilters.status, q: orderFilters.q }, 'query'), (req, res) => {
  const { sql, params } = orderQuery(req.valid);
  const rows = db
    .prepare(`SELECT o.*, u.name AS customer_name, u.email AS customer_email,
                (SELECT GROUP_CONCAT(oi.name || ' x' || oi.quantity, '; ') FROM order_items oi WHERE oi.order_id = o.id) AS items
              FROM orders o JOIN users u ON u.id = o.user_id ${sql} ORDER BY o.id DESC LIMIT 5000`)
    .all(...params);
  const header = ['Order', 'Date', 'Customer', 'Email', 'Status', 'Payment method', 'Payment status', 'Subtotal', 'Shipping', 'Total', 'City', 'State', 'Items'];
  const lines = rows.map((r) => [r.order_number, r.created_at, r.customer_name, r.customer_email, r.status, r.payment_method, r.payment_status,
    r.subtotal, r.shipping_fee, r.total, r.ship_city, r.ship_state, r.items].map(csvCell).join(','));
  res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="orders.csv"' });
  res.send(`${header.map(csvCell).join(',')}\n${lines.join('\n')}\n`);
});

router.get('/orders/:id', (req, res) => {
  const order = orders.loadOrder(parseId(req.params.id));
  if (!order) throw notFound('Order not found.');
  res.json({ order, allowedStatuses: orders.TRANSITIONS[order.status] });
});

router.put(
  '/orders/:id/status',
  validate({
    status: { enum: orders.STATUSES, required: true, label: 'Status' },
    note: { max: 200, default: '' },
    trackingNumber: { max: 60 },
  }),
  (req, res) => {
    const order = orders.changeStatus(parseId(req.params.id), req.valid.status, { note: req.valid.note, trackingNumber: req.valid.trackingNumber });
    if (!order) throw notFound('Order not found.');
    res.json({ order, allowedStatuses: orders.TRANSITIONS[order.status] });
  },
);

/* ---------- customers ---------- */

router.get(
  '/customers',
  validate({ q: { max: 60 }, page: { type: 'int', min: 1, default: 1 }, limit: { type: 'int', min: 1, max: 100, default: 15 } }, 'query'),
  (req, res) => {
    const { limit, page, q } = req.valid;
    const params = [];
    let where = "WHERE u.role = 'customer'";
    if (q) {
      where += " AND (u.name LIKE ? ESCAPE '\\' OR u.email LIKE ? ESCAPE '\\')";
      params.push(like(q), like(q));
    }
    const total = db.prepare(`SELECT COUNT(*) AS n FROM users u ${where}`).get(...params).n;
    const rows = db
      .prepare(`SELECT u.id, u.name, u.email, u.phone, u.created_at,
                  COUNT(o.id) AS order_count,
                  COALESCE(SUM(CASE WHEN ${orders.CONFIRMED_SQL} THEN o.total END), 0) AS total_spent,
                  MAX(o.created_at) AS last_order_at
                FROM users u LEFT JOIN orders o ON o.user_id = u.id ${where}
                GROUP BY u.id ORDER BY u.created_at DESC, u.id DESC LIMIT ? OFFSET ?`)
      .all(...params, limit, (page - 1) * limit);
    res.json({
      customers: rows.map((r) => ({ id: r.id, name: r.name, email: r.email, phone: r.phone || '', createdAt: r.created_at, orderCount: r.order_count, totalSpent: r.total_spent, lastOrderAt: r.last_order_at })),
      meta: { total, page, pages: Math.max(1, Math.ceil(total / limit)), limit },
    });
  },
);

router.get('/customers/:id', (req, res) => {
  const id = parseId(req.params.id);
  const u = db.prepare("SELECT * FROM users WHERE id = ? AND role = 'customer'").get(id);
  if (!u) throw notFound('Customer not found.');
  const rows = db.prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC').all(id);
  const spent = db.prepare(`SELECT COALESCE(SUM(o.total), 0) AS n FROM orders o WHERE o.user_id = ? AND ${orders.CONFIRMED_SQL}`).get(id).n;
  res.json({
    customer: { id: u.id, name: u.name, email: u.email, phone: u.phone || '', createdAt: u.created_at, totalSpent: spent },
    orders: orders.summaries(rows),
  });
});

module.exports = router;
