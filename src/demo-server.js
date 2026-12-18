/**
 * Zero-dependency demo server (Node 22+ only).
 * Uses node:http + node:sqlite so the app can run even when npm installs are incomplete.
 * Full Express app remains in server.js for production use after `npm install`.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { parse as parseUrl } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const PORT = Number(process.env.PORT || 3000);
const DB_FILE = path.resolve(root, process.env.DB_FILE || './data/verification.db');
const SESSION_SECRET = process.env.SESSION_SECRET || 'demo-secret';
const BRAND_NAME = process.env.BRAND_NAME || 'Consular Affairs Portal';
const BRAND_UNIT = process.env.BRAND_UNIT || 'Document Verification Unit';
const BASE_URL = (process.env.BASE_URL || `http://localhost:${PORT}`).replace(/\/$/, '');
const ADMIN_USER = process.env.ADMIN_USERNAME || 'admin';
const ADMIN_PASS = process.env.ADMIN_PASSWORD || 'ChangeMe123!';

fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });
const db = new DatabaseSync(DB_FILE);
db.exec(`
  CREATE TABLE IF NOT EXISTS documents (
    id TEXT PRIMARY KEY,
    full_name_en TEXT NOT NULL,
    full_name_fa TEXT NOT NULL,
    full_name_ps TEXT NOT NULL,
    doc_type_en TEXT NOT NULL,
    doc_type_fa TEXT NOT NULL,
    doc_type_ps TEXT NOT NULL,
    date_hijri TEXT NOT NULL,
    date_gregorian TEXT NOT NULL,
    place_en TEXT NOT NULL,
    place_fa TEXT NOT NULL,
    place_ps TEXT NOT NULL,
    serial TEXT NOT NULL,
    status TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    created_by TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS admin_users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS audit_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user TEXT NOT NULL,
    action TEXT NOT NULL,
    document_id TEXT,
    timestamp TEXT NOT NULL
  );
`);

function hashPass(plain) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(plain), salt, 32).toString('hex');
  return `${salt}:${hash}`;
}
function verifyPass(plain, stored) {
  const [salt, hash] = String(stored).split(':');
  if (!salt || !hash) return false;
  const check = crypto.scryptSync(String(plain), salt, 32).toString('hex');
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(check, 'hex'));
}

const adminCount = db.prepare('SELECT COUNT(*) AS c FROM admin_users').get().c;
if (adminCount === 0) {
  db.prepare('INSERT INTO admin_users (username, password_hash, created_at) VALUES (?, ?, ?)').run(
    ADMIN_USER,
    hashPass(ADMIN_PASS),
    new Date().toISOString()
  );
  console.log('Created admin:', ADMIN_USER);
}

const samples = [
  {
    id: '1405/1234567890123',
    full_name_en: 'Ahmad Khan',
    full_name_fa: 'احمد خان',
    full_name_ps: 'احمد خان',
    doc_type_en: 'Power of Attorney',
    doc_type_fa: 'وکالت نامه',
    doc_type_ps: 'وکالت لیک',
    date_hijri: '1405/01/15',
    date_gregorian: '2026-04-04',
    place_en: 'Kabul',
    place_fa: 'کابل',
    place_ps: 'کابل',
    serial: 'SN-1001',
    status: 'valid',
  },
  {
    id: '1405/9876543210987',
    full_name_en: 'Fatima Rahimi',
    full_name_fa: 'فاطمه رحیمی',
    full_name_ps: 'فاطمه رحيمي',
    doc_type_en: 'Birth Certificate Attestation',
    doc_type_fa: 'تصدیق سند تولد',
    doc_type_ps: 'د زیږون سند تصدیق',
    date_hijri: '1404/11/02',
    date_gregorian: '2026-01-22',
    place_en: 'Herat',
    place_fa: 'هرات',
    place_ps: 'هرات',
    serial: 'SN-2044',
    status: 'revoked',
  },
];
const ins = db.prepare(`INSERT OR IGNORE INTO documents (
  id, full_name_en, full_name_fa, full_name_ps, doc_type_en, doc_type_fa, doc_type_ps,
  date_hijri, date_gregorian, place_en, place_fa, place_ps, serial, status, created_at, updated_at, created_by
) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
const now = new Date().toISOString();
for (const d of samples) {
  ins.run(
    d.id, d.full_name_en, d.full_name_fa, d.full_name_ps, d.doc_type_en, d.doc_type_fa, d.doc_type_ps,
    d.date_hijri, d.date_gregorian, d.place_en, d.place_fa, d.place_ps, d.serial, d.status, now, now, 'seed'
  );
}

const ID_RE = /^[0-9]{4}\/[0-9]{13,15}$/;
const sessions = new Map();

function parseCookies(req) {
  const out = {};
  const raw = req.headers.cookie || '';
  for (const part of raw.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k) out[k] = decodeURIComponent(rest.join('=') || '');
  }
  return out;
}

function getSession(req) {
  const sid = parseCookies(req)['dv.sid'];
  if (!sid || !sessions.has(sid)) return null;
  return sessions.get(sid);
}

function setSession(res, data) {
  const sid = crypto.randomBytes(24).toString('hex');
  sessions.set(sid, data);
  res.setHeader(
    'Set-Cookie',
    `dv.sid=${sid}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${60 * 60 * 8}`
  );
  return sid;
}

function send(res, status, body, headers = {}) {
  const payload = typeof body === 'string' ? body : JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': typeof body === 'string' ? 'text/html; charset=utf-8' : 'application/json; charset=utf-8',
    ...headers,
  });
  res.end(payload);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function publicDoc(row, lang = 'en') {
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

function verifyPage({ lang = 'en', queryId = '', result = null }) {
  const dir = lang === 'en' ? 'ltr' : 'rtl';
  let resultHtml = '';
  if (result) {
    if (result.status === 'valid' || result.status === 'revoked') {
      const d = result.document;
      resultHtml = `
        <div class="card">
          <span class="pill ${d.status}">${d.status === 'valid' ? 'Valid / معتبر' : 'Revoked / باطل'}</span>
          <div class="row"><span>ID</span><strong dir="ltr">${escapeHtml(d.id)}</strong></div>
          <div class="row"><span>Name</span><strong>${escapeHtml(d.full_name)}</strong></div>
          <div class="row"><span>Type</span><strong>${escapeHtml(d.doc_type)}</strong></div>
          <div class="row"><span>Hijri</span><strong dir="ltr">${escapeHtml(d.date_hijri)}</strong></div>
          <div class="row"><span>Gregorian</span><strong dir="ltr">${escapeHtml(d.date_gregorian)}</strong></div>
          <div class="row"><span>Place</span><strong>${escapeHtml(d.place)}</strong></div>
          <div class="row"><span>Serial</span><strong dir="ltr">${escapeHtml(d.serial)}</strong></div>
          <p class="note">Compare these details with the original document.</p>
          <p><a href="/DocumentVerification.aspx">Check another</a></p>
        </div>`;
    } else if (result.status === 'not_found') {
      resultHtml = `<div class="card"><span class="pill warn">Not found</span><p>No document matches <code dir="ltr">${escapeHtml(queryId)}</code>. Ask the consular office to register it.</p><p><a href="/DocumentVerification.aspx">Try again</a></p></div>`;
    } else {
      resultHtml = `<div class="card"><span class="pill warn">Invalid id</span><p>Use yyyy/ + 13–15 digits. Example: 1405/1234567890123</p></div>`;
    }
  } else {
    resultHtml = `
      <div class="card">
        <p class="lead">Scan the QR code on your document, or enter year / registration number.</p>
        <form method="get" action="/DocumentVerification.aspx">
          <input type="hidden" name="lang" value="${escapeHtml(lang)}">
          <label>Year / registration number</label>
          <input name="id" dir="ltr" placeholder="yyyy/1234567890123" value="${escapeHtml(queryId)}" required pattern="[0-9]{4}/[0-9]{13,15}">
          <button type="submit">View verification result</button>
        </form>
      </div>`;
  }

  return `<!DOCTYPE html>
<html lang="${lang}" dir="${dir}">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Document verification</title>
<style>
:root{--navy:#2d2e80;--gold:#f9a01e;--bg:#f0f2f8;--text:#1f2937;--muted:#6b7280}
*{box-sizing:border-box}body{margin:0;font-family:system-ui,Segoe UI,Arial,sans-serif;background:var(--bg);color:var(--text)}
header{background:linear-gradient(110deg,#222361,var(--navy));color:#fff;border-top:4px solid var(--gold);padding:1.25rem 1.5rem;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:1rem}
header strong{display:block;font-size:1.25rem}header small{color:#ffcc80}
nav{background:#fff;padding:.75rem 1.5rem;border-bottom:1px solid #e5e7eb}
nav a{color:#6b7280;margin-right:1rem;text-decoration:none}
main{max-width:560px;margin:2rem auto;padding:0 1rem}
.card{background:#fff;border-radius:14px;padding:1.5rem;border:1px solid #e8eaf0;box-shadow:0 4px 20px #2d2e800a;position:relative}
.card:before{content:"";position:absolute;top:0;left:0;right:0;height:3px;background:var(--gold)}
.lead{color:var(--muted);margin-bottom:1rem}
label{display:block;color:var(--muted);font-size:.9rem;margin:.5rem 0 .3rem}
input{width:100%;padding:.7rem .85rem;border:1px solid #e5e7eb;border-radius:10px;font:inherit}
button{margin-top:1rem;width:100%;background:var(--navy);color:#fff;border:0;border-radius:10px;padding:.85rem;font:inherit;cursor:pointer}
.pill{display:inline-block;padding:.2rem .7rem;border-radius:999px;font-weight:700;font-size:.85rem;margin-bottom:1rem}
.pill.valid{background:#dcfce7;color:#15803d}.pill.revoked{background:#fee2e2;color:#b91c1c}.pill.warn{background:#fef3c7;color:#a16207}
.row{display:grid;grid-template-columns:120px 1fr;gap:.5rem;padding:.45rem 0;border-bottom:1px solid #f3f4f6}
.row span{color:var(--muted);font-size:.85rem}.note{color:var(--muted);margin-top:1rem;font-size:.9rem}
.langs button{background:transparent;border:0;color:#fff;padding:.35rem .8rem;border-radius:999px;cursor:pointer}
.langs button.active{background:#fff;color:var(--navy);font-weight:600}
footer{padding:1.5rem;color:var(--muted);font-size:.9rem;text-align:center}
</style>
</head>
<body>
<header>
  <div><strong>${escapeHtml(BRAND_NAME)}</strong><small>${escapeHtml(BRAND_UNIT)}</small></div>
  <div class="langs">
    <button class="${lang==='en'?'active':''}" onclick="location.search=location.search.replace(/lang=[^&]*/,'')+(location.search?'&':'?')+'lang=en'">English</button>
    <button class="${lang==='fa'?'active':''}" onclick="location.href=updateLang('fa')">دری</button>
    <button class="${lang==='ps'?'active':''}" onclick="location.href=updateLang('ps')">پښتو</button>
  </div>
