import { Router } from 'express';
import { requireAdmin } from '../middleware/auth.js';
import { getDb } from '../db.js';
import { verifyPassword } from '../utils/password.js';
import { listDocuments, findById, toAdminDocument } from '../services/documents.js';
import { parsePagination } from '../utils/validation.js';
import { writeAudit } from '../services/audit.js';

const router = Router();

router.get('/login', (req, res) => {
  if (req.session?.user) return res.redirect('/admin');
  res.render('admin/login', { error: null, csrfToken: req.csrfToken?.() });
});

router.post('/login', async (req, res) => {
  try {
    const username = String(req.body.username || '').trim();
    const password = String(req.body.password || '');
    const db = getDb();
    const user = db
      .prepare('SELECT * FROM admin_users WHERE username = ?')
      .get(username);

    if (!user || !(await verifyPassword(password, user.password_hash))) {
      return res.status(401).render('admin/login', {
        error: 'Invalid username or password',
        csrfToken: req.csrfToken?.(),
      });
    }

    req.session.user = { id: user.id, username: user.username };
    writeAudit({ user: user.username, action: 'login' });
    return res.redirect('/admin');
  } catch {
    return res.status(500).render('admin/login', {
      error: 'Login failed',
      csrfToken: req.csrfToken?.(),
    });
  }
});

router.post('/logout', requireAdmin, (req, res) => {
  const username = req.session?.user?.username;
  req.session.destroy(() => {
    if (username) writeAudit({ user: username, action: 'logout' });
    res.redirect('/admin/login');
  });
});

router.get('/', requireAdmin, (req, res) => {
  const db = getDb();
  const total = db.prepare('SELECT COUNT(*) AS c FROM documents').get().c;
  const valid = db
    .prepare("SELECT COUNT(*) AS c FROM documents WHERE status = 'valid'")
    .get().c;
  const revoked = db
    .prepare("SELECT COUNT(*) AS c FROM documents WHERE status = 'revoked'")
    .get().c;
  res.render('admin/dashboard', {
    total,
    valid,
    revoked,
    csrfToken: req.csrfToken?.(),
  });
});

router.get('/documents', requireAdmin, (req, res) => {
  const { page, limit, offset } = parsePagination(req.query);
  const result = listDocuments({
    q: req.query.q ? String(req.query.q).trim() : '',
    status: req.query.status ? String(req.query.status) : '',
    page,
    limit,
    offset,
  });
  res.render('admin/documents', {
    ...result,
    q: req.query.q || '',
    status: req.query.status || '',
    csrfToken: req.csrfToken?.(),
  });
});

router.get('/documents/new', requireAdmin, (req, res) => {
  res.render('admin/document-form', {
    mode: 'create',
    document: null,
    error: null,
    csrfToken: req.csrfToken?.(),
  });
});

router.get('/documents/:id/edit', requireAdmin, (req, res) => {
  const doc = findById(req.params.id);
  if (!doc) return res.status(404).render('admin/error', { message: 'Document not found' });
  res.render('admin/document-form', {
    mode: 'edit',
    document: toAdminDocument(doc),
    error: null,
    csrfToken: req.csrfToken?.(),
  });
});

router.get('/import', requireAdmin, (req, res) => {
  res.render('admin/import', {
    result: null,
    error: null,
    csrfToken: req.csrfToken?.(),
  });
});

export default router;
