# Consular Verify — document verification server

A small verification system for a consular office. One database, two sides that
never call each other:

- **Public side** (no login): `GET /DocumentVerification.aspx?id=…` shows a
  document's details in English, دری or پښتو. Revoked and unknown documents get
  their own clear messages. The route is rate-limited.
- **Admin side** (login required, `/admin`): search, add, edit and delete documents,
  and generate each document's QR code (PNG download and a printable page). Each QR
  encodes `BASE_URL + VERIFY_PATH + ?id=<id>`.

Stack: Node.js, Express, SQLite (built into Node), EJS templates, plain CSS and JS.

## Requirements

- **Node.js 22.13 or newer** (this project uses the built-in `node:sqlite` module, so
  nothing needs compiling). Node 24 is what it was built and tested with.
- npm

Node prints an "ExperimentalWarning: SQLite" message on start. That is expected.

## Run locally

```bash
npm install
cp .env.example .env        # then edit .env (see below)
npm start                   # http://localhost:3000
```

Open `http://localhost:3000/DocumentVerification.aspx?id=1405/316865` for the public
page, and `http://localhost:3000/admin` for the admin area.

To run the tests (they use a temporary database):

```bash
npm test
```

## Configure with `.env`

Copy `.env.example` to `.env`. **Never commit `.env`** (it is in `.gitignore`).

| Setting | Meaning |
| --- | --- |
| `PORT` | Port to listen on (default 3000) |
| `BASE_URL` | Public address of the site, no trailing slash. QR codes use it. |
| `VERIFY_PATH` | Public verify path (default `/DocumentVerification.aspx`) |
| `DB_FILE` | SQLite file (default `./data/verify.db`, created on first start) |
| `ADMIN_USERNAME` / `ADMIN_PASSWORD` | Admin account, created on first start |
| `SESSION_SECRET` | Long random string that signs session cookies. Required. |
| `COOKIE_SECURE` | `true` when served over HTTPS |
| `TRUST_PROXY` | Number of proxy hops in front of the app: `0` for none, `1` behind one load balancer or reverse proxy. Lets rate limits see real client IPs. |
| `VERIFY_RATE_LIMIT_PER_MIN` | Public verify requests per minute per IP (default 30) |

Generate a session secret with:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

**Admin password:** the account is created from `ADMIN_PASSWORD` only on the first
start. To change the password later, run:

```bash
ADMIN_NEW_PASSWORD='new-long-password' npm run set-admin-password -- admin
```

The password is passed through the environment, so it does not appear in shell history.

## Data

One table, `documents`, holds each record with its id (the registration number,
for example `1405/316865`), serial, name, document type, place (each in English,
Dari and Pashto), Hijri and Gregorian dates, status (`valid` or `revoked`) and
`created_at`. A second table, `admins`, holds sign-in accounts with scrypt-hashed
passwords.

The first start seeds one sample record, `1405/316865` (Nasratullah Halim, Document
Attestation, status valid). Its Dari and Pashto text, and its dates, are
placeholders to check against the real document before use.

## Security notes

- Every SQL statement uses `?` parameters. User input is never concatenated into SQL.
- Output is escaped by EJS (`<%= %>`). Raw output (`<%- %>`) is used only for
  trusted partials.
- Admin POST forms carry a CSRF token that is checked on the server.
- Passwords are hashed with scrypt and compared in constant time. Sign-in is
  rate-limited (10 attempts per 15 minutes per IP).
- Session cookies are `HttpOnly` and `SameSite=Lax`.
- A Content-Security-Policy and other headers are set on every response. Admin
  JavaScript is an external file, so no inline scripts are needed.
- Error pages never show stack traces or record data.

## Deploy

See [DEPLOY.md](DEPLOY.md) for step-by-step instructions for Render, Railway, and a Linux
VPS with Nginx and HTTPS, including environment variables and the first admin sign-in.

## Before production — checklist

- [ ] Replace `ADMIN_PASSWORD` with a long, unique password. Keep `.env` out of version control.
- [ ] Set `SESSION_SECRET` to a fresh random value (see above).
- [ ] Set `BASE_URL` to the real HTTPS address. Regenerate QR codes if it changes.
- [ ] Serve over HTTPS only; set `COOKIE_SECURE=true`.
- [ ] Set `TRUST_PROXY` to the number of proxies in front of the app (usually `1`), or `0` with none.
- [ ] Replace the sample record and its placeholder dates and translations.
- [ ] Move SQLite to a server database. Sessions currently live in memory, so a restart
      signs everyone out. For more than one process, or for a shared database, move
      to SQL Server (or PostgreSQL) and a session store that persists (for example
      `connect-sqlite3` or a database-backed store). The SQL is written with
      standard `?` placeholders, so it moves with a driver change.
- [ ] Back up the database file (or the server database) on a schedule, and test a restore.
- [ ] Add an audit log for admin changes, and decide who may revoke documents.
- [ ] Have the office review the wording on the public page in all three languages.

## Project layout

```
server.js            app entry point: middleware, routes, error pages
src/config.js        reads .env and environment variables
src/db.js            SQLite schema, sample seed, parameterized queries
src/auth.js          password hashing, admin guard, CSRF checks
src/validate.js      server-side validation (whitelists the columns it returns)
src/i18n.js          public page strings in English, Dari and Pashto
src/qr.js            QR PNG generation
src/routes/public.js public verify route (rate-limited)
src/routes/admin.js  admin routes
views/               EJS templates (verify, error, admin/*)
public/              CSS and client JS
test/                integration tests
```