</header>
<nav>
  <a href="/DocumentVerification.aspx">Document verification</a>
  <a href="/admin">Admin</a>
  <a href="/Document-verification.html">Static HTML</a>
</nav>
<main>
  <p style="color:var(--gold);margin:0 0 .4rem">Document verification</p>
  <h1 style="color:var(--navy);margin:0 0 1rem">Check your document</h1>
  ${resultHtml}
</main>
<footer>${escapeHtml(BRAND_UNIT)} · ${escapeHtml(BRAND_NAME)}</footer>
<script>
function updateLang(l){
  const u=new URL(location.href);u.searchParams.set('lang',l);return u.toString();
}
</script>
</body></html>`;
}

function adminPage(user, docs) {
  const rows = docs
    .map(
      (d) => `<tr>
      <td dir="ltr"><code>${escapeHtml(d.id)}</code></td>
      <td>${escapeHtml(d.full_name_en)}<br><span style="color:#6b7280">${escapeHtml(d.doc_type_en)}</span></td>
      <td><span class="pill ${d.status}">${d.status}</span></td>
      <td><a href="/admin/qr?id=${encodeURIComponent(d.id)}">QR</a></td>
    </tr>`
    )
    .join('');
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Admin</title>
<style>
body{font-family:system-ui,sans-serif;margin:0;background:#f4f5f9;color:#1f2937}
.top{background:#2d2e80;color:#fff;padding:1rem 1.25rem;display:flex;justify-content:space-between}
.wrap{max-width:1000px;margin:1.5rem auto;padding:0 1rem}
.card{background:#fff;border-radius:12px;padding:1.25rem;border:1px solid #e5e7eb}
table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:.6rem;border-bottom:1px solid #eee;vertical-align:top}
.pill{padding:.15rem .5rem;border-radius:999px;font-size:.75rem;font-weight:700}
.pill.valid{background:#dcfce7;color:#15803d}.pill.revoked{background:#fee2e2;color:#b91c1c}
input,select,button,textarea{font:inherit;padding:.5rem .7rem;border:1px solid #e5e7eb;border-radius:8px;margin:.25rem 0}
button{background:#2d2e80;color:#fff;border:0;cursor:pointer}
label{display:block;font-size:.85rem;color:#6b7280;margin-top:.5rem}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:.75rem}
@media(max-width:700px){.grid{grid-template-columns:1fr}}
</style></head><body>
<div class="top"><div><strong>${escapeHtml(BRAND_NAME)}</strong><div style="opacity:.8;font-size:.85rem">Admin · ${escapeHtml(user)}</div></div>
<form method="post" action="/admin/logout"><button type="submit">Logout</button></form></div>
<div class="wrap">
  <div class="card" style="margin-bottom:1rem">
    <h2 style="margin-top:0">Add document</h2>
    <form method="post" action="/admin/documents">
      <label>ID (yyyy/13–15 digits)</label>
      <input name="id" dir="ltr" required pattern="[0-9]{4}/[0-9]{13,15}" placeholder="1405/1111111111111">
      <div class="grid">
        <div><label>Name EN</label><input name="full_name_en" required></div>
        <div><label>Name FA</label><input name="full_name_fa" required dir="rtl"></div>
      </div>
      <label>Name PS</label><input name="full_name_ps" required dir="rtl">
      <div class="grid">
        <div><label>Type EN</label><input name="doc_type_en" required value="Attestation"></div>
        <div><label>Type FA</label><input name="doc_type_fa" required dir="rtl" value="تصدیق"></div>
      </div>
      <label>Type PS</label><input name="doc_type_ps" required dir="rtl" value="تصدیق">
      <div class="grid">
        <div><label>Date Hijri</label><input name="date_hijri" required placeholder="1405/01/01"></div>
        <div><label>Date Gregorian</label><input name="date_gregorian" required placeholder="2026-03-21"></div>
      </div>
      <div class="grid">
        <div><label>Place EN</label><input name="place_en" required value="Kabul"></div>
        <div><label>Place FA</label><input name="place_fa" required dir="rtl" value="کابل"></div>
      </div>
      <label>Place PS</label><input name="place_ps" required dir="rtl" value="کابل">
      <div class="grid">
        <div><label>Serial</label><input name="serial" required></div>
        <div><label>Status</label><select name="status"><option value="valid">valid</option><option value="revoked">revoked</option></select></div>
      </div>
      <button type="submit" style="margin-top:1rem">Create</button>
    </form>
  </div>
  <div class="card">
    <h2 style="margin-top:0">All documents</h2>
    <table>
      <thead><tr><th>ID</th><th>Name / Type</th><th>Status</th><th>QR</th></tr></thead>
      <tbody>${rows || '<tr><td colspan="4">No documents</td></tr>'}</tbody>
    </table>
  </div>
</div>
</body></html>`;
}

