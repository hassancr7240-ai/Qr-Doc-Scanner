import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

function required(name, fallback) {
  const value = process.env[name] ?? fallback;
  if (value === undefined || value === '') {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

export const config = {
  brandName: process.env.BRAND_NAME || 'Consular Affairs Portal',
  brandUnit: process.env.BRAND_UNIT || 'Document Verification Unit',
  baseUrl: (process.env.BASE_URL || 'http://localhost:3000').replace(/\/$/, ''),
  dbFile: path.isAbsolute(process.env.DB_FILE || '')
    ? process.env.DB_FILE
    : path.resolve(root, process.env.DB_FILE || './data/verification.db'),
  sessionSecret: required('SESSION_SECRET', 'dev-only-change-me-in-production'),
  adminUsername: process.env.ADMIN_USERNAME || 'admin',
  adminPassword: process.env.ADMIN_PASSWORD || 'ChangeMe123!',
  verifyRateLimitPerMin: Number(process.env.VERIFY_RATE_LIMIT_PER_MIN || 30),
  port: Number(process.env.PORT || 3000),
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd: process.env.NODE_ENV === 'production',
  root,
};
