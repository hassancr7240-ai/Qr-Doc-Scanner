#!/usr/bin/env node
'use strict';
// Sets the password of an existing admin account.
// Usage:  ADMIN_NEW_PASSWORD='...' npm run set-admin-password -- <username>
// Pass the password through the environment, not on the command line, so it does not
// end up in shell history or the process list.
require('dotenv').config({ quiet: true });
const { db } = require('../src/db');
const { hashPassword } = require('../src/auth');

const username = process.argv[2] || process.env.ADMIN_USERNAME || 'admin';
const password = process.env.ADMIN_NEW_PASSWORD || '';

if (password.length < 12) {
  console.error('Set ADMIN_NEW_PASSWORD to a password of at least 12 characters.');
  process.exit(1);
}
const row = db.prepare('SELECT username FROM admins WHERE username = ?').get(username);
if (!row) {
  console.error(`No admin account named "${username}".`);
  process.exit(1);
}
db.prepare('UPDATE admins SET password_hash = ? WHERE username = ?').run(hashPassword(password), username);
console.log(`Password updated for "${username}". Existing sessions stay valid until they expire.`);
