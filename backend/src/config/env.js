import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(__dirname, '../../..');

dotenv.config({ path: path.join(ROOT_DIR, '.env') });

export const env = {
  NODE_ENV: process.env.NODE_ENV || 'development',
  PORT: Number(process.env.PORT || 5000),
  DATABASE_URL: process.env.DATABASE_URL || `file:./data/dellivery.db`,
  JWT_SECRET: process.env.JWT_SECRET || 'dev-only-insecure-secret-change-in-prod',
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '24h',
  LLM_API_KEY: (process.env.LLM_API_KEY || '').trim(),
  LLM_BASE_URL: (process.env.LLM_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, ''),
  LLM_MODEL: process.env.LLM_MODEL || 'gpt-4o-mini',
  TMS_BASE_URL: (process.env.TMS_BASE_URL || 'https://d2fx6o52qv8n2b.cloudfront.net').replace(/\/$/, ''),
  TMS_API_KEY: (process.env.TMS_API_KEY || '').trim(),
  ENABLE_EVAL_ENDPOINTS: String(process.env.ENABLE_EVAL_ENDPOINTS || 'true').toLowerCase() === 'true',
  CORS_ORIGIN: process.env.CORS_ORIGIN || 'http://localhost:5173',
  DEFAULT_RTO_COST_INR: Number(process.env.DEFAULT_RTO_COST_INR || 175),
  TMS_RATE_LIMIT_RPM: Number(process.env.TMS_RATE_LIMIT_RPM || 30),
  TMS_TIMEOUT_MS: Number(process.env.TMS_TIMEOUT_MS || 10000),
  // Auto-start: only NDRs arriving via TMS webhook/sync whose failed attempt is at most this many minutes old.
  AUTO_START_ENABLED: String(process.env.AUTO_START_ENABLED || 'true').toLowerCase() === 'true',
  AUTO_START_MAX_AGE_MIN: Number(process.env.AUTO_START_MAX_AGE_MIN || 30),
  // Optional shared secret appended to the webhook URL registered with the TMS (?token=...).
  TMS_WEBHOOK_SECRET: (process.env.TMS_WEBHOOK_SECRET || '').trim(),
  // Accounts. Passwords come only from the environment; nothing is hardcoded for production.
  SEED_DEMO_USERS: String(process.env.SEED_DEMO_USERS || (process.env.NODE_ENV === 'production' ? 'false' : 'true')).toLowerCase() === 'true',
  JUDGE_EMAIL: (process.env.JUDGE_EMAIL || 'judge@dellivery.demo').trim().toLowerCase(),
  JUDGE_PASSWORD: process.env.JUDGE_PASSWORD || '',
  ADMIN_EMAIL: (process.env.ADMIN_EMAIL || '').trim().toLowerCase(),
  ADMIN_PASSWORD: process.env.ADMIN_PASSWORD || '',
  ALLOW_REGISTRATION: String(process.env.ALLOW_REGISTRATION || (process.env.NODE_ENV === 'production' ? 'false' : 'true')).toLowerCase() === 'true',
  SERVE_FRONTEND: String(process.env.SERVE_FRONTEND || 'false').toLowerCase() === 'true',
};

if (env.NODE_ENV === 'production' && (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32)) {
  throw new Error('JWT_SECRET (>= 32 chars) must be set in production');
}
