'use strict';
const express = require('express');
const { rateLimit } = require('express-rate-limit');
const config = require('../config');
const { documents, admins } = require('../db');
const { hashPassword, verifyPassword, requireAdmin, csrf, checkCsrf } = require('../auth');
const { validateDocument, ID_RE } = require('../validate');
const { qrPng, safeFileName } = require('../qr');
const JSZip = require('jszip');
const multer = require('multer');
const { ImportFormatError, parseCsv, importRows, exportCsv, templateCsv } = require('../importer');

const csvUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024, files: 1 } });

const router = express.Router();
const P = config.adminPrefix;

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (req, res) => res.status(429).render('admin/login', { error: 'Too many sign-in attempts. Try again in 15 minutes.', username: '' }),
});

// A throwaway hash so unknown usernames take the same time as known ones.
const DUMMY_HASH = hashPassword('not-a-real-password-' + Date.now());

router.use(P, csrf);

// The document named by an id field, or null if the id is missing, malformed or unknown.
function docFrom(source) {
  const id = String(source.id || '');
  return ID_RE.test(id) ? documents.get(id) : null;
}
const notFound = (res) => res.status(404).render('error', { title: 'Not found', message: 'No such document.', t: null, lang: 'en' });

// ---- Login / logout -------------------------------------------------------

router.get(P + '/login', (req, res) => {
  if (req.session.admin) return res.redirect(P);
  res.render('admin/login', { error: null, username: '' });
});

router.post(P + '/login', loginLimiter, checkCsrf, (req, res) => {
  const username = String(req.body.username || '').slice(0, 64);
  const password = String(req.body.password || '').slice(0, 256);
  const row = admins.find(username);
  const ok = verifyPassword(password, row ? row.password_hash : DUMMY_HASH) && !!row;
  if (!ok) return res.status(401).render('admin/login', { error: 'Wrong username or password.', username });
  req.session.regenerate((err) => {
    if (err) return res.status(500).render('error', { title: 'Error', message: 'Could not sign in. Please try again.', t: null, lang: 'en' });
    req.session.admin = row.username;
    res.redirect(P);
  });
});

router.post(P + '/logout', checkCsrf, (req, res) => {
  req.session.destroy(() => res.redirect(P + '/login'));
});

// Everything below requires a signed-in admin.
router.use(P, (req, res, next) => (req.path === '/login' ? next() : requireAdmin(req, res, next)));

// ---- List and search ------------------------------------------------------

router.get(P, (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 80);
  res.render('admin/list', { rows: documents.list(q), q, saved: req.query.saved || '', deleted: req.query.deleted || '' });
});

// ---- Create / edit --------------------------------------------------------

router.get(P + '/new', (req, res) => {
  res.render('admin/form', { mode: 'new', doc: {}, errors: {}, formError: null });
});

router.post(P + '/new', checkCsrf, (req, res) => {
  const { errors, values, id } = validateDocument(req.body, { isNew: true });
  if (Object.keys(errors).length) {
    return res.status(422).render('admin/form', { mode: 'new', doc: req.body, errors, formError: 'Please fix the highlighted fields.' });
  }
  if (documents.get(id)) {
    return res.status(409).render('admin/form', { mode: 'new', doc: req.body, errors: { id: 'A document with this id already exists.' }, formError: null });
  }
  documents.create({ id, ...values });
  res.redirect(P + '/view?id=' + encodeURIComponent(id) + '&saved=1');
});

router.get(P + '/edit', (req, res) => {
  const doc = docFrom(req.query);
  if (!doc) return notFound(res);
  res.render('admin/form', { mode: 'edit', doc, errors: {}, formError: null });
});

