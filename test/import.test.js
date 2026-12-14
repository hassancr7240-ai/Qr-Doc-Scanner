'use strict';
// CSV import: good rows, bad rows, updates, duplicates, rollback, and the upload route.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const os = require('os');
const path = require('path');
const fs = require('fs');

const tmpDb = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cv-import-')), 'import.db');
Object.assign(process.env, {
  DB_FILE: tmpDb,
  SESSION_SECRET: 'import-test-secret-long-enough',
  ADMIN_USERNAME: 'admin',
  ADMIN_PASSWORD: 'import-test-password',
  BASE_URL: 'https://verify.example.gov',
  VERIFY_RATE_LIMIT_PER_MIN: '1000',
});

const app = require('../server');
const { documents } = require('../src/db');
const { COLUMNS, parseCsv, importRows, exportCsv, templateCsv, ImportFormatError } = require('../src/importer');

let server, base;
before(() => new Promise((resolve) => {
  server = app.listen(0, '127.0.0.1', () => {
    base = `http://127.0.0.1:${server.address().port}`;
    resolve();
  });
}));
after(() => new Promise((resolve) => server.close(resolve)));

// A complete, valid row. Tests override single fields.
function goodRow(overrides = {}) {
  return {
    id: '1405/700101', serial: 'MOFA700101',
    full_name_en: 'Good Row', full_name_fa: 'ردیف خوب', full_name_ps: 'ښه ریکارډ',
    doc_type_en: 'Document Attestation', doc_type_fa: 'تصدیق سند', doc_type_ps: 'د سند تصدیق',
    place_en: 'Central Office', place_fa: 'دفتر مرکزی', place_ps: 'مرکزي دفتر',
    date_hijri: '1405/01/01', date_g: '1 JAN 2026', status: 'valid',
    ...overrides,
  };
}

// Builds CSV text with the given header order. Values are quoted so commas are safe.
function csvText(rows) {
  const esc = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
  return [COLUMNS.join(','), ...rows.map((r) => COLUMNS.map((c) => esc(r[c])).join(','))].join('\r\n') + '\r\n';
}

// ---- parsing -----------------------------------------------------------------

test('parse: a byte-order mark at the start of the file is accepted', () => {
  const text = '﻿' + csvText([goodRow()]);
  const rows = parseCsv(text);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, '1405/700101');
});

test('parse: a missing column is rejected with the column name', () => {
  const text = 'id,serial\r\n1405/700102,X\r\n';
  assert.throws(() => parseCsv(text), (err) => {
    assert.ok(err instanceof ImportFormatError);
    assert.match(err.message, /Missing columns:.*full_name_en/);
    return true;
  });
});

test('parse: a file with no data rows is rejected', () => {
  assert.throws(() => parseCsv(csvText([])), ImportFormatError);
});

test('parse: the downloadable template is itself a valid import', () => {
  const rows = parseCsv(templateCsv());
  assert.equal(rows.length, 1);
  const summary = importRows(rows);
  assert.equal(summary.skipped.length, 0);
  assert.equal(summary.added + summary.updated, 1);
});

// ---- importing rows ----------------------------------------------------------

test('import: good rows are added, bad rows skipped with reasons, duplicates skipped', () => {
  const text = csvText([
    goodRow({ id: '1405/700201' }),           // line 2: good, added
    goodRow({ id: 'not-an-id' }),              // line 3: bad id
    goodRow({ id: '1405/700202', status: 'maybe' }), // line 4: bad status
    goodRow({ id: '1405/700203', full_name_en: '' }), // line 5: English name missing
    goodRow({ id: '1405/700201' }),           // line 6: duplicate of line 2 in this file
  ]);
  const summary = importRows(parseCsv(text));

  assert.equal(summary.added, 1);
  assert.equal(summary.updated, 0);
  assert.deepEqual(summary.skipped.map((s) => s.line), [3, 4, 5, 6]);

  const byLine = Object.fromEntries(summary.skipped.map((s) => [s.line, s]));
  assert.match(byLine[3].reason, /yyyy\/number/);
  assert.match(byLine[4].reason, /valid or revoked/);
  assert.match(byLine[5].reason, /English\) is required/);
  assert.match(byLine[6].reason, /Duplicate id/);

  assert.ok(documents.get('1405/700201'), 'good row was saved');
  assert.equal(documents.get('not-an-id'), null, 'bad row was not saved');
  assert.equal(documents.get('1405/700203'), null, 'row with a missing name was not saved');
});

test('import: an existing id is updated, not duplicated', () => {
  const previous = documents.get('1405/700201');
  const summary = importRows(parseCsv(csvText([goodRow({ id: '1405/700201', full_name_en: 'Renamed Row', status: 'revoked' })])));

  assert.equal(summary.updated, 1);
  assert.equal(summary.added, 0);
  assert.equal(summary.skipped.length, 0);

  const after = documents.get('1405/700201');
  assert.equal(after.full_name_en, 'Renamed Row');
  assert.equal(after.status, 'revoked');
  assert.equal(after.created_at, previous.created_at, 'created_at is kept on update');
});

