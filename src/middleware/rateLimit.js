import rateLimit from 'express-rate-limit';
import { config } from '../config.js';

export const verifyRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: config.verifyRateLimitPerMin,
  standardHeaders: true,
  legacyHeaders: false,
  message: { status: 'rate_limited', message: 'Too many requests. Try again later.' },
  statusCode: 429,
  keyGenerator: (req) => {
    const forwarded = req.headers['x-forwarded-for'];
    if (typeof forwarded === 'string' && forwarded.length) {
      return forwarded.split(',')[0].trim();
    }
    return req.ip || req.socket?.remoteAddress || 'unknown';
  },
});
