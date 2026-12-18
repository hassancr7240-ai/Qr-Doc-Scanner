import { Router } from 'express';
import { requireAdmin } from '../middleware/auth.js';
import {
  listDocuments,
  createDocument,
  updateDocument,
  revokeDocument,
  deleteDocument,
  findById,
  toAdminDocument,
} from '../services/documents.js';
import { generateQrPng } from '../services/qr.js';
import { importRows, parseUpload } from '../services/import.js';
import { listAudit } from '../services/audit.js';
import {
  validateDocumentInput,
  parsePagination,
  isValidDocumentId,
  normalizeDocumentId,
} from '../utils/validation.js';

const router = Router();
router.use(requireAdmin);

function handleServiceError(err, res) {
  if (err.code === 'DUPLICATE') {
    return res.status(409).json({ error: err.message });
  }
  if (err.code === 'NOT_FOUND') {
    return res.status(404).json({ error: err.message });
  }
  if (err.code === 'INVALID_ID') {
    return res.status(400).json({ error: err.message });
  }
  return res.status(500).json({ error: 'Request failed' });
}

/** GET /admin/api/documents?q=&status=&page=&limit= */
router.get('/documents', (req, res) => {
  try {
    const { page, limit, offset } = parsePagination(req.query);
    const result = listDocuments({
      q: req.query.q ? String(req.query.q).trim() : '',
      status: req.query.status ? String(req.query.status) : '',
      page,
      limit,
      offset,
    });
    return res.json(result);
  } catch {
    return res.status(500).json({ error: 'Failed to list documents' });
  }
});

/** GET /admin/api/documents/:id */
router.get('/documents/:id', (req, res) => {
  try {
    const id = normalizeDocumentId(req.params.id);
    if (!isValidDocumentId(id)) {
      return res.status(400).json({ error: 'Malformed document id' });
    }
    const row = findById(id);
    if (!row) return res.status(404).json({ error: 'Document not found' });
    return res.json({ document: toAdminDocument(row) });
  } catch {
    return res.status(500).json({ error: 'Failed to fetch document' });
  }
});

/** POST /admin/api/documents */
router.post('/documents', (req, res) => {
  try {
    const validated = validateDocumentInput(req.body);
    if (!validated.ok) {
      return res.status(400).json({ error: 'Validation failed', details: validated.errors });
    }
    const doc = createDocument(validated.value, req.session.user.username);
    return res.status(201).json({ document: doc });
  } catch (err) {
    return handleServiceError(err, res);
  }
});

/** PUT /admin/api/documents/:id */
router.put('/documents/:id', (req, res) => {
  try {
    const id = normalizeDocumentId(req.params.id);
    if (!isValidDocumentId(id)) {
      return res.status(400).json({ error: 'Malformed document id' });
    }
    const validated = validateDocumentInput(
      { ...req.body, id },
      { partial: true }
    );
    if (!validated.ok) {
      return res.status(400).json({ error: 'Validation failed', details: validated.errors });
    }
    const doc = updateDocument(id, validated.value, req.session.user.username);
    return res.json({ document: doc });
  } catch (err) {
    return handleServiceError(err, res);
  }
});

/** POST /admin/api/documents/:id/revoke */
router.post('/documents/:id/revoke', (req, res) => {
  try {
    const id = normalizeDocumentId(req.params.id);
    if (!isValidDocumentId(id)) {
      return res.status(400).json({ error: 'Malformed document id' });
    }
    const doc = revokeDocument(id, req.session.user.username);
    return res.json({ document: doc });
  } catch (err) {
    return handleServiceError(err, res);
  }
});

/** DELETE /admin/api/documents/:id */
router.delete('/documents/:id', (req, res) => {
  try {
    const id = normalizeDocumentId(req.params.id);
    if (!isValidDocumentId(id)) {
      return res.status(400).json({ error: 'Malformed document id' });
    }
    deleteDocument(id, req.session.user.username);
    return res.json({ ok: true });
  } catch (err) {
    return handleServiceError(err, res);
  }
});

/** GET /admin/api/documents/:id/qr.png */
router.get('/documents/:id/qr.png', async (req, res) => {
  try {
    const id = normalizeDocumentId(req.params.id);
    if (!isValidDocumentId(id)) {
      return res.status(400).json({ error: 'Malformed document id' });
    }
    if (!findById(id)) {
      return res.status(404).json({ error: 'Document not found' });
    }
    const png = await generateQrPng(id);
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'private, max-age=300');
    return res.send(png);
  } catch (err) {
    return handleServiceError(err, res);
  }
});

/** POST /admin/api/import  (multipart field: file, optional upsert=true) */
router.post('/import', async (req, res) => {
  try {
    if (!req.file || !req.file.buffer) {
      return res.status(400).json({ error: 'Missing file upload (field name: file)' });
    }
    const upsert = String(req.query.upsert || req.body?.upsert || '') === 'true';
    const rows = await parseUpload(req.file.buffer, req.file.originalname || '');
    const result = importRows(rows, req.session.user.username, { upsert });
    return res.json(result);
  } catch {
    return res.status(500).json({ error: 'Import failed' });
  }
});

/** GET /admin/api/audit?document_id=&limit= */
router.get('/audit', (req, res) => {
  try {
    const limit = Math.min(200, Math.max(1, parseInt(req.query.limit, 10) || 50));
    const documentId = req.query.document_id
      ? normalizeDocumentId(req.query.document_id)
      : null;
    const entries = listAudit({ documentId, limit });
    return res.json({ entries });
  } catch {
    return res.status(500).json({ error: 'Failed to load audit log' });
  }
});

export default router;
