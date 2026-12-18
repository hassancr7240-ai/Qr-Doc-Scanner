import { Router } from 'express';
import { verifyRateLimiter } from '../middleware/rateLimit.js';
import { verifyDocument } from '../services/documents.js';

const router = Router();

/**
 * GET /api/verify?id=&lang=
 * Public verification — never returns a list.
 */
router.get('/verify', verifyRateLimiter, (req, res) => {
  try {
    const id = req.query.id;
    const lang = String(req.query.lang || 'en').toLowerCase();
    const result = verifyDocument(id, lang);
    return res.status(result.httpStatus).json(result.body);
  } catch {
    return res.status(500).json({ status: 'error', message: 'Verification failed' });
  }
});

export default router;
