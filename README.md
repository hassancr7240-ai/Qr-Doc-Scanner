# Document Verification Service

QR scan → public page shows document details from SQLite. Admin can add/list/QR.

## Quick start (works with Node 22+ only — no npm required for demo)

```bash
unzip docverify-app.zip
cd docverify-app
node src/demo-server.js
```

Open:

| URL | What |
|-----|------|
| http://localhost:3000/DocumentVerification.aspx | Public verify form |
| http://localhost:3000/DocumentVerification.aspx?id=1405/1234567890123 | QR landing (sample valid) |
| http://localhost:3000/DocumentVerification.aspx?id=1405/9876543210987 | Sample revoked |
| http://localhost:3000/admin/login | Admin (`admin` / `ChangeMe123!`) |
| http://localhost:3000/Document-verification.html | Your updated standalone HTML |
| http://localhost:3000/api/verify?id=1405/1234567890123&lang=en | JSON API |

Override port: `PORT=8765 node src/demo-server.js`

## Full Express stack (optional)

```bash
npm install
npm run start:full   # needs working node_modules
npm test
```

## Connected flow

1. Admin logs in → **Add document** (or seed samples load automatically)
2. Click **QR** on a row → SVG/target URL for that id
3. Phone opens `/DocumentVerification.aspx?id=…` → shows name, type, dates, place, serial, status
4. Unknown id → Not found → admin adds it → same QR works

## Files

- `src/demo-server.js` — zero-dependency runnable demo
- `src/server.js` — full Express app
- `public/Document-verification.html` — your updated UI HTML
- `views/public/verify.ejs` — EJS public page (Express)
- `views/admin/*` — admin UI (Express)
