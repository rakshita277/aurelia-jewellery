'use strict';
const path = require('path');

const root = path.join(__dirname, '..');
require('dotenv').config({ path: path.join(root, '.env') });

const env = process.env.NODE_ENV || 'development';
const isProd = env === 'production';

if (isProd && !process.env.JWT_SECRET) {
  throw new Error('JWT_SECRET must be set when NODE_ENV=production');
}

module.exports = {
  env,
  isProd,
  root,
  port: Number(process.env.PORT) || 3000,
  trustProxy: process.env.TRUST_PROXY || false,
  dbPath: process.env.DB_PATH === ':memory:' ? ':memory:'
    : process.env.DB_PATH ? path.resolve(root, process.env.DB_PATH) : path.join(root, 'data', 'store.db'),
  publicDir: path.join(root, 'public'),
  uploadDir: process.env.UPLOAD_DIR ? path.resolve(root, process.env.UPLOAD_DIR) : path.join(root, 'public', 'uploads'),
  uploadUrlPrefix: '/uploads',
  autoSeed: process.env.AUTO_SEED !== 'false',
  admin: {
    email: process.env.ADMIN_EMAIL || 'admin@aurelia.test',
    password: process.env.ADMIN_PASSWORD || 'Admin@123',
  },
  jwt: {
    secret: process.env.JWT_SECRET || 'dev-only-secret-change-me',
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
  },
  payment: {
    provider: (process.env.PAYMENT_PROVIDER || 'mock').toLowerCase(),
    mockSecret: process.env.MOCK_GATEWAY_SECRET || 'mock-gateway-test-secret',
    razorpay: {
      keyId: process.env.RAZORPAY_KEY_ID || '',
      keySecret: process.env.RAZORPAY_KEY_SECRET || '',
    },
  },
  // Prices are in whole rupees and include GST.
  shipping: { fee: 499, freeAbove: 25000, codLimit: 50000 },
  rateLimit: {
    windowMs: 15 * 60 * 1000,
    authMax: Number(process.env.AUTH_RATE_LIMIT) || 30,
  },
};
