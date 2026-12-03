'use strict';
const express = require('express');
const db = require('../db');
const config = require('../config');
const orders = require('../services/orders');
const { check } = require('../middleware/validate');
const { requireAuth } = require('../middleware/auth');
const { badRequest, notFound, conflict } = require('../utils/http');

const router = express.Router();

/** Public delivery rules so the cart, the checkout page and the server always agree. */
router.get('/rules', (_req, res) => res.json({ ...config.shipping }));

router.use(requireAuth);

const SHIPPING_SCHEMA = {
  name: { required: true, min: 2, max: 80, label: 'Full name' },
  phone: { type: 'phone', required: true },
  address: { required: true, min: 8, max: 250, label: 'Address' },
  city: { required: true, min: 2, max: 60, label: 'City' },
  state: { required: true, min: 2, max: 60, label: 'State' },
  pincode: { type: 'pincode', required: true },
};

router.post('/', (req, res) => {
  const body = req.body || {};

  const rawItems = Array.isArray(body.items) ? body.items : [];
  if (rawItems.length < 1 || rawItems.length > 20) throw badRequest('Your cart is empty.');
  const items = rawItems.map((it) => {
    const r = check({ productId: { type: 'int', required: true, min: 1 }, quantity: { type: 'int', required: true, min: 1, max: 10 } }, it);
    if (!r.ok) throw badRequest('One of the items in your cart is not valid.');
    return r.values;
  });

  const ship = check(SHIPPING_SCHEMA, body.shipping);
  const meta = check({
    paymentMethod: { enum: ['online', 'cod'], required: true, label: 'Payment method' },
    notes: { max: 300 },
  }, body);
  const fields = { ...ship.fields, ...meta.fields };
  if (Object.keys(fields).length) throw badRequest('Please correct the highlighted fields.', fields);

  const order = orders.createOrder(req.user, { items, shipping: ship.values, paymentMethod: meta.values.paymentMethod, notes: meta.values.notes });
  res.status(201).json({ order });
});

router.get('/', (req, res) => {
  const rows = db.prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC LIMIT 100').all(req.user.id);
  res.json({ orders: orders.summaries(rows) });
});

function ownOrder(req) {
  const id = Number(req.params.id);
  const order = Number.isInteger(id) ? orders.loadOrder(id) : null;
  if (!order || order.customer.id !== req.user.id) throw notFound('Order not found.');
  return order;
}

router.get('/:id', (req, res) => {
  const order = ownOrder(req);
  delete order.customer;
  res.json({ order });
});

router.post('/:id/cancel', (req, res) => {
  const order = ownOrder(req);
  if (!['Pending Payment', 'Placed'].includes(order.status)) {
    throw conflict('This order has already been processed. Please contact us to cancel it.');
  }
  orders.cancelOrder(order.id, 'Cancelled by customer.');
  const updated = orders.loadOrder(order.id);
  delete updated.customer;
  res.json({ order: updated });
});

module.exports = router;
