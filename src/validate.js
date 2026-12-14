'use strict';
// Server-side validation for documents. Returns { errors, values }.
// `values` contains ONLY whitelisted column names, so it is safe to use as
// the column list for INSERT/UPDATE.

const LANGS = ['en', 'fa', 'ps'];
const ID_RE = /^\d{4}\/\d{4,15}$/;
const MAX = { id: 25, serial: 40, name: 120, type: 120, place: 160, date: 30 };

// Dari and Pashto fields are optional in the form; they fall back to English.
const FIELDS = [
  { key: 'full_name', label: 'Full name', max: MAX.name, required: ['en'] },
  { key: 'doc_type', label: 'Document type', max: MAX.type, required: ['en'] },
  { key: 'place', label: 'Place of attestation', max: MAX.place, required: ['en'] },
];

const clean = (v) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, '').trim();

function validateDocument(input, { isNew }) {
  const errors = {};
  const values = {};
  const get = (k) => clean(input[k]);

  const id = get('id');
  if (isNew) {
    if (!ID_RE.test(id) || id.length > MAX.id) errors.id = 'Use the form yyyy/number, for example 1405/316865.';
    else values.id = id;
  }

  const serial = get('serial');
  if (!serial || serial.length > MAX.serial) errors.serial = `Serial is required (max ${MAX.serial} characters).`;
  else values.serial = serial;

  for (const f of FIELDS) {
    for (const lang of LANGS) {
      const col = `${f.key}_${lang}`;
      let v = get(col);
      if (!v && f.required.includes(lang)) {
        errors[col] = `${f.label} (English) is required.`;
        continue;
      }
      if (!v) v = get(`${f.key}_en`); // fall back to English
      if (v.length > f.max) { errors[col] = `${f.label} is too long.`; continue; }
      values[col] = v;
    }
  }

  const dateH = get('date_hijri');
  const dateG = get('date_g');
  if (!dateH || dateH.length > MAX.date) errors.date_hijri = 'Hijri date is required.';
  else values.date_hijri = dateH;
  if (!dateG || dateG.length > MAX.date) errors.date_g = 'Gregorian date is required.';
  else values.date_g = dateG;

  const status = get('status');
  if (status !== 'valid' && status !== 'revoked') errors.status = 'Status must be valid or revoked.';
  else values.status = status;

  return { errors, values, id };
}

module.exports = { validateDocument, ID_RE, LANGS };
