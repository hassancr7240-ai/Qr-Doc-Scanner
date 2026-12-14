'use strict';
// SQLite access via Node's built-in node:sqlite module (Node 22.13+).
// Every query uses ? placeholders; no user input is ever concatenated into SQL.
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const config = require('./config');
const { hashPassword } = require('./auth');

fs.mkdirSync(path.dirname(config.dbFile), { recursive: true });
const db = new DatabaseSync(config.dbFile);
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

db.exec(`
  CREATE TABLE IF NOT EXISTS documents (
    id            TEXT PRIMARY KEY,
    serial        TEXT NOT NULL,
    full_name_en  TEXT NOT NULL,
    full_name_fa  TEXT NOT NULL,
    full_name_ps  TEXT NOT NULL,
    doc_type_en   TEXT NOT NULL,
    doc_type_fa   TEXT NOT NULL,
    doc_type_ps   TEXT NOT NULL,
    place_en      TEXT NOT NULL,
    place_fa      TEXT NOT NULL,
    place_ps      TEXT NOT NULL,
    date_hijri    TEXT NOT NULL,
    date_g        TEXT NOT NULL,
    status        TEXT NOT NULL CHECK (status IN ('valid', 'revoked')),
    created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS admins (
    username      TEXT PRIMARY KEY,
    password_hash TEXT NOT NULL,
    created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
`);

const SAMPLE = {
  id: '1405/316865',
  serial: 'MOFA042554',
  full_name_en: 'Nasratullah Halim',
  full_name_fa: 'نصرت الله حلیم',
  full_name_ps: 'نصرت الله حلیم',
  doc_type_en: 'Document Attestation',
  doc_type_fa: 'تصدیق سند',
  doc_type_ps: 'د سند تصدیق',
  place_en: 'Directorate of Consular Affairs',
  place_fa: 'ریاست امور قونسلی',
  place_ps: 'د قونسلي چارو ریاست',
  date_hijri: '1405/09/01',
  date_g: '22 NOV 2026',
  status: 'valid',
};

function insertDocument(d) {
  const cols = Object.keys(d);
  db.prepare(`INSERT INTO documents (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`)
    .run(...cols.map((c) => d[c]));
}

function seed() {
  const hasDocs = db.prepare('SELECT COUNT(*) AS n FROM documents').get().n;
  if (!hasDocs) insertDocument(SAMPLE);
  const adminExists = db.prepare('SELECT 1 FROM admins WHERE username = ?').get(config.adminUsername);
  if (!adminExists) {
    if (!config.adminPassword) {
      throw new Error('ADMIN_PASSWORD must be set in .env before the first start.');
    }
    db.prepare('INSERT INTO admins (username, password_hash) VALUES (?, ?)')
      .run(config.adminUsername, hashPassword(config.adminPassword));
  }
}
seed();

// Columns the import and export use (no created_at: it is set by the database).
const FORM_COLUMNS = [
  'id', 'serial',
  'full_name_en', 'full_name_fa', 'full_name_ps',
  'doc_type_en', 'doc_type_fa', 'doc_type_ps',
  'place_en', 'place_fa', 'place_ps',
  'date_hijri', 'date_g', 'status',
];
const COLUMNS = [...FORM_COLUMNS, 'created_at'];

const documents = {
  get(id) {
    return db.prepare(`SELECT ${COLUMNS.join(',')} FROM documents WHERE id = ?`).get(id) || null;
  },
  list(search = '') {
    const like = '%' + search.replace(/[\\%_]/g, (c) => '\\' + c) + '%';
    return db.prepare(
      `SELECT ${COLUMNS.join(',')} FROM documents
       WHERE id LIKE ? ESCAPE '\\' OR full_name_en LIKE ? ESCAPE '\\'
          OR full_name_fa LIKE ? ESCAPE '\\' OR full_name_ps LIKE ? ESCAPE '\\'
          OR serial LIKE ? ESCAPE '\\'
       ORDER BY id DESC`
    ).all(like, like, like, like, like);
  },
  create: insertDocument,
  update(id, d) {
    const cols = Object.keys(d);
    db.prepare(`UPDATE documents SET ${cols.map((c) => c + ' = ?').join(', ')} WHERE id = ?`)
      .run(...cols.map((c) => d[c]), id);
  },
  remove(id) {
    return db.prepare('DELETE FROM documents WHERE id = ?').run(id).changes > 0;
  },
};

const admins = {
  find(username) {
    return db.prepare('SELECT username, password_hash FROM admins WHERE username = ?').get(username) || null;
  },
};

module.exports = { db, documents, admins, FORM_COLUMNS };
