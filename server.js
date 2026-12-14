'use strict';
const path = require('path');
const express = require('express');
const session = require('express-session');
const config = require('./src/config');
require('./src/db'); // opens the database and seeds sample data on first run

if (!config.sessionSecret || config.sessionSecret.startsWith('replace-with')) {
  console.error('SESSION_SECRET must be set in .env to a long random string.');
  process.exit(1);
}

const app = express();
app.disable('x-powered-by');
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.set('trust proxy', config.trustProxy);

app.use(express.urlencoded({ extended: false, limit: '32kb' }));
app.use(express.static(path.join(__dirname, 'public'), { maxAge: '1h' }));
app.use(session({
  name: 'cv.sid',
  secret: config.sessionSecret,
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', secure: config.cookieSecure, maxAge: 8 * 60 * 60 * 1000 },
}));

// Security headers for every response.
app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; form-action 'self'",
  });
  next();
});

app.use(require('./src/routes/public'));
app.use(require('./src/routes/admin'));

app.use((req, res) => {
  res.status(404).render('error', { title: 'Not found', message: 'This page does not exist.', t: null });
});

// Generic error page: never reveal stack traces or record data.
app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  console.error(err);
  res.status(500).render('error', { title: 'Error', message: 'Something went wrong. Please try again.', t: null });
});

if (require.main === module) {
  if (config.adminPassword.length < 12) {
    console.warn('WARNING: ADMIN_PASSWORD is shorter than 12 characters. Use a long, unique password.');
  }
  if (!config.baseUrl.startsWith('https://') && !/localhost|127\.0\.0\.1/.test(config.baseUrl)) {
    console.warn('WARNING: BASE_URL is not https. Serve the site over HTTPS in production.');
  }
  if (config.adminPassword === 'change-me-now-please') {
    console.warn('WARNING: ADMIN_PASSWORD is still the example value. Change it in .env.');
  }
  app.listen(config.port, () => {
    console.log(`Consular Verify running on http://localhost:${config.port}`);
    console.log(`Verify page: ${config.verifyUrlFor('1405/316865')}`);
  });
}

module.exports = app;
