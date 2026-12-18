/** Document id: 4 year digits, slash, 13–15 registration digits */
export const DOCUMENT_ID_PATTERN = /^[0-9]{4}\/[0-9]{13,15}$/;

export function isValidDocumentId(id) {
  return typeof id === 'string' && DOCUMENT_ID_PATTERN.test(id.trim());
}

export function normalizeDocumentId(id) {
  return String(id || '').trim();
}

const STATUS_VALUES = new Set(['valid', 'revoked']);

export function isValidStatus(status) {
  return STATUS_VALUES.has(status);
}

/**
 * Validate document payload for create/update.
 * Returns { ok: true, value } or { ok: false, errors: string[] }.
 */
export function validateDocumentInput(body, { partial = false } = {}) {
  const errors = [];
  const value = {};

  const requireString = (field, max = 255) => {
    if (body[field] === undefined || body[field] === null) {
      if (!partial) errors.push(`${field} is required`);
      return;
    }
    const s = String(body[field]).trim();
    if (!s && !partial) {
      errors.push(`${field} is required`);
      return;
    }
    if (s.length > max) {
      errors.push(`${field} must be at most ${max} characters`);
      return;
    }
    value[field] = s;
  };

  if (!partial || body.id !== undefined) {
    const id = normalizeDocumentId(body.id);
    if (!isValidDocumentId(id)) {
      errors.push('id must match yyyy/ followed by 13–15 digits (e.g. 1405/1234567890123)');
    } else {
      value.id = id;
    }
  }

  requireString('full_name_en', 200);
  requireString('full_name_fa', 200);
  requireString('full_name_ps', 200);
  requireString('doc_type_en', 120);
  requireString('doc_type_fa', 120);
  requireString('doc_type_ps', 120);
  requireString('date_hijri', 40);
  requireString('date_gregorian', 40);
  requireString('place_en', 200);
  requireString('place_fa', 200);
  requireString('place_ps', 200);
  requireString('serial', 80);

  if (body.status !== undefined) {
    if (!isValidStatus(body.status)) {
      errors.push('status must be "valid" or "revoked"');
    } else {
      value.status = body.status;
    }
  } else if (!partial) {
    value.status = 'valid';
  }

  return errors.length ? { ok: false, errors } : { ok: true, value };
}

export function parsePagination(query) {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 20));
  const offset = (page - 1) * limit;
  return { page, limit, offset };
}
