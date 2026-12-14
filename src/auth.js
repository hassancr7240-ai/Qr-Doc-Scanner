'use strict';
// Password hashing (scrypt, built into Node), admin guard, and CSRF tokens.
const crypto = require('crypto');

const KEYLEN = 64;

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, KEYLEN).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

function verifyPassword(password, stored) {
  const parts = String(stored || '').split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const expected = Buffer.from(parts[2], 'hex');
  const actual = crypto.scryptSync(String(password), parts[1], expected.length);
  return crypto.timingSafeEqual(actual, expected);
}

function requireAdmin(req, res, next) {
  if (req.session && req.session.admin) return next();
  return res.redirect('/admin/login');
}

/** Creates a per-session CSRF token and exposes it to views as res.locals.csrf. */
function csrf(req, res, next) {
  if (!req.session.csrf) req.session.csrf = crypto.randomBytes(24).toString('hex');
  res.locals.csrf = req.session.csrf;
  next();
}

/** Rejects any POST whose _csrf field does not match the session token. */
function checkCsrf(req, res, next) {
  const sent = req.body && req.body._csrf;
  const ok = sent && req.session.csrf &&
    sent.length === req.session.csrf.length &&
    crypto.timingSafeEqual(Buffer.from(sent), Buffer.from(req.session.csrf));
  if (!ok) return res.status(403).render('error', { title: 'Forbidden', message: 'Your form expired. Please go back and try again.', t: null, lang: 'en' });
  next();
}

module.exports = { hashPassword, verifyPassword, requireAdmin, csrf, checkCsrf };
