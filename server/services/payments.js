'use strict';
/**
 * Payment gateway adapter.
 *
 *  - "mock"     : a built-in TEST-MODE gateway that behaves like Razorpay/Stripe Checkout
 *                 (gateway order -> card/UPI charge -> signed payment id -> server-side signature check).
 *  - "razorpay" : Razorpay in test mode. Needs RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET.
 *
 * Both use the same signature scheme: HMAC-SHA256(gateway_order_id + "|" + payment_id, secret).
 * No card numbers are ever stored; only the brand's last four digits.
 */
const crypto = require('crypto');
const config = require('../config');
const { HttpError } = require('../utils/http');

const provider = () => config.payment.provider;

const secretFor = (prov) => (prov === 'razorpay' ? config.payment.razorpay.keySecret : config.payment.mockSecret);

function sign(prov, gatewayOrderId, paymentId) {
  return crypto.createHmac('sha256', secretFor(prov)).update(`${gatewayOrderId}|${paymentId}`).digest('hex');
}

function verifySignature(prov, gatewayOrderId, paymentId, signature) {
  const expected = Buffer.from(sign(prov, gatewayOrderId, paymentId));
  const given = Buffer.from(String(signature || ''));
  return expected.length === given.length && crypto.timingSafeEqual(expected, given);
}

/** Creates the order on the gateway side. Returns what the browser needs to open checkout. */
async function createGatewayOrder(order) {
  const amount = order.total * 100; // paise
  if (provider() === 'razorpay') {
    const { keyId, keySecret } = config.payment.razorpay;
    if (!keyId || !keySecret) throw new HttpError(503, 'Online payments are not configured yet.');
    const res = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`,
      },
      body: JSON.stringify({ amount, currency: 'INR', receipt: order.orderNumber }),
    });
    if (!res.ok) throw new HttpError(502, 'The payment gateway could not start this payment. Please try again.');
    const body = await res.json();
    return { provider: 'razorpay', gatewayOrderId: body.id, amount, currency: 'INR', keyId };
  }
  return {
    provider: 'mock',
    gatewayOrderId: `order_${crypto.randomBytes(8).toString('hex')}`,
    amount,
    currency: 'INR',
    keyId: 'mock_test_key',
  };
}

/* ---------- built-in test gateway ---------- */

const luhn = (digits) => {
  let sum = 0;
  let alt = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let n = Number(digits[i]);
    if (alt) { n *= 2; if (n > 9) n -= 9; }
    sum += n;
    alt = !alt;
  }
  return sum % 10 === 0;
};

const TEST_CARDS = {
  '4111111111111111': { ok: true, brand: 'Visa' },
  '5555555555554444': { ok: true, brand: 'Mastercard' },
  '4000000000000002': { ok: false, error: 'The card was declined by the bank.' },
  '4000000000009995': { ok: false, error: 'Insufficient funds on this card.' },
  '4000000000000069': { ok: false, error: 'This card has expired.' },
};

const TEST_INFO = {
  cards: [
    { number: '4111 1111 1111 1111', result: 'Payment succeeds (Visa)' },
    { number: '5555 5555 5555 4444', result: 'Payment succeeds (Mastercard)' },
    { number: '4000 0000 0000 0002', result: 'Declined by bank' },
    { number: '4000 0000 0000 9995', result: 'Insufficient funds' },
  ],
  upi: [
    { id: 'success@upi', result: 'Payment succeeds' },
    { id: 'failure@upi', result: 'Payment fails' },
  ],
  note: 'Use any future expiry date (e.g. 12/34) and any 3-digit CVV.',
};

/** Simulated charge. Returns { paymentId, signature, method, last4 } or throws a 402. */
function mockCharge(gatewayOrderId, { method, card, upi }) {
  const fail = (msg) => new HttpError(402, msg);
  let last4 = null;

  if (method === 'upi') {
    const id = String(upi || '').trim().toLowerCase();
    if (!/^[a-z0-9._-]{2,}@[a-z]{2,}$/.test(id)) throw fail('Enter a valid UPI ID. For testing use success@upi.');
    if (id !== 'success@upi') throw fail('The UPI payment was declined.');
  } else if (method === 'card') {
    const number = String(card?.number || '').replace(/\s+/g, '');
    if (!/^\d{13,19}$/.test(number) || !luhn(number)) throw fail('Enter a valid card number.');
    const m = /^(\d{2})\s*\/\s*(\d{2})$/.exec(String(card?.expiry || '').trim());
    if (!m || Number(m[1]) < 1 || Number(m[1]) > 12) throw fail('Enter the expiry as MM/YY.');
    const now = new Date();
    const expiresAfter = new Date(2000 + Number(m[2]), Number(m[1]), 1); // first day of the month after expiry
    if (expiresAfter <= now) throw fail('This card has expired.');
    if (!/^\d{3,4}$/.test(String(card?.cvv || ''))) throw fail('Enter the 3-digit CVV.');
    const known = TEST_CARDS[number];
    if (!known) throw fail('This card is not accepted in test mode. Use 4111 1111 1111 1111.');
    if (!known.ok) throw fail(known.error);
    last4 = number.slice(-4);
  } else {
    throw fail('Choose a payment method.');
  }

  const paymentId = `pay_${crypto.randomBytes(8).toString('hex')}`;
  return { paymentId, signature: sign('mock', gatewayOrderId, paymentId), method, last4 };
}

module.exports = { provider, createGatewayOrder, verifySignature, mockCharge, TEST_INFO };
