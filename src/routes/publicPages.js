import { Router } from 'express';
import { config } from '../config.js';
import { verifyDocument } from '../services/documents.js';
import { isValidDocumentId, normalizeDocumentId } from '../utils/validation.js';

const router = Router();

/**
 * Public verification entry — same path shape as QR codes:
 *   /DocumentVerification.aspx?id=1405/...
 * Also serves / and /verify
 */
function renderVerify(req, res) {
  const rawId = req.query.id != null ? String(req.query.id) : '';
  const lang = ['en', 'fa', 'ps'].includes(String(req.query.lang || '').toLowerCase())
    ? String(req.query.lang).toLowerCase()
    : 'en';

  let result = null;
  if (rawId) {
    result = verifyDocument(rawId, lang);
  }

  res.render('public/verify', {
    brandName: config.brandName,
    brandUnit: config.brandUnit,
    baseUrl: config.baseUrl,
    lang,
    queryId: rawId,
    result: result
      ? {
          httpStatus: result.httpStatus,
          ...result.body,
        }
      : null,
  });
}

router.get('/', renderVerify);
router.get('/verify', renderVerify);
router.get('/DocumentVerification.aspx', renderVerify);

export default router;
