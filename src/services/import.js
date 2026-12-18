import { validateDocumentInput } from '../utils/validation.js';
import { createDocument, findById, updateDocument } from './documents.js';
import { writeAudit } from './audit.js';

const COLUMN_MAP = {
  id: ['id', 'document_id', 'registration', 'year_registration'],
  full_name_en: ['full_name_en', 'name_en', 'fullname_en'],
  full_name_fa: ['full_name_fa', 'name_fa', 'fullname_fa'],
  full_name_ps: ['full_name_ps', 'name_ps', 'fullname_ps'],
  doc_type_en: ['doc_type_en', 'type_en', 'document_type_en'],
  doc_type_fa: ['doc_type_fa', 'type_fa', 'document_type_fa'],
  doc_type_ps: ['doc_type_ps', 'type_ps', 'document_type_ps'],
  date_hijri: ['date_hijri', 'hijri', 'hijri_date'],
  date_gregorian: ['date_gregorian', 'gregorian', 'gregorian_date'],
  place_en: ['place_en', 'issued_place_en', 'place'],
  place_fa: ['place_fa', 'issued_place_fa'],
  place_ps: ['place_ps', 'issued_place_ps'],
  serial: ['serial', 'serial_number'],
  status: ['status'],
};

function normalizeHeader(h) {
  return String(h || '').trim().toLowerCase().replace(/\s+/g, '_');
}

function mapHeaders(headers) {
  const mapping = {};
  const normalized = headers.map(normalizeHeader);
  for (const [field, aliases] of Object.entries(COLUMN_MAP)) {
    const idx = normalized.findIndex((h) => aliases.includes(h));
    if (idx >= 0) mapping[field] = idx;
  }
  return mapping;
}

function rowToObject(values, mapping) {
  const obj = {};
  for (const [field, idx] of Object.entries(mapping)) {
    const raw = values[idx];
    obj[field] = raw === null || raw === undefined ? '' : String(raw).trim();
  }
  if (!obj.status) obj.status = 'valid';
  return obj;
}

export function importRows(rows, username, { upsert = false } = {}) {
  if (!rows || rows.length < 2) {
    return { created: 0, updated: 0, errors: [{ row: 0, message: 'File has no data rows' }] };
  }
  const mapping = mapHeaders(rows[0]);
  if (mapping.id === undefined) {
    return { created: 0, updated: 0, errors: [{ row: 0, message: 'Missing required column: id' }] };
  }
  let created = 0;
  let updated = 0;
  const errors = [];
  for (let i = 1; i < rows.length; i++) {
    const values = rows[i];
    if (!values || values.every((v) => v === null || v === undefined || String(v).trim() === '')) continue;
    const validated = validateDocumentInput(rowToObject(values, mapping));
    if (!validated.ok) {
      errors.push({ row: i + 1, message: validated.errors.join('; ') });
      continue;
    }
    try {
      const existing = findById(validated.value.id);
      if (existing) {
        if (upsert) {
          updateDocument(validated.value.id, validated.value, username);
          updated += 1;
        } else {
          errors.push({ row: i + 1, message: 'Duplicate id: ' + validated.value.id });
        }
      } else {
        createDocument(validated.value, username);
        created += 1;
      }
    } catch (err) {
      errors.push({ row: i + 1, message: err.message || 'Import failed' });
    }
  }
  writeAudit({ user: username, action: 'import created=' + created + ' updated=' + updated + ' errors=' + errors.length, documentId: null });
  return { created, updated, errors };
}

export async function parseUpload(buffer, filename = '') {
  const text = Buffer.isBuffer(buffer) ? buffer.toString('utf8') : String(buffer || '');
  if (text.startsWith('PK') || String(filename).toLowerCase().endsWith('.xlsx')) {
    throw new Error('XLSX not supported in this build — upload CSV');
  }
  const lines = text.split(/\r?\n/).filter((l) => l.length > 0);
  return lines.map(parseCsvLine);
}

function parseCsvLine(line) {
  const result = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') { current += '"'; i += 1; }
        else inQuotes = false;
      } else current += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === ',') { result.push(current.trim()); current = ''; }
    else current += ch;
  }
  result.push(current.trim());
  return result;
}
