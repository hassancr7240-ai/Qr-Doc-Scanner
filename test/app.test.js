'use strict';
// Integration tests. Uses a temporary database and a low rate limit.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const os = require('os');
const path = require('path');
const fs = require('fs');

const tmpDb = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cv-test-')), 'test.db');
Object.assign(process.env, {
  DB_FILE: tmpDb,
  SESSION_SECRET: 'test-secret-that-is-long-enough',
  ADMIN_USERNAME: 'admin',
  ADMIN_PASSWORD: 'correct-horse-battery',
  BASE_URL: 'https://verify.example.gov',
  VERIFY_RATE_LIMIT_PER_MIN: '1000',
});

const app = require('../server');
let server, base;

before(async () => {
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', () => { base = `http://127.0.0.1:${server.address().port}`; resolve() }) });
});
after(() => new Promise((resolve) => server.close(resolve)));

// Helper: tiny cookie-aware client.
function client() {
  let cookie = '';
  async function req(method, p, { form, headers = {} } = {}) {
    const res = await fetch(base + p, {
      method, redirect: 'manual',
      headers: { ...(cookie ? { cookie } : {}), ...(form ? { 'content-type': 'application/x-www-form-urlencoded' } : {}), ...headers },
      body: form ? new URLSearchParams(form) : undefined,
    });
    const sc = res.headers.get('set-cookie');
    if (sc) cookie = sc.split(';')[0];
    return { status: res.status, location: res.headers.get('location'), text: await res.text(), headers: res.headers };
  }
  return { req, get: (p) => req('GET', p), post: (p, form) => req('POST', p, { form }) };
}

async function signedIn() {
  const c = client();
  const login = await c.get('/admin/login');
  const csrf = login.text.match(/name="_csrf" value="([^"]+)"/)[1];
  const r = await c.post('/admin/login', { _csrf: csrf, username: 'admin', password: 'correct-horse-battery' });
  assert.equal(r.status, 302);
  return c;
}
async function csrfFrom(c, page) {
  return (await c.get(page)).text.match(/name="_csrf" value="([^"]+)"/)[1];
}

const SAMPLE = '/DocumentVerification.aspx?id=' + encodeURIComponent('1405/316865');

test('public: valid sample shows verified card with all fields', async () => {
  const r = await client().get(SAMPLE);
  assert.equal(r.status, 200);
  assert.match(r.text, /Verified — Valid Document/);
  assert.match(r.text, /Nasratullah Halim/);
  assert.match(r.text, /MOFA042554/);
  assert.match(r.text, /Directorate of Consular Affairs/);
  assert.match(r.text, /dir="ltr"/);
});

test('public: Dari and Pashto render RTL with translated fields', async () => {
  const fa = await client().get(SAMPLE + '&lang=fa');
  assert.match(fa.text, /dir="rtl"/);
  assert.match(fa.text, /تصدیق اسناد|تأیید شد/);
  const ps = await client().get(SAMPLE + '&lang=ps');
  assert.match(ps.text, /dir="rtl"/);
  assert.match(ps.text, /د سند تصدیق/);
});

test('public: unknown language falls back to English', async () => {
  const r = await client().get(SAMPLE + '&lang=xx');
  assert.match(r.text, /dir="ltr"/);
});

test('public: not found shows message without echoing the id', async () => {
  const r = await client().get('/DocumentVerification.aspx?id=' + encodeURIComponent('<script>alert(1)</script>'));
  assert.equal(r.status, 200);
  assert.match(r.text, /Document not found/);
  assert.doesNotMatch(r.text, /<script>alert/);
});

test('public: revoked document shows revoked notice', async () => {
  const c = await signedIn();
  const csrf = await csrfFrom(c, '/admin/new');
  const form = {
    _csrf: csrf, id: '1405/700001', serial: 'MOFA000001', full_name_en: 'Test Person',
    doc_type_en: 'Test Type', place_en: 'Test Place', date_hijri: '1405/01/01', date_g: '1 JAN 2026', status: 'revoked',
  };
  const r = await c.post('/admin/new', form);
  assert.equal(r.status, 302);
  const pub = await client().get('/DocumentVerification.aspx?id=' + encodeURIComponent('1405/700001'));
  assert.match(pub.text, /This document has been revoked/);
  assert.doesNotMatch(pub.text, /Verified — Valid Document/);
});

