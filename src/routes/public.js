'use strict';
const express = require('express');
const { rateLimit } = require('express-rate-limit');
const config = require('../config');
const { documents } = require('../db');
const { STRINGS, LANGS, pickLang } = require('../i18n');

const router = express.Router();

const verifyLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: config.verifyRatePerMin,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (req, res) => {
    const t = STRINGS[pickLang(req.query.lang)];
    res.status(429).render('error', { t, lang: pickLang(req.query.lang), title: t.title, message: t.rateLimited });
  },
});

function langLinks(baseQuery) {
  return LANGS.map((l) => ({
    code: l,
    name: STRINGS[l].name,
    href: config.verifyPath + '?' + new URLSearchParams({ ...baseQuery, lang: l }).toString(),
  }));
}

router.get(config.verifyPath, verifyLimiter, (req, res) => {
  const lang = pickLang(req.query.lang);
  const t = STRINGS[lang];
  // Only a well-formed id is looked up; anything else is treated as "no id".
  const rawId = typeof req.query.id === 'string' ? req.query.id.trim() : '';
  const id = rawId.length && rawId.length <= 25 ? rawId : '';
  const doc = id ? documents.get(id) : null;

  const model = {
    t, lang, dir: t.dir, title: t.title,
    brandName: config.brandName, brandUnit: config.brandUnit, verifyPath: config.verifyPath,
    langs: langLinks(id ? { id } : {}),
    state: 'noid', doc: null,
  };
  if (id && doc) model.state = doc.status === 'revoked' ? 'revoked' : 'valid';
  else if (id) model.state = 'notfound';
  model.doc = doc;
  res.set('Cache-Control', 'no-store');
  res.render('verify', model);
});

module.exports = router;
