import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { createApp } from '../src/server.js';
import { closeDb } from '../src/db.js';

export function sampleDocument(overrides = {}) {
  return {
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
    ...overrides,
  };
}

export async function setupTestApp() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dv-test-'));
  const dbFile = path.join(dir, 'test.db');
  process.env.SESSION_SECRET = process.env.SESSION_SECRET || 'test-secret-key-for-sessions';
  process.env.ADMIN_USERNAME = process.env.ADMIN_USERNAME || 'admin';
  process.env.ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'test-password-123';
  process.env.VERIFY_RATE_LIMIT_PER_MIN = process.env.VERIFY_RATE_LIMIT_PER_MIN || '30';
  process.env.NODE_ENV = 'test';

  const app = await createApp({ dbFile });
  return {
    app,
    dbFile,
    dir,
    async close() {
      closeDb();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

/** Extract cookie pairs from set-cookie headers */
export function collectCookies(res, jar = {}) {
  const raw = res.headers.getSetCookie?.() || [];
  for (const c of raw) {
    const [pair] = c.split(';');
    const eq = pair.indexOf('=');
    if (eq > 0) jar[pair.slice(0, eq)] = pair.slice(eq + 1);
  }
  return jar;
}

export function cookieHeader(jar) {
  return Object.entries(jar)
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
}

/**
 * Login via admin form and return { jar, csrf }.
 */
export async function loginAdmin(app, base = 'http://127.0.0.1') {
  const jar = {};
  const loginPage = await app.inject
    ? null
    : await fetch(`${base}/admin/login`);

  // Use app.listen in tests via helper server
  throw new Error('Use withTestServer');
}

export async function withTestServer(run) {
  const ctx = await setupTestApp();
  const server = ctx.app.listen(0);
  await new Promise((r) => server.once('listening', r));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    await run({ ...ctx, base, server });
  } finally {
    await new Promise((r) => server.close(r));
    await ctx.close();
  }
}

export async function adminSession(base) {
  const jar = {};
  const pageRes = await fetch(`${base}/admin/login`);
  collectCookies(pageRes, jar);
  const html = await pageRes.text();
  const csrfMatch = html.match(/name="_csrf"\s+value="([^"]+)"/);
  const csrf = csrfMatch ? csrfMatch[1] : '';

  const body = new URLSearchParams({
    username: process.env.ADMIN_USERNAME || 'admin',
    password: process.env.ADMIN_PASSWORD || 'test-password-123',
    _csrf: csrf,
  });

  const loginRes = await fetch(`${base}/admin/login`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Cookie: cookieHeader(jar),
    },
    body,
    redirect: 'manual',
  });
  collectCookies(loginRes, jar);

  // Refresh CSRF after login
  const dash = await fetch(`${base}/admin`, {
    headers: { Cookie: cookieHeader(jar) },
    redirect: 'manual',
  });
  collectCookies(dash, jar);
  const dashHtml = await dash.text();
  const csrf2 = dashHtml.match(/name="_csrf"\s+value="([^"]+)"/);
  return {
    jar,
    csrf: csrf2 ? csrf2[1] : csrf,
    cookie: cookieHeader(jar),
  };
}
