import { getDb } from '../db.js';
import { writeAudit } from './audit.js';
import { isValidDocumentId, normalizeDocumentId } from '../utils/validation.js';

const PUBLIC_FIELDS = [
  'id',
  'full_name_en',
  'full_name_fa',
  'full_name_ps',
  'doc_type_en',
  'doc_type_fa',
  'doc_type_ps',
  'date_hijri',
  'date_gregorian',
  'place_en',
  'place_fa',
  'place_ps',
  'serial',
  'status',
];

export function toPublicDocument(row, lang = 'en') {
  if (!row) return null;
  const l = ['en', 'fa', 'ps'].includes(lang) ? lang : 'en';
  return {
    id: row.id,
    full_name: row[`full_name_${l}`],
    doc_type: row[`doc_type_${l}`],
    date_hijri: row.date_hijri,
    date_gregorian: row.date_gregorian,
    place: row[`place_${l}`],
    serial: row.serial,
    status: row.status,
  };
}

export function toAdminDocument(row) {
  if (!row) return null;
  const out = {};
  for (const key of [
    ...PUBLIC_FIELDS,
    'created_at',
    'updated_at',
    'created_by',
  ]) {
    out[key] = row[key];
  }
  return out;
}

export function findById(id) {
  const db = getDb();
  return db.prepare('SELECT * FROM documents WHERE id = ?').get(normalizeDocumentId(id));
}

export function verifyDocument(id, lang = 'en') {
  const normalized = normalizeDocumentId(id);
  if (!isValidDocumentId(normalized)) {
    return { httpStatus: 400, body: { status: 'invalid_id', message: 'Malformed document id' } };
  }
  const row = findById(normalized);
  if (!row) {
    return { httpStatus: 200, body: { status: 'not_found' } };
  }
  return {
    httpStatus: 200,
    body: {
      status: row.status,
      document: toPublicDocument(row, lang),
    },
  };
}

export function listDocuments({ q, status, page, limit, offset }) {
  const db = getDb();
  const clauses = [];
  const params = [];

  if (q) {
    const like = `%${q}%`;
    clauses.push(
      `(id LIKE ? OR full_name_en LIKE ? OR full_name_fa LIKE ? OR full_name_ps LIKE ? OR serial LIKE ?)`
    );
    params.push(like, like, like, like, like);
  }
  if (status === 'valid' || status === 'revoked') {
    clauses.push('status = ?');
    params.push(status);
  }

  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const total = db
    .prepare(`SELECT COUNT(*) AS c FROM documents ${where}`)
    .get(...params).c;

  const rows = db
    .prepare(
      `SELECT * FROM documents ${where} ORDER BY updated_at DESC LIMIT ? OFFSET ?`
    )
    .all(...params, limit, offset);

  return {
    total,
    page,
    limit,
    documents: rows.map(toAdminDocument),
  };
}

export function createDocument(data, username) {
  const db = getDb();
  const existing = findById(data.id);
  if (existing) {
    const err = new Error('Document id already exists');
    err.code = 'DUPLICATE';
    throw err;
  }

  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO documents (
      id, full_name_en, full_name_fa, full_name_ps,
      doc_type_en, doc_type_fa, doc_type_ps,
      date_hijri, date_gregorian,
      place_en, place_fa, place_ps,
      serial, status, created_at, updated_at, created_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    data.id,
    data.full_name_en,
    data.full_name_fa,
    data.full_name_ps,
    data.doc_type_en,
    data.doc_type_fa,
    data.doc_type_ps,
    data.date_hijri,
    data.date_gregorian,
    data.place_en,
    data.place_fa,
    data.place_ps,
    data.serial,
    data.status || 'valid',
    now,
    now,
    username
  );

  writeAudit({ user: username, action: 'create', documentId: data.id });
  return toAdminDocument(findById(data.id));
}

export function updateDocument(id, data, username) {
  const db = getDb();
  const existing = findById(id);
  if (!existing) {
    const err = new Error('Document not found');
    err.code = 'NOT_FOUND';
    throw err;
  }

  const merged = {
    full_name_en: data.full_name_en ?? existing.full_name_en,
    full_name_fa: data.full_name_fa ?? existing.full_name_fa,
    full_name_ps: data.full_name_ps ?? existing.full_name_ps,
    doc_type_en: data.doc_type_en ?? existing.doc_type_en,
    doc_type_fa: data.doc_type_fa ?? existing.doc_type_fa,
    doc_type_ps: data.doc_type_ps ?? existing.doc_type_ps,
    date_hijri: data.date_hijri ?? existing.date_hijri,
    date_gregorian: data.date_gregorian ?? existing.date_gregorian,
    place_en: data.place_en ?? existing.place_en,
    place_fa: data.place_fa ?? existing.place_fa,
    place_ps: data.place_ps ?? existing.place_ps,
    serial: data.serial ?? existing.serial,
    status: data.status ?? existing.status,
  };

  const now = new Date().toISOString();
  db.prepare(
    `UPDATE documents SET
      full_name_en = ?, full_name_fa = ?, full_name_ps = ?,
      doc_type_en = ?, doc_type_fa = ?, doc_type_ps = ?,
      date_hijri = ?, date_gregorian = ?,
      place_en = ?, place_fa = ?, place_ps = ?,
      serial = ?, status = ?, updated_at = ?
    WHERE id = ?`
  ).run(
    merged.full_name_en,
    merged.full_name_fa,
    merged.full_name_ps,
    merged.doc_type_en,
    merged.doc_type_fa,
    merged.doc_type_ps,
    merged.date_hijri,
    merged.date_gregorian,
    merged.place_en,
    merged.place_fa,
    merged.place_ps,
    merged.serial,
    merged.status,
    now,
    normalizeDocumentId(id)
  );

  writeAudit({ user: username, action: 'update', documentId: normalizeDocumentId(id) });
  return toAdminDocument(findById(id));
}

export function revokeDocument(id, username) {
  const existing = findById(id);
  if (!existing) {
    const err = new Error('Document not found');
    err.code = 'NOT_FOUND';
    throw err;
  }
  if (existing.status === 'revoked') {
    return toAdminDocument(existing);
  }
  return updateDocument(id, { status: 'revoked' }, username);
}

export function deleteDocument(id, username) {
  const db = getDb();
  const existing = findById(id);
  if (!existing) {
    const err = new Error('Document not found');
    err.code = 'NOT_FOUND';
    throw err;
  }
  db.prepare('DELETE FROM documents WHERE id = ?').run(normalizeDocumentId(id));
  writeAudit({ user: username, action: 'delete', documentId: normalizeDocumentId(id) });
  return true;
}
