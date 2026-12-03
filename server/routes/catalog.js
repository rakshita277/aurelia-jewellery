'use strict';
const express = require('express');
const catalog = require('../services/catalog');
const { validate } = require('../middleware/validate');
const { notFound } = require('../utils/http');

const router = express.Router();

router.get('/categories', (_req, res) => res.json({ categories: catalog.listCategories() }));

router.get(
  '/products',
  validate({
    category: { max: 60 },
    q: { max: 80 },
    min: { type: 'int', min: 0, max: 100000000 },
    max: { type: 'int', min: 0, max: 100000000 },
    purity: { max: 60 },
    inStock: { type: 'boolean' },
    featured: { type: 'boolean' },
    sort: { enum: ['featured', 'newest', 'price_asc', 'price_desc', 'name_asc'], default: 'featured' },
    page: { type: 'int', min: 1, max: 10000, default: 1 },
    limit: { type: 'int', min: 1, max: 48, default: 12 },
  }, 'query'),
  (req, res) => {
    const v = req.valid;
    res.json(catalog.listProducts({
      ...v,
      purity: v.purity ? v.purity.split(',').map((x) => x.trim()).filter(Boolean).slice(0, 6) : [],
    }));
  },
);

// Used by the cart to refresh prices and stock for the items stored in the browser.
router.get('/products/by-ids', (req, res) => {
  const ids = String(req.query.ids || '')
    .split(',')
    .map(Number)
    .filter((n) => Number.isInteger(n) && n > 0)
    .slice(0, 30);
  res.json({ items: catalog.getProductsByIds(ids) });
});

router.get('/products/:idOrSlug', (req, res) => {
  const product = catalog.getProduct(req.params.idOrSlug);
  if (!product) throw notFound('That product could not be found.');
  res.json({ product, related: catalog.relatedProducts(product) });
});

module.exports = router;
