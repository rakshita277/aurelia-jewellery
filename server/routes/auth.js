'use strict';
const express = require('express');
const bcrypt = require('bcryptjs');
const rateLimit = require('express-rate-limit');
const config = require('../config');
const db = require('../db');
const { validate, passwordRule } = require('../middleware/validate');
const { signToken, publicUser, requireAuth } = require('../middleware/auth');
const { conflict, badRequest, HttpError } = require('../utils/http');

const router = express.Router();

const limiter = rateLimit({
  windowMs: config.rateLimit.windowMs,
  limit: config.rateLimit.authMax,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV === 'test',
  handler: (_req, _res, next) => next(new HttpError(429, 'Too many attempts. Please wait a few minutes and try again.')),
});

// Compared against when the email is unknown, so response time doesn't reveal which emails exist.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);

router.post(
  '/register',
  limiter,
  validate({
    name: { required: true, min: 2, max: 60, label: 'Name' },
    email: { type: 'email', required: true },
    phone: { type: 'phone' },
    password: passwordRule,
  }),
  (req, res) => {
    const { name, email, phone, password } = req.valid;
    if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) {
      throw conflict('An account with this email already exists.', { email: 'This email is already registered. Try signing in.' });
    }
    const info = db
      .prepare('INSERT INTO users (name, email, phone, password_hash) VALUES (?, ?, ?, ?)')
      .run(name, email, phone || null, bcrypt.hashSync(password, 10));
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
    res.status(201).json({ token: signToken(user), user: publicUser(user) });
  },
);

router.post(
  '/login',
  limiter,
  validate({
    email: { type: 'email', required: true },
    password: { required: true, max: 72, trim: false, label: 'Password' },
  }),
  (req, res) => {
    const { email, password } = req.valid;
    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    const ok = bcrypt.compareSync(password, user ? user.password_hash : DUMMY_HASH);
    if (!user || !ok || !user.is_active) throw new HttpError(401, 'Incorrect email or password.');
    res.json({ token: signToken(user), user: publicUser(user) });
  },
);

router.get('/me', requireAuth, (req, res) => res.json({ user: publicUser(req.user) }));

router.put(
  '/profile',
  requireAuth,
  validate({
    name: { required: true, min: 2, max: 60, label: 'Name' },
    phone: { type: 'phone' },
  }),
  (req, res) => {
    const { name, phone } = req.valid;
    db.prepare('UPDATE users SET name = ?, phone = ? WHERE id = ?').run(name, phone || null, req.user.id);
    res.json({ user: publicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id)) });
  },
);

router.put(
  '/password',
  requireAuth,
  validate({
    currentPassword: { required: true, max: 72, trim: false, label: 'Current password' },
    newPassword: { ...passwordRule, label: 'New password' },
  }),
  (req, res) => {
    const { currentPassword, newPassword } = req.valid;
    if (!bcrypt.compareSync(currentPassword, req.user.password_hash)) {
      throw badRequest('Your current password is incorrect.', { currentPassword: 'Your current password is incorrect.' });
    }
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(bcrypt.hashSync(newPassword, 10), req.user.id);
    res.json({ ok: true });
  },
);

module.exports = router;
