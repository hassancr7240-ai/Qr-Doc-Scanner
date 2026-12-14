# Deploying Consular Verify

This guide covers three ways to host the app: Render, Railway, and a plain Linux VPS with
Nginx and HTTPS. All three need:

- **Node.js 22.13 or newer.** The database uses Node's built-in `node:sqlite` module.
- **A persistent disk** for the SQLite file. Without one, records are lost on each restart or
  redeploy.
- **HTTPS** for the public address. The admin login and the QR links need it.

Before you start, decide on the public address, for example `https://verify.example.gov`.
You will use it for `BASE_URL`.

---

## Environment variables (all hosts)

Set these in the host's dashboard. Never commit a real `.env` file.

| Variable | Value | Notes |
|---|---|---|
| `BASE_URL` | `https://verify.example.gov` | No trailing slash. QR codes encode this. |
| `VERIFY_PATH` | `/DocumentVerification.aspx` | Public verify path. Keep the default unless the office asks otherwise. |
| `DB_FILE` | a path on the persistent disk, e.g. `/var/data/verify.db` | Must be on the disk. |
| `ADMIN_USERNAME` | e.g. `admin` | Used only when the account is first created. |
| `ADMIN_PASSWORD` | a long, unique password (12+ characters) | Used only on the first start. See "Change the admin password". |
| `SESSION_SECRET` | 48+ random characters | Generate it with the command below. |
| `COOKIE_SECURE` | `true` | Required on HTTPS. |
| `TRUST_PROXY` | `1` | One proxy (the host's load balancer) sits in front of the app. |
| `VERIFY_RATE_LIMIT_PER_MIN` | `30` | Public verify requests per minute per IP. |

Generate a session secret on your own computer:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Do not reuse the example values from `.env.example`. The server prints a warning at start-up if
the admin password is short, and if `BASE_URL` is not HTTPS.

---

## Option A: Render

1. Push the project to GitHub (see the README). Make sure `.env` is not in the repository.
2. In Render, choose **New → Web Service** and connect the repository.
3. Settings:
   - **Runtime:** Node
   - **Build command:** `npm ci`
   - **Start command:** `npm start`
   - **Node version:** set the environment variable `NODE_VERSION` to `24` (or any version 22.13+).
4. **Persistent disk:** add a disk mounted at `/var/data` (1 GB is plenty). Persistent disks are a
   paid feature on Render; check their current pricing page.
5. **Environment:** add every variable from the table above. Use `DB_FILE=/var/data/verify.db`.
6. Deploy. When the build finishes, open the service URL and sign in at `/admin/login`.
7. **Custom domain:** under **Settings → Custom Domains**, add `verify.example.gov`, then create
   the DNS record Render shows. Render issues the HTTPS certificate. Once it works, set
   `BASE_URL` to `https://verify.example.gov` and redeploy.

## Option B: Railway

1. Create a new project from the GitHub repository.
2. **Build command:** `npm ci`. **Start command:** `npm start`. Railway sets `PORT`; the app reads it.
3. **Volume:** add a volume to the service and mount it at `/data`. Set
   `DB_FILE=/data/verify.db`.
4. **Environment:** add the variables from the table. Use `TRUST_PROXY=1`.
5. Generate a domain under **Settings → Networking**, or attach your own domain there. Railway
   serves HTTPS on its domains.
6. Set `BASE_URL` to the final HTTPS address and redeploy.

Check Railway's current docs for volume limits and pricing, as these change.

## Option C: Linux VPS with Nginx and HTTPS

These steps are for Ubuntu 22.04 or 24.04. Run them as a user with `sudo` rights.

### 1. Install Node.js 24 and Nginx

```bash
sudo apt update
sudo apt install -y nginx git ufw
curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
sudo apt install -y nodejs
node -v   # should print v24.x
```

### 2. Create a service user and get the code

```bash
sudo useradd --system --create-home --shell /usr/sbin/nologin verify
sudo mkdir -p /opt/consular-verify /var/lib/consular-verify
sudo git clone https://github.com/<your-username>/doc-verification-system.git /opt/consular-verify
cd /opt/consular-verify
sudo npm ci --omit=dev
sudo chown -R verify:verify /opt/consular-verify /var/lib/consular-verify
```

### 3. Write the environment file

Create `/etc/consular-verify.env`. It holds secrets, so it is readable only by root:

```bash
sudo nano /etc/consular-verify.env
sudo chmod 600 /etc/consular-verify.env
```

Put these lines in it, with your real values:

```
PORT=3000
BASE_URL=https://verify.example.gov
VERIFY_PATH=/DocumentVerification.aspx
DB_FILE=/var/lib/consular-verify/verify.db
ADMIN_USERNAME=admin
ADMIN_PASSWORD=replace-with-a-long-unique-password
SESSION_SECRET=replace-with-48-random-characters
COOKIE_SECURE=true
TRUST_PROXY=1
VERIFY_RATE_LIMIT_PER_MIN=30
```

Keep this file outside the project folder.

### 4. Run the app as a service

Create `/etc/systemd/system/consular-verify.service` with `sudo nano` and this content:

```ini
[Unit]
Description=Consular Verify
After=network.target

[Service]
Type=simple
User=verify
WorkingDirectory=/opt/consular-verify
EnvironmentFile=/etc/consular-verify.env
ExecStart=/usr/bin/node server.js
Restart=on-failure
NoNewPrivileges=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target
```

Start it:

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now consular-verify
sudo systemctl status consular-verify     # should say "active (running)"
journalctl -u consular-verify -n 30       # recent logs
```

### 5. Reverse proxy with Nginx

Create `/etc/nginx/sites-available/consular-verify` with this content:

```nginx
server {
    listen 80;
    server_name verify.example.gov;

    client_max_body_size 3m;   # the CSV import accepts up to 2 MB

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $remote_addr;   # overwrite, do not append
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

Enable it and check the config:

```bash
sudo ln -s /etc/nginx/sites-available/consular-verify /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
```

Point the DNS A record for `verify.example.gov` at the server's IP address before the next step.

### 6. HTTPS with Let's Encrypt

```bash
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d verify.example.gov --redirect
sudo certbot renew --dry-run      # confirms automatic renewal works
```

### 7. Firewall

```bash
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw enable
```

Port 3000 stays closed to the outside; only Nginx reaches it.

---

## First run: admin setup

1. Start the app. On the first start it creates the admin account from `ADMIN_USERNAME` and
   `ADMIN_PASSWORD`, and loads one sample record (`1405/316865`).
2. Open `https://<your-address>/admin/login` and sign in.
3. Remove the sample record from the list when you no longer need it. Add the real documents, or
   import them with **Import CSV** (download the template first).
4. Check one QR code: open a record, scan its QR code with a phone, and confirm the page opens at
   `BASE_URL` + `VERIFY_PATH` + `?id=…`.

### Change the admin password

`ADMIN_PASSWORD` is used only when the account is first created, so changing it later has no
effect. To change the password, run this in the app folder on the server, passing the new
password through the environment:

```bash
ADMIN_NEW_PASSWORD='new-long-password-here' npm run set-admin-password -- admin
```

Afterwards, update `ADMIN_PASSWORD` in the environment file to match, or delete that line, so
the file does not hold an old password.

---

## Production checklist

- [ ] **Admin password:** a long, unique password (12+ characters). Changed from any example value.
- [ ] **Session secret:** a fresh 48+ character random value, stored only in the host's environment.
- [ ] **HTTPS:** the public address serves HTTPS only. `COOKIE_SECURE=true`.
- [ ] **Proxy:** `TRUST_PROXY=1` when one proxy or load balancer is in front. Use `0` with no proxy.
      Do not set a larger number than the real number of proxies.
- [ ] **BASE_URL:** the final HTTPS address. QR codes already printed with an old address still
      point there, so set this before printing.
- [ ] **Sample data:** the `1405/316865` sample record, and its placeholder translations and dates,
      are removed or replaced.
- [ ] **Backups:** the database file is backed up daily, copies are kept off the server, and a
      restore has been tested.
- [ ] **Updates:** the server operating system and Node.js receive security updates.
- [ ] **Access:** only the people who issue documents have admin accounts. Review them when staff change.
- [ ] **Wording:** the office has checked the public page in English, Dari and Pashto.
- [ ] **Database:** decide when to move from SQLite to PostgreSQL (see below).

### Moving from SQLite to PostgreSQL later

SQLite suits one server and modest traffic. Move to PostgreSQL when you need several app
servers, a database managed by the host, or point-in-time backups.

1. **Schema:** create the same `documents` and `admins` tables in PostgreSQL. Use `TEXT` for the
   text columns, `TIMESTAMP` for `created_at`, and keep the `CHECK (status IN ('valid','revoked'))`.
2. **Driver:** install `pg`. Replace `src/db.js` so it opens a connection pool instead of using
   `node:sqlite`. Keep the functions it exports (`documents.get`, `list`, `create`, `update`,
   `remove`, `admins.find`) with the same names, so the routes do not change.
3. **Placeholders:** PostgreSQL uses `$1, $2, …` instead of `?`. Change each query to match.
   Keep every value as a parameter.
4. **Search:** PostgreSQL's `LIKE` is case-sensitive by default. Use `ILIKE` for the admin search,
   and keep the escaping of `%` and `_`.
5. **Transactions:** replace `BEGIN IMMEDIATE` / `COMMIT` / `ROLLBACK` in `src/importer.js` with
   `BEGIN`, `COMMIT` and `ROLLBACK` on one client from the pool.
6. **Data:** export the existing records with **Export CSV**, import them into the new database
   with the new code, and check that the counts match.
7. **Sessions:** with several app servers, store sessions in PostgreSQL too (for example with
   `connect-pg-simple`). The in-memory session store does not work across servers.
8. **Tests:** run `npm test` against the new code. Add a PostgreSQL service to the test setup,
   or keep the tests on SQLite and test the PostgreSQL code separately.
