import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { config } from './config.js';
import { hashPassword } from './utils/password.js';

let db;

export function getDb() {
  if (!db) {
    throw new Error('Database not initialized. Call initDb() first.');
  }
  return db;
}

export function initDb({ dbFile = config.dbFile } = {}) {
  const dir = path.dirname(dbFile);
  fs.mkdirSync(dir, { recursive: true });

  db = new DatabaseSync(dbFile);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS documents (
      id TEXT PRIMARY KEY,
      full_name_en TEXT NOT NULL,
      full_name_fa TEXT NOT NULL,
      full_name_ps TEXT NOT NULL,
      doc_type_en TEXT NOT NULL,
      doc_type_fa TEXT NOT NULL,
      doc_type_ps TEXT NOT NULL,
      date_hijri TEXT NOT NULL,
      date_gregorian TEXT NOT NULL,
      place_en TEXT NOT NULL,
      place_fa TEXT NOT NULL,
      place_ps TEXT NOT NULL,
      serial TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('valid', 'revoked')),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      created_by TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_documents_status ON documents(status);
    CREATE INDEX IF NOT EXISTS idx_documents_serial ON documents(serial);
    CREATE INDEX IF NOT EXISTS idx_documents_name_en ON documents(full_name_en);

    CREATE TABLE IF NOT EXISTS audit_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user TEXT NOT NULL,
      action TEXT NOT NULL,
      document_id TEXT,
      timestamp TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_audit_document ON audit_log(document_id);
    CREATE INDEX IF NOT EXISTS idx_audit_timestamp ON audit_log(timestamp);

    CREATE TABLE IF NOT EXISTS admin_users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);

  return db;
}

export async function ensureAdminUser() {
  const database = getDb();
  const row = database.prepare('SELECT COUNT(*) AS c FROM admin_users').get();
  if (row.c === 0) {
    const now = new Date().toISOString();
    const passwordHash = await hashPassword(config.adminPassword);
    database
      .prepare(
        'INSERT INTO admin_users (username, password_hash, created_at) VALUES (?, ?, ?)'
      )
      .run(config.adminUsername, passwordHash, now);
    console.log(`Created initial admin user: ${config.adminUsername}`);
  }
}

export function closeDb() {
  if (db) {
    db.close();
    db = null;
  }
}
