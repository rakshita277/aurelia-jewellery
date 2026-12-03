'use strict';
const db = require('../db');
const config = require('../config');
const { badRequest, conflict } = require('../utils/http');

const STATUSES = ['Pending Payment', 'Placed', 'Processing', 'Shipped', 'Delivered', 'Cancelled'];
const TRANSITIONS = {
  'Pending Payment': ['Cancelled'],
  Placed: ['Processing', 'Cancelled'],
  Processing: ['Shipped', 'Cancelled'],
  Shipped: ['Delivered'],
  Delivered: [],
  Cancelled: [],
};
/** Orders that count as sales in reports. */
const CONFIRMED_SQL = "o.status NOT IN ('Pending Payment','Cancelled')";

const addHistory = (orderId, status, note = '') =>
  db.prepare('INSERT INTO order_status_history (order_id, status, note) VALUES (?, ?, ?)').run(orderId, status, note);

const shippingFee = (subtotal) => (subtotal >= config.shipping.freeAbove ? 0 : config.shipping.fee);

function baseShape(r) {
  return {
    id: r.id,
    orderNumber: r.order_number,
    status: r.status,
    paymentMethod: r.payment_method,
    paymentStatus: r.payment_status,
    subtotal: r.subtotal,
    shippingFee: r.shipping_fee,
    total: r.total,
    shipping: { name: r.ship_name, phone: r.ship_phone, address: r.ship_address, city: r.ship_city, state: r.ship_state, pincode: r.ship_pincode },
    notes: r.notes,
    trackingNumber: r.tracking_number,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

const shapeItem = (i) => ({ id: i.id, productId: i.product_id, name: i.name, sku: i.sku, image: i.image, price: i.price, quantity: i.quantity });

/** Summaries for lists: order fields plus line items (no history / payment). */
function summaries(rows, { withCustomer = false } = {}) {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const items = db
    .prepare(`SELECT * FROM order_items WHERE order_id IN (${ids.map(() => '?').join(',')}) ORDER BY id`)
    .all(...ids);
  const byOrder = new Map();
  for (const i of items) {
    if (!byOrder.has(i.order_id)) byOrder.set(i.order_id, []);
    byOrder.get(i.order_id).push(shapeItem(i));
  }
  return rows.map((r) => ({
    ...baseShape(r),
    items: byOrder.get(r.id) || [],
    ...(withCustomer ? { customer: { id: r.user_id, name: r.customer_name, email: r.customer_email } } : {}),
  }));
}

/** Everything about one order (items, timeline, latest payment, customer). */
function loadOrder(id) {
  const r = db
    .prepare(`SELECT o.*, u.name AS customer_name, u.email AS customer_email, u.phone AS customer_phone
              FROM orders o JOIN users u ON u.id = o.user_id WHERE o.id = ?`)
    .get(id);
  if (!r) return null;
  const items = db.prepare('SELECT * FROM order_items WHERE order_id = ? ORDER BY id').all(id).map(shapeItem);
  const history = db
    .prepare('SELECT status, note, created_at FROM order_status_history WHERE order_id = ? ORDER BY id')
    .all(id)
    .map((h) => ({ status: h.status, note: h.note, createdAt: h.created_at }));
  const pay = db.prepare('SELECT * FROM payments WHERE order_id = ? ORDER BY id DESC LIMIT 1').get(id);
  return {
    ...baseShape(r),
    items,
    history,
    payment: pay ? { provider: pay.provider, status: pay.status, method: pay.method, last4: pay.card_last4, error: pay.error } : null,
    customer: { id: r.user_id, name: r.customer_name, email: r.customer_email, phone: r.customer_phone || '' },
  };
}

function createOrder(user, { items, shipping, paymentMethod, notes }) {
  const run = db.transaction(() => {
    const merged = new Map();
    for (const it of items) merged.set(it.productId, (merged.get(it.productId) || 0) + it.quantity);

    const lines = [];
    for (const [productId, quantity] of merged) {
      if (quantity > 10) throw badRequest('You can order up to 10 of the same item.');
      const p = db
        .prepare(`SELECT p.*, (SELECT url FROM product_images WHERE product_id = p.id ORDER BY position, id LIMIT 1) AS image
                  FROM products p WHERE p.id = ? AND p.is_active = 1`)
        .get(productId);
      if (!p) throw conflict('An item in your cart is no longer available. Please review your cart.');
      if (p.stock < quantity) {
        throw conflict(p.stock === 0 ? `"${p.name}" is out of stock.` : `Only ${p.stock} of "${p.name}" left in stock.`);
      }
      lines.push({ p, quantity });
    }

    const subtotal = lines.reduce((sum, l) => sum + l.p.price * l.quantity, 0);
    const fee = shippingFee(subtotal);
    const total = subtotal + fee;
    if (paymentMethod === 'cod' && total > config.shipping.codLimit) {
      throw badRequest(`Cash on delivery is available up to ₹${config.shipping.codLimit.toLocaleString('en-IN')}. Please pay online.`, { paymentMethod: 'Choose online payment for this order value.' });
    }

    const isCod = paymentMethod === 'cod';
    const info = db
      .prepare(`INSERT INTO orders (user_id, status, payment_method, payment_status, subtotal, shipping_fee, total,
                  ship_name, ship_phone, ship_address, ship_city, ship_state, ship_pincode, notes)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(user.id, isCod ? 'Placed' : 'Pending Payment', paymentMethod, isCod ? 'COD' : 'Pending', subtotal, fee, total,
        shipping.name, shipping.phone, shipping.address, shipping.city, shipping.state, shipping.pincode, notes || '');
    const orderId = Number(info.lastInsertRowid);
    db.prepare('UPDATE orders SET order_number = ? WHERE id = ?').run(`AUR-${1000 + orderId}`, orderId);

    const insertItem = db.prepare('INSERT INTO order_items (order_id, product_id, name, sku, image, price, quantity) VALUES (?, ?, ?, ?, ?, ?, ?)');
    const takeStock = db.prepare('UPDATE products SET stock = stock - ? WHERE id = ? AND stock >= ?');
    for (const { p, quantity } of lines) {
      insertItem.run(orderId, p.id, p.name, p.sku, p.image, p.price, quantity);
      if (takeStock.run(quantity, p.id, quantity).changes === 0) throw conflict(`"${p.name}" just went out of stock.`);
    }
    addHistory(orderId, isCod ? 'Placed' : 'Pending Payment', isCod ? 'Order placed, pay on delivery.' : 'Waiting for payment.');
    return orderId;
  });
  return loadOrder(run());
}

/** Cancels an order, returns stock, and flags paid orders for refund. */
function cancelOrder(orderId, note) {
  db.transaction(() => {
    const o = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
    const items = db.prepare('SELECT product_id, quantity FROM order_items WHERE order_id = ?').all(orderId);
    for (const i of items) db.prepare('UPDATE products SET stock = stock + ? WHERE id = ?').run(i.quantity, i.product_id);
    const paymentStatus = o.payment_status === 'Paid' ? 'Refund Initiated' : o.payment_status;
    db.prepare("UPDATE orders SET status = 'Cancelled', payment_status = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE id = ?").run(paymentStatus, orderId);
    addHistory(orderId, 'Cancelled', note || (paymentStatus === 'Refund Initiated' ? 'Cancelled. Refund initiated.' : 'Order cancelled.'));
  })();
}

/** Admin status change with transition rules. */
function changeStatus(orderId, status, { note = '', trackingNumber } = {}) {
  const o = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
  if (!o) return null;
  if (!TRANSITIONS[o.status].includes(status)) {
    const allowed = TRANSITIONS[o.status];
    throw conflict(allowed.length
      ? `An order that is "${o.status}" can only move to: ${allowed.join(', ')}.`
      : `An order that is "${o.status}" can't be changed any more.`);
  }
  if (status === 'Cancelled') {
    cancelOrder(orderId, note);
    return loadOrder(orderId);
  }
  db.transaction(() => {
    const paymentStatus = status === 'Delivered' && o.payment_method === 'cod' ? 'Paid' : o.payment_status;
    db.prepare("UPDATE orders SET status = ?, payment_status = ?, tracking_number = COALESCE(?, tracking_number), updated_at = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE id = ?")
      .run(status, paymentStatus, trackingNumber || null, orderId);
    addHistory(orderId, status, note || (status === 'Delivered' && o.payment_method === 'cod' ? 'Delivered. Cash collected.' : ''));
  })();
  return loadOrder(orderId);
}

module.exports = { STATUSES, TRANSITIONS, CONFIRMED_SQL, addHistory, shippingFee, summaries, loadOrder, createOrder, cancelOrder, changeStatus };
