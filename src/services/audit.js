import { getDb } from '../db.js';

export function writeAudit({ user, action, documentId = null }) {
  const db = getDb();
  const timestamp = new Date().toISOString();
  db.prepare(
    'INSERT INTO audit_log (user, action, document_id, timestamp) VALUES (?, ?, ?, ?)'
  ).run(user, action, documentId, timestamp);
}

export function listAudit({ documentId, limit = 50 } = {}) {
  const db = getDb();
  if (documentId) {
    return db
      .prepare(
        'SELECT * FROM audit_log WHERE document_id = ? ORDER BY id DESC LIMIT ?'
      )
      .all(documentId, limit);
  }
  return db
    .prepare('SELECT * FROM audit_log ORDER BY id DESC LIMIT ?')
    .all(limit);
}
