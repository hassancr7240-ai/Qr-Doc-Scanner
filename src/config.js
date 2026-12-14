'use strict';
// Loads settings from .env (if present) and environment variables.
require('dotenv').config({ quiet: true });
const path = require('path');

function bool(v, fallback) {
  if (v === undefined || v === '') return fallback;
  return /^(1|true|yes|on)$/i.test(String(v).trim());
}
function int(v, fallback) {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? n : fallback;
}

// TRUST_PROXY: number of proxy hops in front of the app (0 = none). Use 1 behind one
// load balancer or reverse proxy. "true" is read as 1, not "trust everything", so a
// client cannot fake its address with X-Forwarded-For.
function parseTrustProxy(v) {
  if (v === undefined || v === '' || /^(0|false|no|off)$/i.test(String(v).trim())) return 0;
  if (/^(true|yes|on)$/i.test(String(v).trim())) return 1;
  const n = parseInt(v, 10);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

const verifyPath = (process.env.VERIFY_PATH || '/DocumentVerification.aspx').trim();

const config = {
  port: int(process.env.PORT, 3000),
  baseUrl: (process.env.BASE_URL || 'http://localhost:3000').replace(/\/+$/, ''),
  verifyPath: verifyPath.startsWith('/') ? verifyPath : '/' + verifyPath,
  dbFile: path.resolve(process.env.DB_FILE || './data/verify.db'),
  adminUsername: process.env.ADMIN_USERNAME || 'admin',
  adminPassword: process.env.ADMIN_PASSWORD || '',
  sessionSecret: process.env.SESSION_SECRET || '',
  cookieSecure: bool(process.env.COOKIE_SECURE, false),
  trustProxy: parseTrustProxy(process.env.TRUST_PROXY),
  verifyRatePerMin: int(process.env.VERIFY_RATE_LIMIT_PER_MIN, 30),
  adminPrefix: '/admin',
  // Office name and sub-title shown in the public header. Set these to the office's own text.
  brandName: (process.env.BRAND_NAME || 'Consular Verify').trim(),
  brandUnit: (process.env.BRAND_UNIT || 'Document Verification').trim(),
};

/** Full URL that a QR code should encode for a document id. */
config.verifyUrlFor = (id) =>
  config.baseUrl + config.verifyPath + '?id=' + encodeURIComponent(id);

module.exports = config;
