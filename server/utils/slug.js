'use strict';
// NOTE: the database is required lazily so that slugify() can be used by scripts that never touch the DB.

function slugify(text) {
  return String(text || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'item';
}

/** Returns a slug that is unique in `table` (optionally ignoring row `excludeId`). */
function uniqueSlug(table, text, excludeId = 0) {
  if (!['products', 'categories'].includes(table)) throw new Error('Unsupported table');
  const db = require('../db');
  const base = slugify(text);
  let slug = base;
  let n = 2;
  const stmt = db.prepare(`SELECT 1 FROM ${table} WHERE slug = ? AND id != ?`);
  while (stmt.get(slug, excludeId)) slug = `${base}-${n++}`;
  return slug;
}

module.exports = { slugify, uniqueSlug };
