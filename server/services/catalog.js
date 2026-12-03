'use strict';
const db = require('../db');

const SORTS = {
  featured: 'p.is_featured DESC, p.id ASC',
  newest: 'p.created_at DESC, p.id DESC',
  price_asc: 'p.price ASC, p.id ASC',
  price_desc: 'p.price DESC, p.id ASC',
  name_asc: 'p.name COLLATE NOCASE ASC',
};

const BASE_FROM = 'FROM products p JOIN categories c ON c.id = p.category_id';
const BASE_COLS = 'p.*, c.name AS category_name, c.slug AS category_slug';

const escapeLike = (text) => `%${text.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;

function discountPct(row) {
  return row.original_price && row.original_price > row.price
    ? Math.round((1 - row.price / row.original_price) * 100)
    : 0;
}

function imagesFor(ids) {
  const map = new Map();
  if (!ids.length) return map;
  const rows = db
    .prepare(`SELECT id, product_id, url FROM product_images WHERE product_id IN (${ids.map(() => '?').join(',')}) ORDER BY position, id`)
    .all(...ids);
  for (const r of rows) {
    if (!map.has(r.product_id)) map.set(r.product_id, []);
    map.get(r.product_id).push({ id: r.id, url: r.url });
  }
  return map;
}

function shape(row, images = []) {
  return {
    id: row.id,
    sku: row.sku,
    name: row.name,
    slug: row.slug,
    description: row.description,
    price: row.price,
    originalPrice: row.original_price,
    discountPct: discountPct(row),
    metal: row.metal,
    purity: row.purity,
    weightGrams: row.weight_grams,
    gemDetails: row.gem_details,
    stock: row.stock,
    isFeatured: !!row.is_featured,
    isActive: !!row.is_active,
    category: { id: row.category_id, name: row.category_name, slug: row.category_slug },
    images,
    createdAt: row.created_at,
  };
}

function shapeMany(rows) {
  const imgs = imagesFor(rows.map((r) => r.id));
  return rows.map((r) => shape(r, imgs.get(r.id) || []));
}

function buildWhere(o, skip = {}) {
  const where = [];
  const params = [];
  if (!o.includeInactive) where.push('p.is_active = 1');
  if (o.status === 'active') where.push('p.is_active = 1');
  if (o.status === 'archived') where.push('p.is_active = 0');
  if (o.status === 'low') where.push('p.is_active = 1 AND p.stock <= 3');
  if (o.category) { where.push('c.slug = ?'); params.push(o.category); }
  if (o.categoryId) { where.push('p.category_id = ?'); params.push(o.categoryId); }
  if (o.q) {
    for (const word of o.q.split(/\s+/).filter(Boolean).slice(0, 5)) {
      const l = escapeLike(word);
      where.push("(p.name LIKE ? ESCAPE '\\' OR p.description LIKE ? ESCAPE '\\' OR p.sku LIKE ? ESCAPE '\\' OR p.purity LIKE ? ESCAPE '\\' OR p.metal LIKE ? ESCAPE '\\' OR c.name LIKE ? ESCAPE '\\')");
      params.push(l, l, l, l, l, l);
    }
  }
  if (!skip.price) {
    if (o.min != null) { where.push('p.price >= ?'); params.push(o.min); }
    if (o.max != null) { where.push('p.price <= ?'); params.push(o.max); }
  }
  if (!skip.purity && o.purity && o.purity.length) {
    where.push(`p.purity IN (${o.purity.map(() => '?').join(',')})`);
    params.push(...o.purity);
  }
  if (o.inStock) where.push('p.stock > 0');
  if (o.featured) where.push('p.is_featured = 1');
  return { sql: where.length ? `WHERE ${where.join(' AND ')}` : '', params };
}

function listProducts(o) {
  const limit = Math.min(Math.max(parseInt(o.limit, 10) || 12, 1), 48);
  const page = Math.max(parseInt(o.page, 10) || 1, 1);
  const order = SORTS[o.sort] || SORTS.featured;

  const { sql, params } = buildWhere(o);
  const total = db.prepare(`SELECT COUNT(*) AS n ${BASE_FROM} ${sql}`).get(...params).n;
  const pages = Math.max(1, Math.ceil(total / limit));
  const rows = db
    .prepare(`SELECT ${BASE_COLS} ${BASE_FROM} ${sql} ORDER BY ${order} LIMIT ? OFFSET ?`)
    .all(...params, limit, (Math.min(page, pages) - 1) * limit);

  // Facets ignore the price/purity filters so the controls don't shrink as you use them.
  const open = buildWhere(o, { price: true, purity: true });
  const range = db.prepare(`SELECT MIN(p.price) AS lo, MAX(p.price) AS hi ${BASE_FROM} ${open.sql}`).get(...open.params);
  const purities = db
    .prepare(`SELECT DISTINCT p.purity ${BASE_FROM} ${open.sql}${open.sql ? ' AND' : ' WHERE'} p.purity != '' ORDER BY p.purity`)
    .all(...open.params)
    .map((r) => r.purity);

  return {
    items: shapeMany(rows),
    meta: { total, page: Math.min(page, pages), pages, limit, minPrice: range.lo || 0, maxPrice: range.hi || 0 },
    facets: { purities },
  };
}

function getProduct(idOrSlug, { includeInactive = false } = {}) {
  const asId = /^\d+$/.test(String(idOrSlug)) ? Number(idOrSlug) : -1;
  const row = db
    .prepare(`SELECT ${BASE_COLS} ${BASE_FROM} WHERE (p.id = ? OR p.slug = ?) ${includeInactive ? '' : 'AND p.is_active = 1'}`)
    .get(asId, String(idOrSlug));
  if (!row) return null;
  return shape(row, imagesFor([row.id]).get(row.id) || []);
}

function getProductsByIds(ids) {
  if (!ids.length) return [];
  const rows = db
    .prepare(`SELECT ${BASE_COLS} ${BASE_FROM} WHERE p.is_active = 1 AND p.id IN (${ids.map(() => '?').join(',')})`)
    .all(...ids);
  return shapeMany(rows);
}

function relatedProducts(product, limit = 4) {
  const rows = db
    .prepare(`SELECT ${BASE_COLS} ${BASE_FROM} WHERE p.is_active = 1 AND p.category_id = ? AND p.id != ? ORDER BY ABS(p.price - ?) ASC LIMIT ?`)
    .all(product.category.id, product.id, product.price, limit);
  return shapeMany(rows);
}

function listCategories() {
  return db
    .prepare(`SELECT c.*, (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id AND p.is_active = 1) AS product_count
              FROM categories c ORDER BY c.sort_order, c.id`)
    .all()
    .map((c) => ({
      id: c.id, name: c.name, slug: c.slug, description: c.description, image: c.image, productCount: c.product_count,
    }));
}

module.exports = { shape, shapeMany, listProducts, getProduct, getProductsByIds, relatedProducts, listCategories, imagesFor, discountPct };
