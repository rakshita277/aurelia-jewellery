'use strict';
const express = require('express');
const rateLimit = require('express-rate-limit');
const db = require('../db');
const config = require('../config');
const payments = require('../services/payments');
const orders = require('../services/orders');
const { validate } = require('../middleware/validate');
const { requireAuth } = require('../middleware/auth');
const { badRequest, notFound, conflict, HttpError } = require('../utils/http');

const router = express.Router();
const gateway = express.Router(); // the built-in test gateway, mounted at /api/mock-gateway

const ownPendingOrder = (user, orderId) => {
  const order = orders.loadOrder(orderId);
  if (!order || order.customer.id !== user.id) throw notFound('Order not found.');
  return order;
};

router.get('/config', (_req, res) => {
  const provider = payments.provider();
  res.json({
    provider,
    testMode: true,
    keyId: provider === 'razorpay' ? config.payment.razorpay.keyId : null,
    ...(provider === 'mock' ? { testInfo: payments.TEST_INFO } : {}),
  });
});

/** Step 1: create a payment attempt for an unpaid order. */
router.post('/init', requireAuth, validate({ orderId: { type: 'int', required: true, min: 1 } }), async (req, res) => {
  const order = ownPendingOrder(req.user, req.valid.orderId);
  if (order.status !== 'Pending Payment' || order.paymentMethod !== 'online') {
    throw conflict('This order does not need a payment.');
  }
  const g = await payments.createGatewayOrder(order);
  db.prepare('INSERT INTO payments (order_id, provider, gateway_order_id, amount) VALUES (?, ?, ?, ?)')
    .run(order.id, g.provider, g.gatewayOrderId, g.amount);
  res.json({
    ...g,
    orderId: order.id,
    orderNumber: order.orderNumber,
    prefill: { name: req.user.name, email: req.user.email, contact: req.user.phone || '' },
  });
});

/** Step 3: the browser hands back the gateway's signed result. We verify it before marking anything paid. */
router.post(
  '/verify',
  requireAuth,
  validate({
    orderId: { type: 'int', required: true, min: 1 },
    gatewayOrderId: { required: true, max: 100 },
    paymentId: { required: true, max: 100 },
    signature: { required: true, max: 200 },
  }),
  (req, res) => {
    const { orderId, gatewayOrderId, paymentId, signature } = req.valid;
    const order = ownPendingOrder(req.user, orderId);
    const pay = db.prepare('SELECT * FROM payments WHERE gateway_order_id = ? AND order_id = ?').get(gatewayOrderId, orderId);
    if (!pay) throw badRequest('We could not match this payment to your order.');

    if (pay.status === 'paid') { // already confirmed: safe to repeat
      delete order.customer;
      return res.json({ order });
    }
    if (order.status !== 'Pending Payment') throw conflict('This order is no longer waiting for payment.');
    if (!payments.verifySignature(pay.provider, gatewayOrderId, paymentId, signature)) {
      db.prepare("UPDATE payments SET status = 'failed', error = 'Signature mismatch', updated_at = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE id = ?").run(pay.id);
      throw badRequest('Payment verification failed. You have not been charged.');
    }

    db.transaction(() => {
      db.prepare("UPDATE payments SET status = 'paid', gateway_payment_id = ?, error = NULL, updated_at = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE id = ?").run(paymentId, pay.id);
      db.prepare("UPDATE orders SET status = 'Placed', payment_status = 'Paid', updated_at = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE id = ?").run(orderId);
      orders.addHistory(orderId, 'Placed', 'Payment received.');
    })();

    const updated = orders.loadOrder(orderId);
    delete updated.customer;
    res.json({ order: updated });
  },
);

/** Lets the browser record that the customer closed checkout or the gateway reported a failure. The order stays open for a retry. */
router.post(
  '/failed',
  requireAuth,
  validate({
    orderId: { type: 'int', required: true, min: 1 },
    gatewayOrderId: { required: true, max: 100 },
    reason: { max: 200 },
  }),
  (req, res) => {
    const { orderId, gatewayOrderId, reason } = req.valid;
    ownPendingOrder(req.user, orderId);
    db.prepare("UPDATE payments SET status = 'failed', error = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE gateway_order_id = ? AND order_id = ? AND status = 'created'")
      .run(reason || 'Payment not completed', gatewayOrderId, orderId);
    res.json({ ok: true });
  },
);

/* ---------- built-in test gateway ---------- */

const chargeLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV === 'test',
  handler: (_req, _res, next) => next(new HttpError(429, 'Too many payment attempts. Please wait a minute.')),
});

gateway.post('/charge', requireAuth, chargeLimiter, (req, res) => {
  if (payments.provider() !== 'mock') throw notFound('Not found.');
  const gatewayOrderId = String(req.body?.gatewayOrderId || '');
  const pay = db.prepare("SELECT p.*, o.user_id FROM payments p JOIN orders o ON o.id = p.order_id WHERE p.gateway_order_id = ? AND p.provider = 'mock'").get(gatewayOrderId);
  if (!pay || pay.user_id !== req.user.id) throw notFound('Payment session not found.');
  if (pay.status === 'paid') throw conflict('This payment has already been completed.');

  let result;
  try {
    result = payments.mockCharge(gatewayOrderId, req.body || {});
  } catch (err) {
    db.prepare("UPDATE payments SET status = 'failed', error = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE id = ?").run(err.message, pay.id);
    throw err;
  }
  // Allow retry after an earlier failed attempt on the same gateway order.
  db.prepare("UPDATE payments SET status = 'created', gateway_payment_id = ?, method = ?, card_last4 = ?, error = NULL WHERE id = ?")
    .run(result.paymentId, result.method, result.last4, pay.id);
  res.json({ gatewayOrderId, paymentId: result.paymentId, signature: result.signature });
});

module.exports = { router, gateway };
