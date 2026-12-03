'use strict';
const express = require('express');
const helmet = require('helmet');
const config = require('./config');
const { apiNotFound, errorHandler } = require('./middleware/errors');

function createApp() {
  const app = express();
  app.disable('x-powered-by');
  if (config.trustProxy) app.set('trust proxy', /^\d+$/.test(config.trustProxy) ? Number(config.trustProxy) : config.trustProxy);

  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", 'https://checkout.razorpay.com'],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com'],
          imgSrc: ["'self'", 'data:', 'blob:'],
          connectSrc: ["'self'", 'https://api.razorpay.com', 'https://lumberjack.razorpay.com'],
          frameSrc: ["'self'", 'https://api.razorpay.com', 'https://checkout.razorpay.com'],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
          frameAncestors: ["'self'"],
        },
      },
      crossOriginEmbedderPolicy: false,
      crossOriginResourcePolicy: { policy: 'same-site' },
    }),
  );
  app.use(express.json({ limit: '100kb' }));

  app.get('/api/health', (_req, res) => res.json({ ok: true }));
  app.use('/api/auth', require('./routes/auth'));
  app.use('/api', require('./routes/catalog'));
  app.use('/api/wishlist', require('./routes/wishlist'));
  app.use('/api/orders', require('./routes/orders'));
  const payments = require('./routes/payments');
  app.use('/api/payments', payments.router);
  app.use('/api/mock-gateway', payments.gateway);
  app.use('/api/admin', require('./routes/admin'));

  // API errors are always JSON; unknown /api paths get a JSON 404.
  app.use(apiNotFound);

  app.use(express.static(config.publicDir, { maxAge: config.isProd ? '1h' : 0, index: 'index.html' }));
  app.use((_req, res) => res.status(404).type('text').send('Page not found'));

  app.use(errorHandler);
  return app;
}

function start() {
  require('./db');
  if (config.autoSeed && require('./seed').seed()) {
    console.log('Empty database detected: demo data created.');
  }
  const app = createApp();
  const server = app.listen(config.port, () => {
    console.log(`\n  Aurelia jewellery store running (${config.env})`);
    console.log(`  Storefront:  http://localhost:${config.port}/`);
    console.log(`  Admin panel: http://localhost:${config.port}/admin/`);
    console.log(`  Payments:    ${config.payment.provider} (test mode)\n`);
  });
  const stop = () => server.close(() => process.exit(0));
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  return server;
}

if (require.main === module) start();

module.exports = { createApp, start };
