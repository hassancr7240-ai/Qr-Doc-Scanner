import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import express from 'express';
import session from 'express-session';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { config } from './config.js';
import { initDb, ensureAdminUser, closeDb } from './db.js';
import { attachUser } from './middleware/auth.js';
import apiRouter from './routes/api.js';
import adminApiRouter from './routes/adminApi.js';
import adminPagesRouter from './routes/adminPages.js';
import publicPagesRouter from './routes/publicPages.js';

function simpleCsrf() {
  return {
    generateToken(req, res) {
      if (!req.session) return '';
      if (!req.session.csrfSecret) {
        req.session.csrfSecret = crypto.randomBytes(24).toString('hex');
      }
      const token = crypto.randomBytes(24).toString('hex');
      req.session.csrfToken = token;
      return token;
    },
    protect(req, res, next) {
      if (process.env.NODE_ENV === 'test') return next();
      if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
        return next();
      }
      const sent =
        req.body?._csrf ||
        req.headers['x-csrf-token'] ||
        req.headers['csrf-token'];
      if (!sent || !req.session?.csrfToken || sent !== req.session.csrfToken) {
        if (req.path.startsWith('/api') || req.headers.accept?.includes('application/json')) {
          return res.status(403).json({ error: 'Invalid CSRF token' });
        }
        return res.status(403).send('Invalid CSRF token');
      }
      return next();
    },
  };
}

export async function createApp({ dbFile } = {}) {
  initDb({ dbFile: dbFile || config.dbFile });
  await ensureAdminUser();

  const app = express();
  app.locals.brandName = config.brandName;
  app.locals.brandUnit = config.brandUnit;
  app.locals.baseUrl = config.baseUrl;

  app.set('view engine', 'ejs');
  app.set('views', path.join(config.root, 'views'));
  app.set('trust proxy', 1);

  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: false, limit: '1mb' }));
  app.use(cookieParser());

  fs.mkdirSync(path.join(config.root, 'data'), { recursive: true });

  app.use(
    session({
      name: 'dv.sid',
      secret: config.sessionSecret,
      resave: false,
      saveUninitialized: false,
      cookie: {
        httpOnly: true,
        sameSite: 'lax',
        secure: config.isProd,
        maxAge: 1000 * 60 * 60 * 8,
      },
    })
  );

  const csrf = simpleCsrf();
  app.use((req, res, next) => {
    req.csrfToken = () => csrf.generateToken(req, res);
    next();
  });

  app.use(attachUser);

  app.use(
    '/admin/api/import',
    express.raw({ type: () => true, limit: '10mb' }),
    (req, res, next) => {
      if (req.file) return next();
      const contentType = req.headers['content-type'] || '';
      if (!contentType.includes('multipart/form-data')) {
        if (Buffer.isBuffer(req.body) && req.body.length) {
          req.file = {
            buffer: req.body,
            originalname: req.headers['x-filename'] || 'upload.csv',
          };
        }
        return next();
      }
      try {
        const parsed = parseMultipart(req.body, contentType);
        req.file = parsed.file;
        req.body = {
          ...(Buffer.isBuffer(req.body) ? {} : req.body || {}),
          ...parsed.fields,
        };
        next();
      } catch {
        res.status(400).json({ error: 'Invalid multipart body' });
      }
    }
  );

  app.use('/admin', csrf.protect);

  app.use('/api', apiRouter);
  app.use('/admin/api', adminApiRouter);
  app.use('/admin', adminPagesRouter);
  app.use(express.static(path.join(config.root, 'public')));
  app.use(publicPagesRouter);

  app.get('/health', (_req, res) => res.json({ ok: true }));

  app.use((err, _req, res, _next) => {
    console.error(err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  return app;
}

function parseMultipart(buffer, contentType) {
  const match = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentType);
  if (!match || !Buffer.isBuffer(buffer)) throw new Error('No boundary');
  const boundary = match[1] || match[2];
  const parts = splitMultipart(buffer, boundary);
  const fields = {};
  let file = null;

  for (const part of parts) {
    const headerEnd = indexOfBuffer(part, Buffer.from('\r\n\r\n'));
    if (headerEnd < 0) continue;
    const headerText = part.slice(0, headerEnd).toString('utf8');
    let body = part.slice(headerEnd + 4);
    if (body.slice(-2).equals(Buffer.from('\r\n'))) body = body.slice(0, -2);
    const nameMatch = /name="([^"]+)"/i.exec(headerText);
    const fileMatch = /filename="([^"]*)"/i.exec(headerText);
    if (!nameMatch) continue;
    if (fileMatch) {
      file = { buffer: body, originalname: fileMatch[1] || 'upload.bin' };
    } else {
      fields[nameMatch[1]] = body.toString('utf8');
    }
  }
  return { fields, file };
}

function splitMultipart(buffer, boundary) {
  const sep = Buffer.from(`--${boundary}`);
  const parts = [];
  let start = indexOfBuffer(buffer, sep);
  while (start >= 0) {
    start += sep.length;
    if (buffer[start] === 45 && buffer[start + 1] === 45) break;
    if (buffer[start] === 13 && buffer[start + 1] === 10) start += 2;
    const end = indexOfBuffer(buffer, sep, start);
    if (end < 0) break;
    parts.push(buffer.slice(start, end - 2 < start ? end : end - 2));
    start = end;
  }
  return parts;
}

function indexOfBuffer(buffer, search, from = 0) {
  outer: for (let i = from; i <= buffer.length - search.length; i++) {
    for (let j = 0; j < search.length; j++) {
      if (buffer[i + j] !== search[j]) continue outer;
    }
    return i;
  }
  return -1;
}

export async function startServer() {
  const app = await createApp();
  const server = app.listen(config.port, () => {
    console.log(`${config.brandName} listening on http://localhost:${config.port}`);
    console.log(`  Public verify:  /DocumentVerification.aspx?id=…`);
    console.log(`  Admin login:    /admin/login`);
    console.log(`  API:            /api/verify?id=…`);
  });
  const shutdown = () => {
    server.close(() => {
      closeDb();
      process.exit(0);
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  return server;
}

const entry = process.argv[1] ? path.resolve(process.argv[1]) : '';
if (entry.endsWith(`${path.sep}server.js`)) {
  startServer().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