function loginPage(error = '') {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Admin login</title>
<style>
body{font-family:system-ui;background:#f4f5f9;display:grid;place-items:center;min-height:100vh;margin:0}
.card{background:#fff;padding:1.5rem;border-radius:12px;width:min(400px,92vw);border:1px solid #e5e7eb}
input,button{width:100%;padding:.65rem;margin:.35rem 0;font:inherit;border-radius:8px;border:1px solid #e5e7eb}
button{background:#2d2e80;color:#fff;border:0;cursor:pointer}
.err{background:#fef2f2;color:#b91c1c;padding:.6rem;border-radius:8px;margin-bottom:.75rem}
</style></head><body>
<div class="card">
  <h1>Admin login</h1>
  ${error ? `<div class="err">${escapeHtml(error)}</div>` : ''}
  <form method="post" action="/admin/login">
    <label>Username</label><input name="username" required value="admin">
    <label>Password</label><input name="password" type="password" required>
    <button type="submit">Sign in</button>
  </form>
  <p style="color:#6b7280;font-size:.85rem">Default from .env after first run.</p>
</div></body></html>`;
}

// Minimal QR (matrix as SVG) — no external package
function qrSvgForText(text) {
  // Simple fallback: show URL as styled card if qrcode lib unavailable; still useful for demo links
  const url = `${BASE_URL}/DocumentVerification.aspx?id=${encodeURIComponent(text)}`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="320" height="360" viewBox="0 0 320 360">
  <rect width="320" height="360" fill="#fff"/>
  <rect x="20" y="20" width="280" height="280" fill="none" stroke="#2d2e80" stroke-width="4"/>
  <text x="160" y="150" text-anchor="middle" font-family="monospace" font-size="12" fill="#2d2e80">QR TARGET</text>
  <text x="160" y="175" text-anchor="middle" font-family="monospace" font-size="10" fill="#111">${escapeHtml(text)}</text>
  <foreignObject x="30" y="200" width="260" height="80">
    <div xmlns="http://www.w3.org/1999/xhtml" style="font:11px monospace;word-break:break-all;color:#333">${escapeHtml(url)}</div>
  </foreignObject>
  <text x="160" y="340" text-anchor="middle" font-family="sans-serif" font-size="12" fill="#6b7280">Scan target URL above</text>
</svg>`;
}

const server = http.createServer(async (req, res) => {
  try {
    const parsed = parseUrl(req.url, true);
    const pathname = decodeURIComponent(parsed.pathname || '/');
    const method = req.method || 'GET';

    if (pathname === '/health') {
      return send(res, 200, { ok: true, mode: 'demo-server' });
    }

    // Public API
    if (pathname === '/api/verify' && method === 'GET') {
      const id = String(parsed.query.id || '').trim();
      const lang = String(parsed.query.lang || 'en').toLowerCase();
      if (!ID_RE.test(id)) return send(res, 400, { status: 'invalid_id', message: 'Malformed document id' });
      const row = db.prepare('SELECT * FROM documents WHERE id = ?').get(id);
      if (!row) return send(res, 200, { status: 'not_found' });
      return send(res, 200, { status: row.status, document: publicDoc(row, lang) });
    }

    // Static HTML file
    if (pathname === '/Document-verification.html' || pathname === '/public/Document-verification.html') {
      const file = path.join(root, 'public', 'Document-verification.html');
      if (fs.existsSync(file)) {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        return res.end(fs.readFileSync(file));
      }
    }

    // Public verification page (QR landing)
    if (
      (pathname === '/' ||
        pathname === '/verify' ||
        pathname === '/DocumentVerification.aspx') &&
      method === 'GET'
    ) {
      const id = String(parsed.query.id || '').trim();
      const lang = ['en', 'fa', 'ps'].includes(String(parsed.query.lang || ''))
        ? String(parsed.query.lang)
        : 'en';
      let result = null;
      if (id) {
        if (!ID_RE.test(id)) result = { status: 'invalid_id' };
        else {
          const row = db.prepare('SELECT * FROM documents WHERE id = ?').get(id);
          result = row
            ? { status: row.status, document: publicDoc(row, lang) }
            : { status: 'not_found' };
        }
      }
      return send(res, 200, verifyPage({ lang, queryId: id, result }));
    }

    // Admin login page
    if (pathname === '/admin/login' && method === 'GET') {
      return send(res, 200, loginPage());
    }
    if (pathname === '/admin/login' && method === 'POST') {
      const raw = await readBody(req);
      const params = new URLSearchParams(raw.toString());
      const username = params.get('username') || '';
      const password = params.get('password') || '';
      const user = db.prepare('SELECT * FROM admin_users WHERE username = ?').get(username);
      if (!user || !verifyPass(password, user.password_hash)) {
        return send(res, 401, loginPage('Invalid username or password'));
      }
      setSession(res, { username: user.username });
      res.writeHead(302, { Location: '/admin' });
      return res.end();
    }
    if (pathname === '/admin/logout' && method === 'POST') {
      const sid = parseCookies(req)['dv.sid'];
      if (sid) sessions.delete(sid);
      res.writeHead(302, { Location: '/admin/login', 'Set-Cookie': 'dv.sid=; Path=/; Max-Age=0' });
      return res.end();
    }

    // Admin area
    if (pathname.startsWith('/admin')) {
      const sess = getSession(req);
      if (!sess) {
        res.writeHead(302, { Location: '/admin/login' });
        return res.end();
      }

      if (pathname === '/admin' || pathname === '/admin/') {
        const docs = db.prepare('SELECT * FROM documents ORDER BY updated_at DESC').all();
        return send(res, 200, adminPage(sess.username, docs));
      }

      if (pathname === '/admin/documents' && method === 'POST') {
        const raw = await readBody(req);
        const p = new URLSearchParams(raw.toString());
        const id = String(p.get('id') || '').trim();
        if (!ID_RE.test(id)) return send(res, 400, 'Invalid id');
        const nowIso = new Date().toISOString();
        try {
          db.prepare(`INSERT INTO documents (
            id, full_name_en, full_name_fa, full_name_ps, doc_type_en, doc_type_fa, doc_type_ps,
            date_hijri, date_gregorian, place_en, place_fa, place_ps, serial, status, created_at, updated_at, created_by
          ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
            id,
            p.get('full_name_en'), p.get('full_name_fa'), p.get('full_name_ps'),
            p.get('doc_type_en'), p.get('doc_type_fa'), p.get('doc_type_ps'),
            p.get('date_hijri'), p.get('date_gregorian'),
            p.get('place_en'), p.get('place_fa'), p.get('place_ps'),
            p.get('serial'), p.get('status') || 'valid',
            nowIso, nowIso, sess.username
          );
          db.prepare('INSERT INTO audit_log (user, action, document_id, timestamp) VALUES (?,?,?,?)').run(
            sess.username, 'create', id, nowIso
          );
        } catch (e) {
          return send(res, 400, `Create failed: ${e.message}`);
        }
        res.writeHead(302, { Location: '/admin' });
        return res.end();
      }

      if (pathname === '/admin/qr' && method === 'GET') {
        const id = String(parsed.query.id || '').trim();
        if (!ID_RE.test(id)) return send(res, 400, 'Invalid id');
        const svg = qrSvgForText(id);
        res.writeHead(200, { 'Content-Type': 'image/svg+xml; charset=utf-8' });
        return res.end(svg);
      }
    }

    send(res, 404, 'Not found');
  } catch (err) {
    console.error(err);
    send(res, 500, { error: 'Internal server error' });
  }
});

server.listen(PORT, () => {
  console.log(`${BRAND_NAME} demo server on http://localhost:${PORT}`);
  console.log(`  Public:  http://localhost:${PORT}/DocumentVerification.aspx`);
  console.log(`  Sample:  http://localhost:${PORT}/DocumentVerification.aspx?id=1405/1234567890123`);
  console.log(`  Admin:   http://localhost:${PORT}/admin/login  (${ADMIN_USER} / ${ADMIN_PASS})`);
  console.log(`  HTML:    http://localhost:${PORT}/Document-verification.html`);
  console.log(`  API:     http://localhost:${PORT}/api/verify?id=1405/1234567890123`);
});
