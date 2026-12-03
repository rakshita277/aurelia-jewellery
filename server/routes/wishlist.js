'use strict';
const express = require('express');
const db = require('../db');
const catalog = require('../services/catalog');
const { requireAuth } = require('../middleware/auth');
const { notFound, badRequest } = require('../utils/http');

const router = express.Router();
router.use(requireAuth);

const productId = (req) => {
  const id = Number(req.params.productId);
  if (!Number.isInteger(id) || id < 1) throw badRequest('Invalid product.');
  return id;
};

router.get('/', (req, res) => {
  const rows = db
    .prepare(`SELECT p.*, c.name AS category_name, c.slug AS category_slug
              FROM wishlist_items w
              JOIN products p ON p.id = w.product_id
              JOIN categories c ON c.id = p.category_id
              WHERE w.user_id = ? AND p.is_active = 1
              ORDER BY w.created_at DESC, p.id DESC`)
    .all(req.user.id);
  res.json({ items: catalog.shapeMany(rows) });
});

router.post('/:productId', (req, res) => {
  const id = productId(req);
  if (!db.prepare('SELECT 1 FROM products WHERE id = ? AND is_active = 1').get(id)) throw notFound('That product could not be found.');
  db.prepare('INSERT OR IGNORE INTO wishlist_items (user_id, product_id) VALUES (?, ?)').run(req.user.id, id);
  res.status(201).json({ ok: true });
});

router.delete('/:productId', (req, res) => {
  db.prepare('DELETE FROM wishlist_items WHERE user_id = ? AND product_id = ?').run(req.user.id, productId(req));
  res.json({ ok: true });
});

module.exports = router;
