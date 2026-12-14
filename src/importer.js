'use strict';
// CSV import and export for documents. Validation reuses the same rules as the admin form.
// Good rows are written in one transaction; bad rows are skipped and reported.
const { parse } = require('csv-parse/sync');
const { db, documents, FORM_COLUMNS } = require('./db');
const { validateDocument } = require('./validate');

const COLUMNS = [
  'id', 'serial',
  'full_name_en', 'full_name_fa', 'full_name_ps',
  'doc_type_en', 'doc_type_fa', 'doc_type_ps',
  'place_en', 'place_fa', 'place_ps',
  'date_hijri', 'date_g', 'status',
];
const MAX_ROWS = 5000;

class ImportFormatError extends Error {}

/** Parses CSV text. Throws ImportFormatError if the file shape is wrong. */
function parseCsv(text) {
  let records;
  try {
    records = parse(text, { columns: true, bom: true, skip_empty_lines: true, trim: true, relax_column_count: true });
  } catch (e) {
    throw new ImportFormatError('The file is not valid CSV.');
  }
  if (!records.length) throw new ImportFormatError('The file has no data rows.');
  if (records.length > MAX_ROWS) throw new ImportFormatError(`The file has more than ${MAX_ROWS} rows. Split it and import in parts.`);
  const headers = Object.keys(records[0]);
  const missing = COLUMNS.filter((c) => !headers.includes(c));
  if (missing.length) throw new ImportFormatError('Missing columns: ' + missing.join(', ') + '.');
  return records;
}

/**
 * Validates and applies rows. Returns { added, updated, skipped: [{ line, id, reason }] }.
 * Line numbers match the spreadsheet (header is line 1).
 */
function importRows(rows) {
  const summary = { added: 0, updated: 0, skipped: [] };
  const seen = new Set();
  const plan = [];

  rows.forEach((row, i) => {
    const line = i + 2;
    const id = String(row.id || '').trim();
    if (seen.has(id)) {
      summary.skipped.push({ line, id, reason: 'Duplicate id earlier in this file.' });
      return;
    }
    const { errors, values } = validateDocument(row, { isNew: true });
    if (Object.keys(errors).length) {
      summary.skipped.push({ line, id, reason: Object.values(errors).join(' ') });
      return;
    }
    seen.add(id);
    plan.push({ id, values, exists: !!documents.get(id) });
  });

  // One transaction: either every planned change lands, or none does.
  db.exec('BEGIN IMMEDIATE');
  try {
    for (const p of plan) {
      if (p.exists) {
        const { id: _id, ...changes } = p.values; // the key is not changed on update
        documents.update(p.id, changes);
        summary.updated++;
      } else {
        documents.create({ id: p.id, ...p.values });
        summary.added++;
      }
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  return summary;
}

function csvCell(value) {
  let s = value == null ? '' : String(value);
  // Stop spreadsheet apps from running a cell as a formula.
  if (/^[=+\-@]/.test(s)) s = "'" + s;
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

function toCsv(rows) {
  const lines = [COLUMNS.join(',')];
  for (const r of rows) lines.push(COLUMNS.map((c) => csvCell(r[c])).join(','));
  return lines.join('\r\n') + '\r\n';
}

function exportCsv() {
  return toCsv(documents.list(''));
}

const TEMPLATE_ROW = {
  id: '1405/000001', serial: 'MOFA000001',
  full_name_en: 'Sample Person', full_name_fa: 'نمونه شخص', full_name_ps: 'نمونه شخص',
  doc_type_en: 'Document Attestation', doc_type_fa: 'تصدیق سند', doc_type_ps: 'د سند تصدیق',
  place_en: 'Directorate of Consular Affairs', place_fa: 'ریاست امور قونسلی', place_ps: 'د قونسلي چارو ریاست',
  date_hijri: '1405/09/01', date_g: '22 NOV 2026', status: 'valid',
};

function templateCsv() {
  return toCsv([TEMPLATE_ROW]);
}

module.exports = { COLUMNS, MAX_ROWS, ImportFormatError, parseCsv, importRows, exportCsv, templateCsv };
