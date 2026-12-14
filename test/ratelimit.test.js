'use strict';
// Rate limit test in its own process so it does not share the limiter with other tests.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const os = require('os');
const path = require('path');
const fs = require('fs');
const tmpDb = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cv-rl-')), 'rl.db');
Object.assign(process.env, { DB_FILE: tmpDb, SESSION_SECRET: 'test-secret-that-is-long-enough', ADMIN_PASSWORD: 'pw-for-rate-test', VERIFY_RATE_LIMIT_PER_MIN: '5' });
const app = require('../server');
let server, base;
before(() => new Promise((r) => { server = app.listen(0, '127.0.0.1', () => { base = 'http://127.0.0.1:' + server.address().port; r() }) }));
after(() => new Promise((r) => server.close(r)));

test('public: rate limit returns 429 after the configured number of requests', async () => {
  const statuses = [];
  for (let i = 0; i < 7; i++) {
    const r = await fetch(base + '/DocumentVerification.aspx?id=rl-' + i);
    statuses.push(r.status);
  }
  assert.deepEqual(statuses.slice(0, 5), [200, 200, 200, 200, 200]);
  assert.equal(statuses[6], 429);
});