test('import: a database error part-way through rolls back every change in the file', () => {
  const rows = parseCsv(csvText([
    goodRow({ id: '1405/700301' }),
    goodRow({ id: '1405/700302' }),
    goodRow({ id: '1405/700303' }),
  ]));
  const realCreate = documents.create;
  let calls = 0;
  documents.create = (d) => {
    calls += 1;
    if (calls === 2) throw new Error('simulated write failure');
    return realCreate(d);
  };
  try {
    assert.throws(() => importRows(rows), /simulated write failure/);
  } finally {
    documents.create = realCreate;
  }
  assert.equal(documents.get('1405/700301'), null, 'first row must not stay after rollback');
  assert.equal(documents.get('1405/700302'), null);
  assert.equal(documents.get('1405/700303'), null);
});

// ---- export ------------------------------------------------------------------

test('export: header matches the import columns and cells that start with = are neutralised', () => {
  importRows(parseCsv(csvText([goodRow({ id: '1405/700401', full_name_en: '=HYPERLINK("x")' })])));
  const lines = exportCsv().trim().split('\r\n');
  assert.equal(lines[0], COLUMNS.join(','));
  const line = lines.find((l) => l.startsWith('1405/700401'));
  assert.ok(line, 'exported row present');
  assert.match(line, /'=HYPERLINK/, 'formula cell is prefixed with an apostrophe');
});

// ---- upload route ------------------------------------------------------------

async function signedIn() {
  const first = await fetch(base + '/admin/login');
  let cookie = first.headers.get('set-cookie').split(';')[0];
  const token = (await first.text()).match(/name="_csrf" value="([^"]+)"/)[1];
  const login = await fetch(base + '/admin/login', {
    method: 'POST',
    body: new URLSearchParams({ _csrf: token, username: 'admin', password: 'import-test-password' }),
    headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' },
    redirect: 'manual',
  });
  cookie = (login.headers.get('set-cookie') || cookie).split(';')[0];
  return cookie;
}

async function csrfFor(cookie, page) {
  const r = await fetch(base + page, { headers: { cookie } });
  return (await r.text()).match(/name="_csrf" value="([^"]+)"/)[1];
}

function uploadForm(csrf, text, filename = 'records.csv') {
  const fd = new FormData();
  fd.append('_csrf', csrf);
  fd.append('file', new Blob([text], { type: 'text/csv' }), filename);
  return fd;
}

test('route: uploading a CSV shows the summary with added, updated and skipped counts', async () => {
  const cookie = await signedIn();
  const csrf = await csrfFor(cookie, '/admin/import');
  const text = csvText([goodRow({ id: '1405/700501' }), goodRow({ id: 'bad-id' })]);
  const res = await fetch(base + '/admin/import', { method: 'POST', body: uploadForm(csrf, text), headers: { cookie } });
  const html = await res.text();
  assert.equal(res.status, 200);
  assert.match(html, /Added<\/dt><dd>1</);
  assert.match(html, /Skipped<\/dt><dd>1</);
  assert.match(html, /yyyy\/number/);
  assert.ok(documents.get('1405/700501'));
});

test('route: a file that is not .csv is refused', async () => {
  const cookie = await signedIn();
  const csrf = await csrfFor(cookie, '/admin/import');
  const res = await fetch(base + '/admin/import', { method: 'POST', body: uploadForm(csrf, csvText([goodRow()]), 'records.txt'), headers: { cookie } });
  assert.equal(res.status, 422);
  assert.match(await res.text(), /Choose a \.csv file/);
});

test('route: an import without a valid CSRF token is refused and changes nothing', async () => {
  const cookie = await signedIn();
  const res = await fetch(base + '/admin/import', { method: 'POST', body: uploadForm('bogus', csvText([goodRow({ id: '1405/700601' })])), headers: { cookie } });
  assert.equal(res.status, 403);
  assert.equal(documents.get('1405/700601'), null);
});

test('route: the import page requires sign-in', async () => {
  const res = await fetch(base + '/admin/import', { redirect: 'manual' });
  assert.equal(res.status, 302);
  assert.equal(res.headers.get('location'), '/admin/login');
});

test('route: the template download has the import header row', async () => {
  const cookie = await signedIn();
  const res = await fetch(base + '/admin/import/template.csv', { headers: { cookie } });
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-disposition'), /documents-template\.csv/);
  assert.equal((await res.text()).split('\r\n')[0], COLUMNS.join(','));
});

test('route: bulk QR ZIP has one PNG per record, named from the id', async () => {
  const cookie = await signedIn();
  const res = await fetch(base + '/admin/qr.zip', { headers: { cookie } });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'application/zip');
  const JSZip = require('jszip');
  const zip = await JSZip.loadAsync(Buffer.from(await res.arrayBuffer()));
  const names = Object.keys(zip.files);
  assert.ok(names.includes('1405-316865.png'), 'seeded record present, id sanitised');
  assert.ok(names.every((n) => /^[A-Za-z0-9-]+\.png$/.test(n)), 'file names contain only safe characters');
});