router.post(P + '/edit', checkCsrf, (req, res) => {
  const doc = docFrom(req.body);
  if (!doc) return notFound(res);
  const id = doc.id;
  const { errors, values } = validateDocument(req.body, { isNew: false });
  if (Object.keys(errors).length) {
    return res.status(422).render('admin/form', { mode: 'edit', doc: { ...req.body, id }, errors, formError: 'Please fix the highlighted fields.' });
  }
  documents.update(id, values);
  res.redirect(P + '/view?id=' + encodeURIComponent(id) + '&saved=1');
});

// ---- View, QR, print, delete ---------------------------------------------

router.get(P + '/view', (req, res) => {
  const doc = docFrom(req.query);
  if (!doc) return notFound(res);
  res.render('admin/view', { doc, saved: req.query.saved === '1', verifyUrl: config.verifyUrlFor(doc.id) });
});

router.get(P + '/print', (req, res) => {
  const doc = docFrom(req.query);
  if (!doc) return notFound(res);
  res.render('admin/print', { doc, verifyUrl: config.verifyUrlFor(doc.id) });
});

router.get(P + '/qr.png', async (req, res, next) => {
  try {
    const doc = docFrom(req.query);
    if (!doc) return res.status(404).type('text').send('Not found');
    const id = doc.id;
    const png = await qrPng(id);
    res.set('Content-Type', 'image/png');
    res.set('Cache-Control', 'no-store');
    if (req.query.download === '1') {
      res.set('Content-Disposition', `attachment; filename="qr-${id.replace('/', '-')}.png"`);
    }
    res.send(png);
  } catch (err) { next(err) }
});

router.post(P + '/delete', checkCsrf, (req, res) => {
  const id = String(req.body.id || '');
  if (ID_RE.test(id)) documents.remove(id);
  res.redirect(P + '?deleted=1');
});

// ---- Bulk import / export ------------------------------------------------

// Reads the uploaded file. Problems with the upload itself are shown on the import page.
function readUpload(req, res, next) {
  csvUpload.single('file')(req, res, (err) => {
    if (err) {
      return res.status(422).render('admin/import', { summary: null, error: 'The file could not be read. Upload a CSV file under 2 MB.' });
    }
    next();
  });
}

router.get(P + '/import', (req, res) => {
  res.render('admin/import', { summary: null, error: null });
});

router.post(P + '/import', readUpload, checkCsrf, (req, res) => {
  const file = req.file;
  if (!file || !/\.csv$/i.test(file.originalname || '')) {
    return res.status(422).render('admin/import', { summary: null, error: 'Choose a .csv file to upload.' });
  }
  try {
    const rows = parseCsv(file.buffer.toString('utf8'));
    const summary = importRows(rows);
    res.render('admin/import', { summary, error: null });
  } catch (err) {
    if (err instanceof ImportFormatError) {
      return res.status(422).render('admin/import', { summary: null, error: err.message });
    }
    throw err; // unexpected: generic error page, and the transaction was rolled back
  }
});

router.get(P + '/import/template.csv', (req, res) => {
  res.set('Content-Type', 'text/csv; charset=utf-8');
  res.set('Content-Disposition', 'attachment; filename="documents-template.csv"');
  res.send(templateCsv());
});

router.get(P + '/export.csv', (req, res) => {
  res.set('Content-Type', 'text/csv; charset=utf-8');
  res.set('Content-Disposition', 'attachment; filename="documents-export.csv"');
  res.set('Cache-Control', 'no-store');
  res.send(exportCsv());
});

// ---- Bulk QR codes -------------------------------------------------------

// One PNG per record, in a ZIP. Each file is named from the id: 1405/316865 -> 1405-316865.png
router.get(P + '/qr.zip', async (req, res, next) => {
  try {
    const zip = new JSZip();
    for (const doc of documents.list('')) {
      zip.file(safeFileName(doc.id) + '.png', await qrPng(doc.id));
    }
    const buf = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
    res.set('Content-Type', 'application/zip');
    res.set('Content-Disposition', 'attachment; filename="qr-codes.zip"');
    res.set('Cache-Control', 'no-store');
    res.send(buf);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