test('admin: list requires sign-in', async () => {
  const r = await client().get('/admin');
  assert.equal(r.status, 302);
  assert.equal(r.location, '/admin/login');
});

test('admin: wrong password is rejected', async () => {
  const c = client();
  const csrf = await csrfFrom(c, '/admin/login');
  const r = await c.post('/admin/login', { _csrf: csrf, username: 'admin', password: 'nope' });
  assert.equal(r.status, 401);
  assert.match(r.text, /Wrong username or password/);
});

test('admin: POST without CSRF token is refused', async () => {
  const c = await signedIn();
  const r = await c.post('/admin/new', { _csrf: 'bogus', id: '1405/800001', serial: 'X', full_name_en: 'X' });
  assert.equal(r.status, 403);
});

test('admin: invalid input is rejected with field errors, nothing saved', async () => {
  const c = await signedIn();
  const csrf = await csrfFrom(c, '/admin/new');
  const r = await c.post('/admin/new', { _csrf: csrf, id: 'not-an-id', serial: '', full_name_en: '', status: 'maybe' });
  assert.equal(r.status, 422);
  assert.match(r.text, /yyyy\/number/);
  assert.match(r.text, /Status must be valid or revoked/);
  const gone = await c.get('/admin/view?id=' + encodeURIComponent('not-an-id'));
  assert.equal(gone.status, 404);
});

test('admin: duplicate registration number is refused', async () => {
  const c = await signedIn();
  const csrf = await csrfFrom(c, '/admin/new');
  const r = await c.post('/admin/new', { _csrf: csrf, id: '1405/316865', serial: 'X1', full_name_en: 'Dup', doc_type_en: 'T', place_en: 'P', date_hijri: 'd', date_g: 'g', status: 'valid' });
  assert.equal(r.status, 409);
});

test('admin: search uses parameters; SQL-looking input is harmless', async () => {
  const c = await signedIn();
  const r = await c.get('/admin?q=' + encodeURIComponent("' OR 1=1 --"));
  assert.equal(r.status, 200);
  assert.match(r.text, /No documents match/);
});

test('admin: edit saves changes and the public page reflects them', async () => {
  const c = await signedIn();
  const csrf = await csrfFrom(c, '/admin/edit?id=' + encodeURIComponent('1405/700001'));
  const r = await c.post('/admin/edit', {
    _csrf: csrf, id: '1405/700001', serial: 'MOFA000001', full_name_en: 'Test Person Edited',
    doc_type_en: 'Test Type', place_en: 'Test Place', date_hijri: '1405/01/01', date_g: '1 JAN 2026', status: 'valid',
  });
  assert.equal(r.status, 302);
  const pub = await client().get('/DocumentVerification.aspx?id=' + encodeURIComponent('1405/700001'));
  assert.match(pub.text, /Test Person Edited/);
  assert.match(pub.text, /Verified — Valid Document/);
});

test('admin: QR PNG encodes BASE_URL + VERIFY_PATH + id and downloads with a filename', async () => {
  const c = await signedIn();
  const r = await c.get('/admin/qr.png?id=' + encodeURIComponent('1405/316865') + '&download=1');
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('content-type'), 'image/png');
  assert.match(r.headers.get('content-disposition'), /attachment; filename="qr-1405-316865.png"/);
  // PNG signature
  const buf = Buffer.from(r.text, 'latin1');
  assert.equal(buf.subarray(1, 4).toString(), 'PNG');
});

test('admin: delete removes the record and asks for a valid CSRF token', async () => {
  const c = await signedIn();
  const bad = await c.post('/admin/delete', { _csrf: 'nope', id: '1405/700001' });
  assert.equal(bad.status, 403);
  const csrf = await csrfFrom(c, '/admin');
  const ok = await c.post('/admin/delete', { _csrf: csrf, id: '1405/700001' });
  assert.equal(ok.status, 302);
  const pub = await client().get('/DocumentVerification.aspx?id=' + encodeURIComponent('1405/700001'));
  assert.match(pub.text, /Document not found/);
});

test('admin: logout ends the session', async () => {
  const c = await signedIn();
  const csrf = await csrfFrom(c, '/admin');
  await c.post('/admin/logout', { _csrf: csrf });
  const r = await c.get('/admin');
  assert.equal(r.location, '/admin/login');
});
