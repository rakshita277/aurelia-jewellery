'use strict';
const jwt = require('jsonwebtoken');
const config = require('../config');
const db = require('../db');
const { unauthorized, forbidden } = require('../utils/http');

function signToken(user) {
  return jwt.sign({ sub: user.id, role: user.role }, config.jwt.secret, { expiresIn: config.jwt.expiresIn });
}

function publicUser(u) {
  return { id: u.id, name: u.name, email: u.email, phone: u.phone || '', role: u.role, createdAt: u.created_at };
}

/** Returns the signed-in user row (fresh from the DB) or null. */
function userFromRequest(req) {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) return null;
  try {
    const payload = jwt.verify(token, config.jwt.secret);
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(payload.sub);
    return user && user.is_active ? user : null;
  } catch {
    return null;
  }
}

function requireAuth(req, _res, next) {
  const user = userFromRequest(req);
  if (!user) return next(unauthorized());
  req.user = user;
  next();
}

function requireAdmin(req, _res, next) {
  const user = userFromRequest(req);
  if (!user) return next(unauthorized('Please sign in as an administrator.'));
  if (user.role !== 'admin') return next(forbidden('Administrator access required.'));
  req.user = user;
  next();
}

module.exports = { signToken, publicUser, requireAuth, requireAdmin };
